"use strict";
// Minimal plugin host patched onto the 1.4.4 extension.
const vscode = require("vscode");
const fs = require("fs");
const path = require("path");

let ctx;
let patched = false;
const attached = new WeakSet();
const webviews = new Set();

function cacheRoot() {
  const cfg = vscode.workspace.getConfiguration("neteaseMusic");
  const cache = String(cfg.get("cache.dir") || "").trim();
  const base = cache || path.join(ctx.globalStorageUri.fsPath, "cache");
  return path.join(base, "plugins");
}

function publicDir() {
  return path.join(cacheRoot(), "public");
}

function ensurePublic() {
  const pub = publicDir();
  fs.mkdirSync(pub, { recursive: true });
  const docs = path.join(pub, "插件开发.md");
  const source = path.join(ctx.extensionPath, "插件开发.md");
  if (fs.existsSync(source)) fs.copyFileSync(source, docs);
  const template = path.join(pub, "template");
  fs.mkdirSync(template, { recursive: true });
  const manifest = {
    id: "plugin-template",
    name: "插件模板",
    version: "0.1.0",
    description: "复制这个目录，改 id/name 后安装。",
    webview: "webview.js",
    style: "style.css",
    features: [],
  };
  fs.writeFileSync(path.join(template, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  if (!fs.existsSync(path.join(template, "webview.js"))) {
    fs.writeFileSync(path.join(template, "webview.js"), "(() => {\n  console.log('[netease plugin] template');\n})();\n", "utf8");
  }
  if (!fs.existsSync(path.join(template, "style.css"))) {
    fs.writeFileSync(path.join(template, "style.css"), "/* plugin styles */\n", "utf8");
  }
  return pub;
}

function readManifest(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, "plugin.json"), "utf8").replace(/^\uFEFF/, "");
    const m = JSON.parse(raw);
    if (!m || !m.id || !m.name || !m.version) return null;
    return {
      id: String(m.id),
      name: String(m.name),
      version: String(m.version),
      description: String(m.description || ""),
      webview: String(m.webview || ""),
      style: String(m.style || ""),
      features: Array.isArray(m.features) ? m.features.map(String) : [],
    };
  } catch {
    return null;
  }
}

function readState() {
  return ctx.globalState.get("netease.plugins.state") || {};
}

async function writeState(state) {
  await ctx.globalState.update("netease.plugins.state", state);
}

function listPlugins() {
  const root = cacheRoot();
  const state = readState();
  let names = [];
  try {
    names = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("_")).map((e) => e.name);
  } catch {}
  const items = [];
  for (const name of names) {
    const manifest = readManifest(path.join(root, name));
    if (!manifest) continue;
    const s = state[manifest.id] || {};
    items.push({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      features: manifest.features,
      builtin: false,
      installed: true,
      enabled: s.enabled !== false,
      dir: path.join(root, name),
    });
  }
  return items;
}

function assetsFor(webview) {
  const items = [];
  for (const plugin of listPlugins()) {
    if (!plugin.enabled) continue;
    const dir = plugin.dir;
    const manifest = readManifest(dir);
    if (!manifest) continue;
    const style = manifest.style ? path.join(dir, manifest.style) : "";
    const script = manifest.webview ? path.join(dir, manifest.webview) : "";
    items.push({
      id: plugin.id,
      script: script && fs.existsSync(script) ? webview.asWebviewUri(vscode.Uri.file(script)).toString() : undefined,
      style: style && fs.existsSync(style) ? webview.asWebviewUri(vscode.Uri.file(style)).toString() : undefined,
    });
  }
  return items;
}

async function postList(webview) {
  webview.postMessage({ type: "pluginList", items: listPlugins(), dir: publicDir() });
}

function safeId(name) {
  const value = String(name)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 48);
  return value && value !== "public" ? value : `plugin-${Date.now()}`;
}

function reconcilePluginDirs() {
  const root = cacheRoot();
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith("_") && entry.name !== "public");
  } catch {
    return;
  }
  const state = readState();
  let changed = false;
  for (const entry of entries) {
    const source = path.join(root, entry.name);
    const manifest = readManifest(source);
    if (!manifest) continue;
    const desired = safeId(manifest.name);
    if (!desired || desired === entry.name) continue;
    const target = path.join(root, desired);
    if (fs.existsSync(target)) continue;
    try {
      fs.renameSync(source, target);
      manifest.id = desired;
      fs.writeFileSync(path.join(target, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
      if (state[manifest.id]) {
        state[desired] = state[manifest.id];
        delete state[manifest.id];
      }
      changed = true;
    } catch {}
  }
  if (changed) ctx.globalState.update("netease.plugins.state", state);
}

function createTemplate(name) {
  const root = cacheRoot();
  fs.mkdirSync(root, { recursive: true });
  let id = safeId(name);
  let n = 2;
  while (fs.existsSync(path.join(root, id))) id = `${safeId(name)}-${n++}`;
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true });
  const manifest = {
    id,
    name: String(name).trim() || "我的插件",
    version: "0.1.0",
    description: "从模板创建的界面插件。",
    features: [],
    webview: "webview.js",
    style: "style.css",
    author: "",
  };
  fs.writeFileSync(path.join(dir, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  fs.writeFileSync(
    path.join(dir, "webview.js"),
    [
      "(() => {",
      `  const box = document.createElement("div");`,
      `  box.id = "netease-plugin-${id}";`,
      `  box.textContent = "插件已加载：${String(name).trim() || "我的插件"}";`,
      `  box.style.cssText = "position:fixed;right:18px;bottom:72px;z-index:99999;padding:8px 12px;border-radius:8px;background:rgba(10,16,24,.88);color:#fff;font:12px/1.4 'Microsoft YaHei UI',sans-serif;border:1px solid rgba(255,255,255,.25)";`,
      `  document.body.appendChild(box);`,
      "})();",
      "",
    ].join("\n"),
    "utf8",
  );
  fs.writeFileSync(path.join(dir, "style.css"), "/* 插件样式模板 */\n:root { --plugin-accent: #ff2d95; }\n", "utf8");
  fs.writeFileSync(
    path.join(dir, "README.md"),
    `# ${manifest.name}\n\n修改 webview.js 和 style.css 后重新加载窗口即可生效。\n`,
    "utf8",
  );
  const state = readState();
  state[id] = { enabled: true };
  fs.writeFileSync(path.join(dir, "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  ctx.globalState.update("netease.plugins.state", state);
  return id;
}

async function handle(webview, msg) {
  if (!msg || msg.type !== "cmd") return false;
  const cmd = String(msg.cmd || "");
  const payload = msg.payload || {};
  if (cmd === "pluginList") {
    await postList(webview);
    return true;
  }
  if (cmd === "openPluginDocs") {
    const docs = path.join(ensurePublic(), "插件开发.md");
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(docs));
    await vscode.window.showTextDocument(doc, { preview: false });
    return true;
  }
  if (cmd === "openPluginDir") {
    const id = String(payload.id || "");
    const dir = id ? path.join(cacheRoot(), id) : ensurePublic();
    fs.mkdirSync(dir, { recursive: true });
    try {
      await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(dir));
    } catch {
      await vscode.env.openExternal(vscode.Uri.file(dir));
    }
    return true;
  }
  if (cmd === "createPluginTemplate") {
    const name = await vscode.window.showInputBox({
      title: "创建插件模板",
      prompt: "输入插件名称",
      placeHolder: "例如：我的界面主题",
      validateInput: (value) => (value.trim() ? undefined : "名称不能为空"),
    });
    if (!name?.trim()) return true;
    try {
      const id = createTemplate(name);
      broadcast();
      vscode.window.showInformationMessage(`插件模板已创建：${path.join(cacheRoot(), id)}`);
    } catch (err) {
      vscode.window.showErrorMessage(`创建插件失败：${err.message}`);
    }
    return true;
  }
  if (cmd === "setPluginEnabled") {
    const state = readState();
    state[String(payload.id)] = { enabled: Boolean(payload.enabled) };
    await writeState(state);
    broadcast();
    return true;
  }
  if (cmd === "removePlugin") {
    const id = String(payload.id || "");
    const dir = path.join(cacheRoot(), id);
    if (id && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    const state = readState();
    delete state[id];
    await writeState(state);
    broadcast();
    return true;
  }
  if (cmd === "choosePlugin") {
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: "安装插件文件夹",
      title: "选择包含 plugin.json 的插件文件夹",
    });
    if (!picked?.[0]) return true;
    try {
      const src = picked[0].fsPath;
      const manifest = readManifest(src);
      if (!manifest) throw new Error("目录缺少有效的 plugin.json");
      const root = cacheRoot();
      fs.mkdirSync(root, { recursive: true });
      const dest = path.join(root, manifest.id);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(src, dest, { recursive: true });
      const state = readState();
      state[manifest.id] = { enabled: true };
      await writeState(state);
      broadcast();
      vscode.window.showInformationMessage(`插件已安装：${manifest.name}`);
    } catch (err) {
      vscode.window.showErrorMessage(`插件安装失败：${err.message}`);
    }
    return true;
  }
  return false;
}

function broadcast() {
  for (const view of webviews) {
    postList(view).catch(() => undefined);
    try {
      view.postMessage({ type: "pluginAssets", assets: assetsFor(view) });
    } catch {}
  }
}

function attach(webview) {
  if (attached.has(webview)) return;
  attached.add(webview);
  webviews.add(webview);
  webview.onDidReceiveMessage(async (msg) => {
    try {
      await handle(webview, msg);
    } catch (err) {
      vscode.window.showErrorMessage(`插件操作失败：${err.message}`);
    }
    if (msg?.type === "ready") {
      // The old App also receives ready; only send plugin assets/list.
      setTimeout(() => {
        postList(webview).catch(() => undefined);
        try {
          webview.postMessage({ type: "pluginAssets", assets: assetsFor(webview) });
        } catch {}
      }, 50);
    }
  });
}

function install(context) {
  if (patched) return;
  ctx = context;
  patched = true;
  try {
    reconcilePluginDirs();
    ensurePublic();
  } catch {}
  const originalCreate = vscode.window.createWebviewPanel.bind(vscode.window);
  vscode.window.createWebviewPanel = (...args) => {
    const options = args[3] || {};
    const roots = Array.isArray(options.localResourceRoots) ? options.localResourceRoots.slice() : [];
    const root = vscode.Uri.file(cacheRoot());
    if (!roots.some((item) => item.toString() === root.toString())) roots.push(root);
    args[3] = { ...options, localResourceRoots: roots };
    const panel = originalCreate(...args);
    attach(panel.webview);
    return panel;
  };
}

module.exports = { install, listPlugins, cacheRoot };
