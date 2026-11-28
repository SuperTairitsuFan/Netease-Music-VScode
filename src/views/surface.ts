import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

export type WebviewSurface = "sidebar" | "main" | "settings" | "extras";

export function nonce(): string {
  return randomBytes(16).toString("base64").replace(/[^a-zA-Z0-9]/g, "");
}

const SCRIPT_BY_SURFACE: Record<WebviewSurface, string> = {
  sidebar: "dist/sidebar.js",
  main: "dist/webview.js",
  settings: "dist/settings.js",
  extras: "dist/webview.js",
};

const TITLE_BY_SURFACE: Record<WebviewSurface, string> = {
  sidebar: "网易云音乐（非官方）",
  main: "网易云音乐（非官方）",
  settings: "网易云音乐（非官方）· 设置",
  extras: "网易云音乐（非官方）· 扩展组件",
};

export function buildHtml(ctx: vscode.ExtensionContext, webview: vscode.Webview, surface: WebviewSurface): string {
  const version = String(ctx.extension.packageJSON.version ?? "0");
  const script = webview
    .asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, ...SCRIPT_BY_SURFACE[surface].split("/")))
    .with({ query: `v=${encodeURIComponent(version)}` });
  const style = webview
    .asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, "dist", "webview.css"))
    .with({ query: `v=${encodeURIComponent(version)}` });
  const logo = webview.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, "media", "icon.png"));
  const n = nonce();
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} https: data:`,
    `media-src ${webview.cspSource} https: blob:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${n}' ${webview.cspSource}`,
    `connect-src ${webview.cspSource} https: ws://127.0.0.1:* ws://localhost:*`,
    `font-src ${webview.cspSource}`,
  ].join("; ");
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link rel="stylesheet" href="${style}" />
<title>${TITLE_BY_SURFACE[surface]}</title>
</head>
<body data-surface="${surface}">
<div id="app" data-logo="${logo}">
  <div class="boot"><span class="spinner"></span>正在加载网易云音乐…</div>
</div>
<script nonce="${n}" src="${script}"></script>
</body>
</html>`;
}
