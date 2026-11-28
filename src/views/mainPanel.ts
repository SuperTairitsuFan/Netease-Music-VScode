import * as vscode from "vscode";
import type { HostMessage, WebviewMessage } from "../protocol";
import { buildHtml } from "./surface";

export interface MainPanelDeps {
  handleCommand: (cmd: string, payload?: unknown, surface?: "main" | "settings") => Promise<void> | void;
  onAudio?: (msg: WebviewMessage) => void;
  onVisibility?: (visible: boolean) => void;
  pluginRoot?: () => string;
}

/** Editor-area content area: playlist / album / artist / search / home pages. */
export class MainPanelProvider implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private ready = false;
  private surface: "main" | "settings" = "main";
  private disposables: vscode.Disposable[] = [];

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly deps: MainPanelDeps,
  ) {}

  get visible(): boolean {
    return Boolean(this.panel?.visible);
  }

  get isReady(): boolean {
    return this.ready && Boolean(this.panel);
  }

  get surfaceKind(): "main" | "settings" {
    return this.surface;
  }

  private mount(surface: "main" | "settings"): void {
    if (!this.panel) return;
    this.surface = surface;
    this.ready = false;
    this.panel.title = surface === "settings" ? "网易云音乐 · 设置" : "网易云音乐";
    this.panel.webview.html = buildHtml(this.ctx, this.panel.webview, surface);
  }

  createOrShow(): void {
    if (this.panel) {
      if (this.surface === "settings") this.showMain();
      this.panel.reveal(undefined, true);
      return;
    }
    this.panel = vscode.window.createWebviewPanel(
      "neteaseMusic.main",
      "网易云音乐",
      { viewColumn: vscode.ViewColumn.One, preserveFocus: true },
      {
        enableScripts: true,
        // 主界面隐藏时释放 webview 上下文；播放宿主在侧边栏，不受影响。
        retainContextWhenHidden: false,
        localResourceRoots: [
          this.ctx.extensionUri,
          this.ctx.globalStorageUri,
          ...(this.deps.pluginRoot ? [vscode.Uri.file(this.deps.pluginRoot())] : []),
        ],
      },
    );
    this.surface = "main";
    this.ready = false;
    this.panel.webview.html = buildHtml(this.ctx, this.panel.webview, "main");
    this.panel.iconPath = vscode.Uri.joinPath(this.ctx.extensionUri, "media", "icon.png");
    this.panel.onDidDispose(() => {
      this.panel = undefined;
      this.ready = false;
      this.surface = "main";
    });
    this.panel.onDidChangeViewState((event) => {
      if (!event.webviewPanel.visible) this.deps.onVisibility?.(false);
      else {
        this.deps.onVisibility?.(true);
        this.post({ type: "theme", kind: String(vscode.window.activeColorTheme.kind) });
      }
    });
    this.panel.webview.onDidReceiveMessage((msg: WebviewMessage) => void this.onMessage(msg));
  }

  /** Open the settings page in this same editor tab, with a back button. */
  showSettings(): void {
    this.createOrShow();
    if (!this.panel) return;
    if (this.surface === "settings") {
      this.panel.reveal(undefined, true);
      return;
    }
    this.mount("settings");
  }

  /** Return from settings to the main page in the same editor tab. */
  showMain(): void {
    if (!this.panel) {
      this.createOrShow();
      return;
    }
    if (this.surface === "main") {
      this.panel.reveal(undefined, true);
      return;
    }
    this.mount("main");
  }

  async reveal(): Promise<void> {
    this.createOrShow();
  }

  private async onMessage(msg: WebviewMessage): Promise<void> {
    if (msg.type === "ready") {
      this.ready = true;
      await this.deps.handleCommand("ready", undefined, this.surface);
      return;
    }
    if (msg.type === "cmd") {
      await this.deps.handleCommand(msg.cmd, msg.payload, this.surface);
      return;
    }
    this.deps.onAudio?.(msg);
  }

  post(msg: HostMessage): void {
    if (!this.panel || !this.ready) return;
    void this.panel.webview.postMessage(msg);
  }

  postRaw(msg: unknown): void {
    if (!this.panel || !this.ready) return;
    void this.panel.webview.postMessage(msg);
  }

  asWebviewUri(filePath: string): string {
    if (!this.panel) return "";
    return this.panel.webview.asWebviewUri(vscode.Uri.file(filePath)).toString();
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.panel?.dispose();
    this.panel = undefined;
  }
}
