import type * as vscode from "vscode";
import type { HostMessage } from "../protocol";
import type { MainPanelProvider } from "./mainPanel";

export interface SettingsPanelDeps {
  handleCommand: (cmd: string, payload?: unknown, surface?: "settings") => Promise<void> | void;
  /** Settings is rendered inside the existing main webview, not a new editor tab. */
  mainPanel: MainPanelProvider;
}

/** PC-client-style settings page, hosted by the main webview surface. */
export class SettingsPanelProvider {
  private tab = "account";

  constructor(
    _ctx: vscode.ExtensionContext,
    private readonly deps: SettingsPanelDeps,
  ) {}

  get activeTab(): string {
    return this.tab;
  }

  async open(tab?: string): Promise<void> {
    if (tab) this.tab = tab;
    this.deps.mainPanel.showSettings();
    if (this.deps.mainPanel.surfaceKind === "settings" && this.deps.mainPanel.isReady) {
      this.deps.mainPanel.post({ type: "switchTab", tab: this.tab });
      await this.deps.handleCommand("ready", undefined, "settings");
    }
  }

  setTab(tab: string): void {
    this.tab = tab;
    if (this.deps.mainPanel.surfaceKind === "settings") {
      this.deps.mainPanel.post({ type: "switchTab", tab });
    }
  }

  post(msg: HostMessage): void {
    if (this.deps.mainPanel.surfaceKind === "settings") this.deps.mainPanel.post(msg);
  }

  postRaw(msg: unknown): void {
    if (this.deps.mainPanel.surfaceKind === "settings") this.deps.mainPanel.postRaw(msg);
  }

  dispose(): void {
    /* owned by the main webview */
  }
}
