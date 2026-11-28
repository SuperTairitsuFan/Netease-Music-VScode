import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";

export type Quality = "standard" | "exhigh" | "lossless" | "hires" | "jyeffect" | "sky" | "jymaster";
export type OutputMode = "auto" | "webaudio" | "native";
export type PlayMode = "order" | "repeat" | "repeatOne" | "shuffle";
export type SortKey = "artist" | "album" | "title" | "duration" | "liked";
export const DEFAULT_SORT_PRIORITY: SortKey[] = ["artist", "album", "title", "duration", "liked"];
export const SIDEBAR_ITEMS = ["account", "recommend", "featured", "podcast", "roam", "following", "friends", "all", "liked", "recent", "downloads", "local", "cloud", "created", "subscribed", "albums"] as const;
export type SidebarItemKey = typeof SIDEBAR_ITEMS[number];
export const DEFAULT_SIDEBAR_ITEMS: SidebarItemKey[] = [...SIDEBAR_ITEMS];
export type HeadsetAction = "toggle" | "next" | "previous" | "volumeUp" | "volumeDown" | "none";
export type HeadsetGestureType = "clicks" | "long";
export interface HeadsetGesture { type: HeadsetGestureType; count: number; action: HeadsetAction }
export const DEFAULT_HEADSET_GESTURES: HeadsetGesture[] = [
  { type: "clicks", count: 1, action: "toggle" },
  { type: "clicks", count: 2, action: "next" },
  { type: "clicks", count: 3, action: "previous" },
  { type: "long", count: 1, action: "none" },
];

export interface ImmersiveConfig {
  autoHideSidebar: boolean;
  spectrum: boolean;
  lyricSettings: boolean;
  font: string;
  color: string;
  opacity: number;
  glow: boolean;
}

export type SpectrumScale = "linear" | "log" | "mel";

export interface SpectrumConfig {
  enabled: boolean;
  scale: SpectrumScale;
  delayMs: number;
  height: number;
  lineWidth: number;
  sensitivity: number;
  stripes: boolean;
}

export interface MusicConfig {
  output: {
    mode: OutputMode;
    device: string;
    sampleRate: string;
    bitDepth: string;
    sampleFormat: string;
    exclusive: boolean;
    bufferMs: number;
    bitPerfect: boolean;
    backend: "wasapi" | "asio";
    persistentSeek: boolean;
    hrtf: boolean;
    streaming: boolean;
  };
  quality: Quality;
  download: {
    quality: Quality | "auto";
    dir: string;
    filenameTemplate: string;
    concurrent: number;
    writeMetadata: boolean;
    saveLyric: boolean;
  };
  cover: { dir: string; filenameTemplate: string };
  cache: { enabled: boolean; dir: string; maxSizeMB: number; libraryEnabled: boolean };
  localMusic: { dir: string };
  api: { baseUrl: string; timeout: number; userAgent: string; realIP: string; cookie: string };
  playback: { volume: number; mode: PlayMode; rememberQueue: boolean; autoPlay: boolean; startOnLaunch: boolean; backgroundPlay: boolean };
  lyricsOverlay: { enabled: boolean; startOnLaunch: boolean; font: string; size: number; color: string; opacity: number; width: number; height: number; locked: boolean; x: number; y: number; weight: number; fontFile: string; borderWidth: number; borderColor: string };
  status: { showTitle: boolean; showLyrics: boolean; showLike: boolean; showFavorite: boolean; showMode: boolean; showNavigation: boolean; showBuffer: boolean; showQueue: boolean };
  ui: { theme: string; showLyrics: boolean; panels: Record<string, boolean>; compact: boolean; autoOpen: boolean };
  list: { sortPriority: SortKey[] };
  sidebar: { visible: SidebarItemKey[]; accountSet: boolean };
  headset: { gestures: HeadsetGesture[] };
  immersive: ImmersiveConfig;
  spectrum: SpectrumConfig;
  components: { dir: string; nativeEnginePath: string; verifyHash: boolean; downloadUrl: string; autoDownload: boolean };
}

export interface QualityOption {
  key: Quality;
  label: string;
  short: string;
  tier: "free" | "vip" | "svip";
  description: string;
  /** NetEase `level` strings that mean this option was actually granted. */
  levels: string[];
}

/**
 * PC 客户端「音质播放设置」里的七档。顺序即界面顺序。
 * 服务端仍可能按版权 / 会员权益降级，界面以返回的 `level` 为准。
 */
export const QUALITY_OPTIONS: QualityOption[] = [
  {
    key: "standard",
    label: "标准",
    short: "标准",
    tier: "free",
    description: "128 kbps · MP3 · 44.1 kHz · 16-bit · 节省流量",
    levels: ["standard", "higher"],
  },
  {
    key: "exhigh",
    label: "极高",
    short: "极高",
    tier: "vip",
    description: "320 kbps · MP3 · 44.1 kHz · 16-bit · VIP",
    levels: ["exhigh", "higher", "standard"],
  },
  {
    key: "lossless",
    label: "无损",
    short: "无损",
    tier: "vip",
    description: "FLAC 无损 · 44.1/48 kHz · 16-bit · 约 900–1100 kbps · VIP",
    levels: ["lossless", "exhigh"],
  },
  {
    key: "hires",
    label: "高解析度无损",
    short: "Hi-Res",
    tier: "vip",
    description: "Hi-Res FLAC · 48–192 kHz · 24-bit · 最高约 4600 kbps · VIP",
    levels: ["hires", "lossless"],
  },
  {
    key: "jyeffect",
    label: "高清臻音",
    short: "臻音",
    tier: "svip",
    description: "高清臻音 · 48–192 kHz · 24-bit · SVIP",
    levels: ["jyeffect", "hires"],
  },
  {
    key: "sky",
    label: "沉浸环绕声",
    short: "沉浸",
    tier: "svip",
    description: "沉浸环绕声 · 5.1 多声道 · 需原生引擎；双声道设备需开启 HRTF 下混 · SVIP",
    levels: ["sky", "jymaster", "hires"],
  },
  {
    key: "jymaster",
    label: "超清母带",
    short: "母带",
    tier: "svip",
    description: "超清母带 · 48–192 kHz · 24-bit · 最高约 4600 kbps · SVIP",
    levels: ["jymaster", "hires"],
  },
];

export const QUALITY_ORDER: Quality[] = QUALITY_OPTIONS.map((option) => option.key);

export const QUALITY_LABELS: Record<string, string> = Object.fromEntries(
  QUALITY_OPTIONS.map((option) => [option.key, option.label]),
) as Record<string, string>;

export const QUALITY_SHORT: Record<string, string> = Object.fromEntries(
  QUALITY_OPTIONS.map((option) => [option.key, option.short]),
) as Record<string, string>;

/** Extra labels the server can return even if they are not selectable anymore. */
QUALITY_LABELS.higher = "较高";
QUALITY_LABELS.jymaster = "超清母带";
QUALITY_SHORT.higher = "较高";

export const SONG_LEVEL_LABELS: Record<string, string> = {
  standard: "标准",
  higher: "较高",
  exhigh: "极高",
  lossless: "无损",
  hires: "Hi-Res",
  jyeffect: "高清臻音",
  sky: "沉浸环绕声",
  jymaster: "超清母带",
  none: "",
};

export function normalizeQuality(value: string | undefined): Quality {
  if (value && QUALITY_ORDER.includes(value as Quality)) return value as Quality;
  if (value === "higher") return "exhigh";
  return "exhigh";
}

export function getConfig(): MusicConfig {
  const c = vscode.workspace.getConfiguration("neteaseMusic");
  return {
    output: {
      mode: (c.get<string>("output.mode") ?? "webaudio") as OutputMode,
      device: c.get<string>("output.device") ?? "",
      sampleRate: c.get<string>("output.sampleRate") ?? "auto",
      bitDepth: c.get<string>("output.bitDepth") ?? "auto",
      sampleFormat: c.get<string>("output.sampleFormat") ?? "auto",
      exclusive: c.get<boolean>("output.exclusive") ?? false,
      bufferMs: c.get<number>("output.bufferMs") ?? 10,
      bitPerfect: c.get<boolean>("output.bitPerfect") ?? false,
      backend: c.get<string>("output.backend") === "asio" ? "asio" : "wasapi",
      persistentSeek: c.get<boolean>("output.persistentSeek") ?? false,
      hrtf: c.get<boolean>("output.hrtf") ?? false,
      streaming: c.get<boolean>("output.streaming") ?? true,
    },
    quality: normalizeQuality(c.get<string>("quality")),
    download: {
      quality: (() => {
        const value = c.get<string>("download.quality") ?? "auto";
        return value === "auto" ? "auto" : normalizeQuality(value);
      })(),
      dir: c.get<string>("download.dir") ?? "",
      filenameTemplate: c.get<string>("download.filenameTemplate") ?? "{artist} - {name}",
      concurrent: Math.max(1, Math.min(4, c.get<number>("download.concurrent") ?? 2)),
      writeMetadata: c.get<boolean>("download.writeMetadata") ?? true,
      saveLyric: c.get<boolean>("download.saveLyric") ?? true,
    },
    cover: {
      dir: c.get<string>("cover.dir") ?? "",
      filenameTemplate: c.get<string>("cover.filenameTemplate") ?? "{name} - {artist}",
    },
    cache: {
      enabled: c.get<boolean>("cache.enabled") ?? true,
      dir: c.get<string>("cache.dir") ?? "",
      maxSizeMB: Math.max(64, c.get<number>("cache.maxSizeMB") ?? 1024),
      libraryEnabled: c.get<boolean>("cache.libraryEnabled") ?? true,
    },
    localMusic: {
      dir: c.get<string>("localMusic.dir") ?? "",
    },
    api: {
      baseUrl: (c.get<string>("api.baseUrl") ?? "https://interface.music.163.com").replace(/\/+$/, ""),
      timeout: c.get<number>("api.timeout") ?? 15000,
      userAgent: c.get<string>("api.userAgent") ?? "",
      realIP: c.get<string>("api.realIP") ?? "",
      cookie: c.get<string>("api.cookie") ?? "",
    },
    status: {
      showLyrics: c.get<boolean>("status.showLyrics") ?? true,
      showTitle: c.get<boolean>("status.showTitle") ?? true,
      showLike: c.get<boolean>("status.showLike") ?? true,
      showFavorite: c.get<boolean>("status.showFavorite") ?? true,
      showMode: c.get<boolean>("status.showMode") ?? true,
      showNavigation: c.get<boolean>("status.showNavigation") ?? true,
      showBuffer: c.get<boolean>("status.showBuffer") ?? true,
      showQueue: c.get<boolean>("status.showQueue") ?? true,
    },
    lyricsOverlay: {
      enabled: c.get<boolean>("lyricsOverlay.enabled") ?? false,
      startOnLaunch: c.get<boolean>("lyricsOverlay.startOnLaunch") ?? true,
      font: c.get<string>("lyricsOverlay.font") ?? "Microsoft YaHei UI",
      size: Math.max(16, c.get<number>("lyricsOverlay.size") ?? 30),
      color: c.get<string>("lyricsOverlay.color") ?? "#ffffff",
      opacity: Math.max(20, Math.min(100, c.get<number>("lyricsOverlay.opacity") ?? 85)),
      width: Math.max(400, c.get<number>("lyricsOverlay.width") ?? 900),
      height: Math.max(100, c.get<number>("lyricsOverlay.height") ?? 220),
      locked: c.get<boolean>("lyricsOverlay.locked") ?? false,
      x: c.get<number>("lyricsOverlay.x") ?? -1,
      y: c.get<number>("lyricsOverlay.y") ?? -1,
      weight: Math.max(100, Math.min(900, c.get<number>("lyricsOverlay.weight") ?? 600)),
      fontFile: c.get<string>("lyricsOverlay.fontFile") ?? "",
      borderWidth: Math.max(0, Math.min(8, c.get<number>("lyricsOverlay.borderWidth") ?? 0)),
      borderColor: c.get<string>("lyricsOverlay.borderColor") ?? "#ffffff",
    },
    playback: {
      volume: Math.max(0, Math.min(100, c.get<number>("playback.volume") ?? 80)),
      mode: (c.get<string>("playback.mode") ?? "order") as PlayMode,
      rememberQueue: c.get<boolean>("playback.rememberQueue") ?? true,
      autoPlay: c.get<boolean>("playback.autoPlay") ?? false,
      startOnLaunch: c.get<boolean>("playback.startOnLaunch") ?? false,
      backgroundPlay: c.get<boolean>("playback.backgroundPlay") ?? true,
    },
    headset: {
      gestures: (() => {
        const raw = c.get<HeadsetGesture[]>("headset.gestures");
        if (!Array.isArray(raw)) return [...DEFAULT_HEADSET_GESTURES];
        const valid = raw.filter((item) => item && ["clicks", "long"].includes(item.type) && Number(item.count) >= 1 && Number(item.count) <= 9);
        return valid.length ? valid : [...DEFAULT_HEADSET_GESTURES];
      })(),
    },
    immersive: {
      autoHideSidebar: c.get<boolean>("immersive.autoHideSidebar") ?? true,
      spectrum: c.get<boolean>("immersive.spectrum") ?? true,
      lyricSettings: c.get<boolean>("immersive.lyricSettings") ?? true,
      font: c.get<string>("immersive.font") ?? "Microsoft YaHei UI",
      color: c.get<string>("immersive.color") ?? "#ffffff",
      opacity: Math.max(0.2, Math.min(1, c.get<number>("immersive.opacity") ?? 0.92)),
      glow: c.get<boolean>("immersive.glow") ?? true,
    },
    spectrum: {
      enabled: c.get<boolean>("spectrum.enabled") ?? false,
      scale: (() => {
        const raw = String(c.get<string>("spectrum.scale") ?? "log");
        return raw === "linear" || raw === "mel" ? raw : "log";
      })(),
      delayMs: Math.max(-5000, Math.min(5000, c.get<number>("spectrum.delayMs") ?? 0)),
      height: Math.max(120, Math.min(520, c.get<number>("spectrum.height") ?? 360)),
      lineWidth: Math.max(0.5, Math.min(4, c.get<number>("spectrum.lineWidth") ?? 1.6)),
      sensitivity: Math.max(0.1, Math.min(8, c.get<number>("spectrum.sensitivity") ?? 1)),
      stripes: c.get<boolean>("spectrum.stripes") ?? true,
    },
    sidebar: {
      accountSet: c.get<boolean>("sidebar.accountSet") ?? false,
      visible: (() => {
        const raw = c.get<string[]>("sidebar.visible");
        if (!raw) return [...DEFAULT_SIDEBAR_ITEMS];
        const valid = raw.filter((key): key is SidebarItemKey => SIDEBAR_ITEMS.includes(key as SidebarItemKey));
        // 旧版“我的收藏”与收藏歌单重复，升级后换成“收藏的专辑”。
        if (raw.includes("collections") && !valid.includes("albums")) valid.push("albums");
        if (!(c.get<boolean>("sidebar.accountSet") ?? false) && !valid.includes("account")) valid.unshift("account");
        return valid;
      })(),
    },
    list: {
      sortPriority: (() => {
        const raw = c.get<string[]>("list.sortPriority") ?? [];
        const valid = raw.filter((key): key is SortKey => DEFAULT_SORT_PRIORITY.includes(key as SortKey));
        for (const key of DEFAULT_SORT_PRIORITY) if (!valid.includes(key)) valid.push(key);
        return valid;
      })(),
    },
    ui: {
      theme: c.get<string>("ui.theme") ?? "auto",
      showLyrics: c.get<boolean>("ui.showLyrics") ?? true,
      panels: c.get<Record<string, boolean>>("ui.panels") ?? {},
      compact: c.get<boolean>("ui.compact") ?? false,
      autoOpen: c.get<boolean>("ui.autoOpen") ?? true,
    },
    components: {
      dir: c.get<string>("components.dir") ?? "",
      nativeEnginePath: c.get<string>("components.nativeEnginePath") ?? "",
      verifyHash: c.get<boolean>("components.verifyHash") ?? true,
      downloadUrl: c.get<string>("components.downloadUrl") ?? "",
      autoDownload: c.get<boolean>("components.autoDownload") ?? true,
    },
  };
}

export function defaultMusicDir(): string {
  const home = os.homedir();
  const xdg = process.env.XDG_MUSIC_DIR;
  if (xdg) return path.join(xdg, "NetEaseMusic");
  switch (process.platform) {
    case "win32": {
      const profile = process.env.USERPROFILE || home;
      return path.join(profile, "Music", "NetEaseMusic");
    }
    case "darwin":
      return path.join(home, "Music", "NetEaseMusic");
    default:
      return path.join(home, "Music", "NetEaseMusic");
  }
}

export function defaultCacheDir(ctx: vscode.ExtensionContext): string {
  return path.join(ctx.globalStorageUri.fsPath, "cache", "songs");
}

export function audioCacheDir(ctx: vscode.ExtensionContext, configured?: string): string {
  return configured ? path.join(configured, "songs") : defaultCacheDir(ctx);
}

export function defaultComponentsDir(ctx: vscode.ExtensionContext): string {
  return path.join(ctx.globalStorageUri.fsPath, "components");
}
