import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";
import { unzipToDir } from "./util/unzip";
import type { PluginSettingDefinition, PluginSettingView } from "./protocol";

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  features?: string[];
  webview?: string;
  style?: string;
  author?: string;
  host?: string;
  settings?: PluginSettingDefinition[];
}

export interface PluginView {
  id: string;
  name: string;
  version: string;
  description: string;
  features: string[];
  builtin: boolean;
  installed: boolean;
  enabled: boolean;
  settings: PluginSettingView[];
}

interface PluginState {
  installed: boolean;
  enabled: boolean;
}

const STATE_KEY = "plugins.state";
const SETTINGS_KEY = "plugins.settings";
const INIT_KEY = "plugins.initialized";

/**
 * First-party plugin registry.
 *
 * Plugins are small manifest packages under ./plugins (bundled) or
 * globalStorage/plugins (installed). A plugin declares feature keys; the core
 * checks those keys before exposing optional UI such as the spectrum stage.
 */
export class PluginManager {
  private readonly bundledDir: string;
  private state: Record<string, PluginState>;
  private settings: Record<string, Record<string, string | number | boolean>>;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly getRootDir: () => string,
  ) {
    this.bundledDir = path.join(ctx.extensionPath, "plugins");
    this.state = { ...(ctx.globalState.get<Record<string, PluginState>>(STATE_KEY) ?? {}) };
    this.settings = { ...(ctx.globalState.get<Record<string, Record<string, string | number | boolean>>>(SETTINGS_KEY) ?? {}) };
  }

  private get rootDir(): string {
    return this.getRootDir();
  }

  get installDir(): string {
    return this.rootDir;
  }

  get publicDir(): string {
    return path.join(this.rootDir, "public");
  }

  async ensurePublic(): Promise<void> {
    await fs.mkdir(this.publicDir, { recursive: true });
    const docs = path.join(this.publicDir, "插件开发.md");
    const source = path.join(this.ctx.extensionPath, "docs", "插件开发.md");
    try {
      await fs.copyFile(source, docs);
    } catch {}
    const template = path.join(this.publicDir, "template");
    await fs.mkdir(template, { recursive: true });
    const templateManifest = {
      id: "plugin-template",
      name: "插件模板",
      version: "0.1.0",
      description: "复制这个目录，修改 id/name 后安装。",
      webview: "webview.js",
      style: "style.css",
      features: [],
    };
    await fs.writeFile(path.join(template, "plugin.json"), `${JSON.stringify(templateManifest, null, 2)}\n`, "utf8");
    if (!(await fs.stat(path.join(template, "webview.js")).catch(() => null))) {
      await fs.writeFile(path.join(template, "webview.js"), "(() => {\n  console.log('[netease plugin] template');\n})();\n", "utf8");
    }
    if (!(await fs.stat(path.join(template, "style.css")).catch(() => null))) {
      await fs.writeFile(path.join(template, "style.css"), "/* plugin styles */\n", "utf8");
    }
  }

  async initialize(): Promise<void> {
    if (!this.ctx.globalState.get<boolean>(INIT_KEY)) {
      await this.ctx.globalState.update(INIT_KEY, true);
      await this.save();
    }
    await this.migratePluginIds();
    await this.ensurePublic().catch(() => undefined);
  }

  private async migratePluginIds(): Promise<void> {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(this.rootDir);
    } catch {
      return;
    }
    let changed = false;
    for (const name of entries) {
      if (name === "public" || name.startsWith("_")) continue;
      const dir = path.join(this.rootDir, name);
      let raw: any;
      try {
        raw = JSON.parse(await fs.readFile(path.join(dir, "plugin.json"), "utf8"));
      } catch {
        continue;
      }
      if (!raw || !raw.id || raw.id === name) continue;
      const previous = String(raw.id);
      raw.id = name;
      if (!raw.name || raw.name === previous) raw.name = name;
      await fs.writeFile(path.join(dir, "plugin.json"), `${JSON.stringify(raw, null, 2)}\n`, "utf8").catch(() => undefined);
      if (this.state[previous]) {
        this.state[name] = this.state[previous];
        delete this.state[previous];
      }
      if (this.settings[previous]) {
        this.settings[name] = this.settings[previous];
        delete this.settings[previous];
      }
      changed = true;
    }
    if (changed) await this.save();
  }

  async list(): Promise<PluginView[]> {
    await this.migratePluginIds();
    const manifests = new Map<string, { manifest: PluginManifest; dir: string; builtin: boolean }>();
    for (const item of await this.scan(this.bundledDir, true)) manifests.set(item.manifest.id, item);
    for (const item of await this.scan(this.rootDir, false)) manifests.set(item.manifest.id, item);
    return [...manifests.values()]
      .map(({ manifest, builtin }) => {
        const state = this.state[manifest.id];
        const installed = Boolean(state?.installed);
        return {
          id: manifest.id,
          name: manifest.name,
          version: manifest.version,
          description: manifest.description ?? "",
          features: manifest.features ?? [],
          builtin,
          installed,
          enabled: installed && state?.enabled !== false,
          settings: this.settingsFor(manifest),
        };
      })
      .sort((a, b) => (a.builtin === b.builtin ? a.name.localeCompare(b.name, "zh-CN") : a.builtin ? -1 : 1));
  }

  async runtimeAssets(): Promise<Array<{ id: string; version: string; dir: string; webview: string; style: string }>> {
    const out: Array<{ id: string; version: string; dir: string; webview: string; style: string }> = [];
    for (const plugin of await this.list()) {
      if (!plugin.enabled) continue;
      const dir = path.join(this.rootDir, plugin.id);
      const manifest = await this.readManifest(dir);
      if (manifest?.webview) out.push({ id: plugin.id, version: manifest.version, dir, webview: manifest.webview, style: manifest.style ?? "" });
    }
    return out;
  }

  async isFeatureEnabled(feature: string): Promise<boolean> {
    for (const plugin of await this.list()) {
      if (plugin.enabled && plugin.features.includes(feature)) return true;
    }
    return false;
  }

  async install(id: string): Promise<void> {
    const source = path.join(this.bundledDir, id);
    const manifest = await this.readManifest(source);
    if (!manifest || manifest.id !== id) throw new Error("找不到内置插件：" + id);
    await this.copyInto(source, manifest.id);
    this.state[manifest.id] = { installed: true, enabled: true };
    await this.save();
  }

  async installFromPath(source: string): Promise<PluginView> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const stat = await fs.stat(source);
    let temp = "";
    try {
      let candidate = source;
      if (stat.isFile() && source.toLowerCase().endsWith(".zip")) {
        temp = await fs.mkdtemp(path.join(this.rootDir, "_install-"));
        await unzipToDir(source, temp);
        candidate = temp;
      }
      if (!(await fs.stat(candidate)).isDirectory()) throw new Error("请选择插件文件夹或 .zip 文件");
      const nested = await this.findPluginDir(candidate);
      const manifest = await this.readManifest(nested);
      if (!manifest) throw new Error("插件缺少有效的 plugin.json");
      await this.copyInto(nested, manifest.id);
      this.state[manifest.id] = { installed: true, enabled: true };
      await this.save();
      const list = await this.list();
      return list.find((item) => item.id === manifest.id)!;
    } finally {
      if (temp) await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const installedDir = path.join(this.rootDir, id);
    if (!(await this.readManifest(installedDir))) throw new Error("请先下载插件：" + id);
    this.state[id] = { installed: true, enabled };
    await this.save();
  }

  async remove(id: string): Promise<void> {
    await fs.rm(path.join(this.rootDir, id), { recursive: true, force: true });
    delete this.state[id];
    delete this.settings[id];
    await this.save();
  }

  private async save(): Promise<void> {
    await this.ctx.globalState.update(STATE_KEY, this.state);
    await this.ctx.globalState.update(SETTINGS_KEY, this.settings);
  }

  settingsMap(): Record<string, Record<string, string | number | boolean>> {
    return { ...this.settings };
  }

  private settingsFor(manifest: PluginManifest): PluginSettingView[] {
    const stored = this.settings[manifest.id] ?? {};
    return (manifest.settings ?? []).map((definition) => ({
      ...definition,
      value: stored[definition.key] ?? definition.default ?? (definition.type === "boolean" ? false : definition.type === "number" ? 0 : ""),
    }));
  }

  async setSetting(id: string, key: string, value: string | number | boolean): Promise<void> {
    const manifest = await this.readManifest(path.join(this.rootDir, id));
    if (!manifest) throw new Error("插件未安装：" + id);
    const definition = (manifest.settings ?? []).find((item) => item.key === key);
    if (!definition) throw new Error("插件没有设置项：" + key);
    let next: string | number | boolean = value;
    if (definition.type === "boolean") next = Boolean(value);
    else if (definition.type === "number") {
      let num = Number(value);
      if (!Number.isFinite(num)) num = Number(definition.default ?? 0);
      if (typeof definition.min === "number") num = Math.max(definition.min, num);
      if (typeof definition.max === "number") num = Math.min(definition.max, num);
      next = num;
    } else if (definition.type === "select") {
      const allowed = (definition.options ?? []).map((option) => option.value);
      if (!allowed.includes(String(value))) next = String(definition.default ?? allowed[0] ?? "");
      else next = String(value);
    } else {
      next = String(value);
    }
    this.settings[id] = { ...(this.settings[id] ?? {}), [key]: next };
    await this.save();
  }

  private async copyInto(source: string, id: string): Promise<void> {
    if (!id || /[<>:"/\\|?*\x00-\x1F]/.test(id) || id === "." || id === "..") throw new Error("插件 id 不合法：" + id);
    const target = path.join(this.rootDir, id);
    await fs.rm(target, { recursive: true, force: true });
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.cp(source, target, { recursive: true });
  }

  async createFromTemplate(name: string): Promise<PluginView> {
    const safeName = name.trim();
    if (!safeName) throw new Error("插件名称不能为空");
    const base =
      safeName
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
        .replace(/\s+/g, "-")
        .replace(/^\.+|\.+$/g, "")
        .slice(0, 48) || `plugin-${Date.now()}`;
    let id = base;
    let index = 2;
    while (await this.readManifest(path.join(this.rootDir, id))) id = `${base}-${index++}`;
    const dir = path.join(this.rootDir, id);
    await fs.mkdir(dir, { recursive: true });
    const manifest: PluginManifest = {
      id,
      name: safeName,
      version: "0.1.0",
      description: "从模板创建的界面插件。",
      features: [],
      settings: [],
      webview: "webview.js",
      style: "style.css",
      author: "",
    };
    await fs.writeFile(path.join(dir, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    await fs.writeFile(
      path.join(dir, "README.md"),
      [
        `# ${safeName}`,
        "",
        "这是一个插件模板。",
        "",
        "- `plugin.json`：插件清单，id 必须保持唯一。",
        "- `webview.js`：界面注入脚本（后续插件运行时加载）。",
        "- `style.css`：插件样式。",
        "",
        "编辑完成后可在“设置 → 插件”中卸载，再把文件夹或 zip 安装回来。",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(dir, "webview.js"),
      [
        "(() => {",
        `  const box = document.createElement("div");`,
        `  box.id = "netease-plugin-${id}";`,
        `  box.textContent = "插件已加载：${safeName}";`,
        `  box.style.cssText = "position:fixed;right:18px;bottom:72px;z-index:99999;padding:8px 12px;border-radius:8px;background:rgba(10,16,24,.88);color:#fff;font:12px/1.4 'Microsoft YaHei UI',sans-serif;border:1px solid rgba(255,255,255,.25)";`,
        `  document.body.appendChild(box);`,
        "})();",
        "",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(dir, "style.css"),
      [
        "/* 插件样式模板 */",
        ":root {",
        "  --plugin-accent: #ff2d95;",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    this.state[id] = { installed: true, enabled: true };
    await this.save();
    const list = await this.list();
    return list.find((item) => item.id === id)!;
  }

  async hostEntries(): Promise<Array<{ id: string; dir: string; host: string }>> {
    const out: Array<{ id: string; dir: string; host: string }> = [];
    for (const plugin of await this.list()) {
      if (!plugin.enabled) continue;
      const dir = path.join(this.rootDir, plugin.id);
      const manifest = await this.readManifest(dir);
      if (manifest?.host) out.push({ id: plugin.id, dir, host: manifest.host });
    }
    return out;
  }

  private async scan(dir: string, builtin: boolean): Promise<Array<{ manifest: PluginManifest; dir: string; builtin: boolean }>> {
    const out: Array<{ manifest: PluginManifest; dir: string; builtin: boolean }> = [];
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      return out;
    }
    for (const name of entries) {
      if (name.startsWith("_")) continue;
      const itemDir = path.join(dir, name);
      try {
        if (!(await fs.stat(itemDir)).isDirectory()) continue;
        const manifest = await this.readManifest(itemDir);
        if (manifest) out.push({ manifest, dir: itemDir, builtin });
      } catch {
        /* ignore malformed package */
      }
    }
    return out;
  }

  private async findPluginDir(dir: string): Promise<string> {
    if (await this.readManifest(dir)) return dir;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const nested = path.join(dir, entry.name);
      if (await this.readManifest(nested)) return nested;
    }
    return dir;
  }

  private async readManifest(dir: string): Promise<PluginManifest | null> {
    try {
      const raw = JSON.parse(await fs.readFile(path.join(dir, "plugin.json"), "utf8")) as Partial<PluginManifest>;
      if (!raw.id || !raw.name || !raw.version) return null;
      const manifest: PluginManifest = {
        id: String(raw.id),
        name: String(raw.name),
        version: String(raw.version),
        description: raw.description ? String(raw.description) : "",
        features: Array.isArray(raw.features) ? raw.features.map(String) : [],
        webview: raw.webview ? String(raw.webview) : "",
        style: raw.style ? String(raw.style) : "",
        author: raw.author ? String(raw.author) : "",
        host: raw.host ? String(raw.host) : "",
        settings: [],
      };
      const settings = (raw as { settings?: unknown }).settings;
      if (Array.isArray(settings)) {
        manifest.settings = settings
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .filter((item) => typeof item.key === "string" && typeof item.label === "string" && ["boolean", "number", "select", "text"].includes(String(item.type)))
          .map((item) => ({
            key: String(item.key),
            label: String(item.label),
            type: item.type as "boolean" | "number" | "select" | "text",
            default: item.default as string | number | boolean | undefined,
            min: typeof item.min === "number" ? item.min : undefined,
            max: typeof item.max === "number" ? item.max : undefined,
            step: typeof item.step === "number" ? item.step : undefined,
            options: Array.isArray(item.options)
              ? item.options
                  .filter((option): option is Record<string, unknown> => Boolean(option && typeof option === "object"))
                  .map((option) => ({ value: String(option.value), label: String(option.label) }))
              : undefined,
          }));
      }
      return manifest;
    } catch {
      return null;
    }
  }
}
