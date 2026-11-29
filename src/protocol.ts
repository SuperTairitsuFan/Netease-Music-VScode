import type {
  Account,
  AlbumDetail,
  AlbumRef,
  ArtistDetail,
  ArtistRef,
  Comment,
  DjRadio,
  FavoritePickerEntry,
  HomeFeed,
  PlaylistDetail,
  PlaylistRef,
  SearchResult,
  SongPage,
  Subscriber,
  Toplist,
  Track,
  UserPage,
  FriendUser,
  PrivateMessage,
} from "./api/types";
import type { MusicConfig, PlayMode, Quality, QualityOption, SortKey } from "./config";

export type WebviewSurface = "sidebar" | "main" | "settings" | "extras";

export interface NativeFormatView {
  sampleRate: number;
  bits: number;
  channels: number;
  sampleFormat: string;
}

export interface OutputView {
  kind: "webaudio" | "native" | "none";
  label: string;
  detail: string;
  backend?: string;
  format?: NativeFormatView;
  deviceName?: string;
  unavailableReason?: string;
}

export interface PlaybackSource {
  id: number;
  name: string;
  kind?: "playlist" | "album" | "artist" | "daily" | "other";
}

export interface PlayerState {
  track: Track | null;
  playing: boolean;
  loading: boolean;
  /** seconds */
  position: number;
  /** seconds */
  duration: number;
  /** seconds buffered by the audio element; 0 when unknown */
  buffered?: number;
  /** playback rate, 1 = normal */
  rate: number;
  volume: number;
  mode: PlayMode;
  quality: Quality;
  /** quality actually granted by the server for the current stream */
  actualQuality: string;
  liked: boolean;
  /** all locally known liked song ids (used by sorting/filtering) */
  likedIds: number[];
  error: string | null;
  output: OutputView;
  queueLength: number;
  index: number;
  queueSources: Array<PlaybackSource | null>;
  preparing: number;
}

export interface ResourceStatsView {
  extensionPath: string;
  extensionBytes: number;
  cacheBytes: number;
  cacheFiles: number;
  downloadBytes: number;
  downloadFiles: number;
  coverBytes: number;
  coverFiles: number;
  localBytes: number;
  localFiles: number;
  hostRss: number;
  hostCpu: number;
}

export interface SettingsView {
  version: string;
  stats: ResourceStatsView;
  showTitle: boolean;
  showLyricsButton: boolean;
  showLike: boolean;
  showFavorite: boolean;
  showMode: boolean;
  showNavigation: boolean;
  showBuffer: boolean;
  showQueue: boolean;
  immersiveAutoHide: boolean;
  immersiveSpectrum: boolean;
  immersiveLyricSettings: boolean;
  spectrumEnabled: boolean;
  spectrumScale: import("./config").SpectrumScale;
  spectrumDelayMs: number;
  spectrumHeight: number;
  spectrumLineWidth: number;
  spectrumSensitivity: number;
  spectrumStripes: boolean;
  immersiveFont: string;
  immersiveColor: string;
  immersiveOpacity: number;
  immersiveGlow: boolean;
  lyricsEnabled: boolean;
  lyricsStartOnLaunch: boolean;
  lyricsFont: string;
  lyricsSize: number;
  lyricsColor: string;
  lyricsOpacity: number;
  lyricsWidth: number;
  lyricsHeight: number;
  lyricsLocked: boolean;
  lyricsX: number;
  lyricsY: number;
  lyricsWeight: number;
  lyricsFontFile: string;
  lyricsBorderWidth: number;
  lyricsBorderColor: string;
  fonts: string[];
  shortcuts: Record<string, string>;
  quality: Quality;
  downloadQuality: string;
  downloadDir: string;
  coverDir: string;
  coverFilenameTemplate: string;
  cacheDir: string;
  cacheLocked: boolean;
  localMusicDir: string;
  componentsDir: string;
  outputMode: string;
  device: string;
  sampleRate: string;
  bitDepth: string;
  sampleFormat: string;
  exclusive: boolean;
  bitPerfect: boolean;
  persistentSeek: boolean;
  hrtf: boolean;
  nativeBackend: "wasapi" | "asio";
  bufferMs: number;
  volume: number;
  mode: string;
  backgroundPlay: boolean;
  autoPlay: boolean;
  startOnLaunch: boolean;
  rememberQueue: boolean;
  themeMode: string;
  compact: boolean;
  showLyrics: boolean;
  autoOpen: boolean;
  nativeEnginePath: string;
  verifyHash: boolean;
  autoDownload: boolean;
  downloadUrl: string;
  filenameTemplate: string;
  downloadConcurrent: number;
  writeMetadata: boolean;
  saveLyric: boolean;
  cacheEnabled: boolean;
  cacheMaxSizeMB: number;
  libraryCacheEnabled: boolean;
}

export interface ComponentView {
  id: string;
  removable: boolean;
  name: string;
  version: string;
  kind: string;
  description?: string;
  status: "ready" | "disabled" | "invalid" | "incompatible" | "removed";
  enabled: boolean;
  bundled: boolean;
  platform: string;
  arch: string;
  entry: string;
  dir: string;
  hashOk: boolean;
  reason?: string;
  formats?: NativeFormatView[];
  backend?: string;
}

export interface NativeStatusView {
  installed: boolean;
  enabled: boolean;
  ready: boolean;
  path?: string;
  version?: string;
  backend?: string;
  backends?: string[];
  reason?: string;
  devices?: Array<{
    id: string;
    name: string;
    backend: string;
    isDefault: boolean;
    formats: NativeFormatView[];
  }>;
}

export interface DownloadTaskView {
  id: string;
  songId: number;
  name: string;
  artists: string;
  status: "queued" | "downloading" | "done" | "error" | "cancelled";
  received: number;
  total: number;
  quality: string;
  error?: string;
  path?: string;
}

export type SearchKind = "all" | "song" | "playlist" | "album" | "artist" | "user" | "lyric" | "radio";

export interface SearchView {
  query: string;
  kind: SearchKind;
  songs: Track[];
  playlists: PlaylistRef[];
  albums?: import("./api/types").AlbumRef[];
  artists?: import("./api/types").ArtistRef[];
  users?: import("./api/types").UserProfile[];
  lyrics?: import("./api/types").LyricHit[];
  radios?: import("./api/types").DjRadio[];
  loading: boolean;
  error?: string;
  total?: number;
}

export interface CommentsView {
  total: number;
  hot: Comment[];
  comments: Comment[];
  loading: boolean;
  more: boolean;
  offset: number;
  error?: string;
}

export interface SubscribersView {
  total: number;
  subscribers: Subscriber[];
  loading: boolean;
  more: boolean;
  offset: number;
  error?: string;
}

export interface LocalTrackView {
  path: string;
  /** negative local hash, or the original NetEase song id when known */
  id: number;
  songId?: number;
  name: string;
  artists: string;
  album: string;
  size: number;
  ext: string;
}

export type NavKey = "recommend" | "featured" | "podcast" | "roam" | "following" | "recent" | "collections" | "downloads" | "local" | "cloud" | "liked";

export type PageKind =
  | "recommend"
  | "featured"
  | "podcast"
  | "roam"
  | "following"
  | "playlist"
  | "song"
  | "user"
  | "album"
  | "artist"
  | "radioDetail"
  | "artistSongs"
  | "search"
  | "queue"
  | "downloads"
  | "recent"
  | "collections"
  | "local"
  | "cloud"
  | "now"
  | "friends";

export type PageTab = "songs" | "comments" | "subscribers";

export interface PageView {
  kind: PageKind;
  title: string;
  subtitle?: string;
  loading?: boolean;
  error?: string;
  activeTab?: PageTab;
  home?: HomeFeed;
  playlist?: PlaylistDetail;
  song?: SongPage;
  user?: UserPage;
  album?: AlbumDetail;
  artist?: ArtistDetail;
  artistAll?: Track[];
  artistAllTotal?: number;
  artistAllOffset?: number;
  artistAllHasMore?: boolean;
  artistAllLoading?: boolean;
  radio?: import("./api/types").DjRadio;
  radioPrograms?: Track[];
  search?: SearchView;
  comments?: CommentsView;
  subscribers?: SubscribersView;
  recent?: Track[];
  collections?: PlaylistRef[];
  local?: LocalTrackView[];
  cloud?: Track[];
  roam?: Track[];
  following?: ArtistRef[];
  friends?: FriendsView;
}

export interface FriendsView {
  friends: FriendUser[];
  activeId?: number;
  messages: PrivateMessage[];
  loading?: boolean;
  error?: string;
}

export interface ListenTogetherView {
  status: "idle" | "joining" | "connected" | "error";
  roomId?: string;
  inviterId?: string;
  trackId?: number;
  trackName?: string;
  artists?: string;
  position?: number;
  playing?: boolean;
  message?: string;
}

export interface SidebarState {
  account: Account | null;
  liked: PlaylistRef | null;
  created: PlaylistRef[];
  subscribed: PlaylistRef[];
  albums?: AlbumRef[];
  counts: {
    liked: number;
    recent: number;
    downloads: number;
    local: number;
    cloud: number;
  };
  active: string;
  collapsed: Record<string, boolean>;
  version: string;
  visible: string[];
  accountSet?: boolean;
}

export interface PluginAssetView {
  id: string;
  version?: string;
  script?: string;
  style?: string;
}

export interface PluginSettingOption {
  value: string;
  label: string;
}

export interface PluginSettingDefinition {
  key: string;
  label: string;
  type: "boolean" | "number" | "select" | "text";
  default?: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: PluginSettingOption[];
}

export interface PluginSettingView extends PluginSettingDefinition {
  value: string | number | boolean;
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

export interface SettingsState {
  account: Account | null;
  plugins: PluginView[];
  pluginAssets?: PluginAssetView[];
  pluginsDir: string;
  spectrumPluginEnabled: boolean;
  settings: SettingsView;
  qualityOptions: QualityOption[];
  components: ComponentView[];
  native: NativeStatusView;
  activeTab: string;
  version: string;
  platform: string;
  arch: string;
  sortPriority: SortKey[];
  sidebarVisible: string[];
  output: OutputView;
  actualQuality: string;
  headsetGestures: import("./config").HeadsetGesture[];
  loggedIn: boolean;
  vip: "none" | "vip" | "svip";
}

export interface SpectrumSocketView {
  url: string;
}

export interface InitState {
  player: PlayerState;
  account: Account | null;
  queue: Track[];
  queueSources: Array<PlaybackSource | null>;
  settings: SettingsView;
  page: PageView;
  panels: Record<string, boolean>;
  sortPriority: SortKey[];
  immersive: import("./config").ImmersiveConfig;
  spectrum: import("./config").SpectrumConfig;
  spectrumPluginEnabled: boolean;
  pluginAssets?: PluginAssetView[];
  pluginSettings?: Record<string, Record<string, string | number | boolean>>;
  spectrumSocket?: SpectrumSocketView;
  lyricOffsets: Record<string, number>;
  components: ComponentView[];
  native: NativeStatusView;
  downloads: DownloadTaskView[];
  showLyrics: boolean;
  compact: boolean;
  theme: string;
  version: string;
  platform: string;
  arch: string;
}

export interface LoadRequest {
  song: Track;
  /** remote URL (WebAudio path) */
  url?: string;
  /** vscode-webview resource URI for a cached local file (native decode path) */
  localUri?: string;
  native: boolean;
  /** local file playback: no URL resolution, no native engine */
  local?: boolean;
  position: number;
  volume: number;
  duration: number;
  gain?: number;
  trialEnd?: number;
  sourceSampleRate?: number;
  /** source bit depth when known (16/24/32) */
  sourceBits?: number;
  /** use integer PCM frames (bit-perfect path) */
  integerPcm?: boolean;
}

export type HostMessage =
  | { type: "init"; state: InitState }
  | { type: "sidebarInit"; state: SidebarState }
  | { type: "settingsInit"; state: SettingsState }
  | { type: "state"; state: PlayerState }
  | { type: "page"; page: PageView }
  | { type: "lyric"; songId: number; lrc: string; translation: string }
  | { type: "friendMessages"; activeId: number; messages: PrivateMessage[] }
  | { type: "spectrum"; bands: number[] }
  | { type: "sortPriority"; keys: SortKey[] }
  | { type: "sidebarVisible"; keys: string[] }
  | { type: "headsetGestures"; gestures: import("./config").HeadsetGesture[] }
  | { type: "immersiveConfig"; config: import("./config").ImmersiveConfig }
  | { type: "spectrumConfig"; config: import("./config").SpectrumConfig }
  | { type: "spectrumSocket"; socket: SpectrumSocketView }
  | { type: "plugins"; items: PluginView[] }
  | { type: "pluginAssets"; assets: PluginAssetView[] }
  | { type: "pluginSettings"; settings: Record<string, Record<string, string | number | boolean>> }
  | { type: "listen"; listen: ListenTogetherView }
  | { type: "spectrumPlugin"; enabled: boolean }
  | { type: "lyricOffset"; trackId: number; offset: number }
  | { type: "outputState"; output: OutputView; actualQuality: string }
  | { type: "comments"; view: CommentsView }
  | { type: "commentReplies"; parentId: number; comments: Comment[]; total: number; more: boolean; error?: string }
  | { type: "commentLike"; commentId: number; liked: boolean; likedCount: number }
  | { type: "subscribers"; view: SubscribersView }
  | { type: "account"; account: Account | null }
  | { type: "sidebar"; state: SidebarState }
  | { type: "settings"; settings: SettingsView }
  | { type: "queue"; tracks: Track[]; index: number; sources?: Array<PlaybackSource | null> }
  | { type: "toggleQueue" }
  | { type: "queuePopup"; open: boolean }
  | { type: "downloads"; tasks: DownloadTaskView[] }
  | { type: "components"; items: ComponentView[]; native: NativeStatusView }
  | { type: "engineInfo"; info: NativeStatusView }
  | { type: "toast"; kind: "info" | "error" | "success"; message: string }
  | { type: "load"; request: LoadRequest }
  | { type: "control"; action: "play" | "pause" | "stop" | "seek" | "volume" | "rate"; value?: number }
  | { type: "nativeReady"; songId: number; format: NativeFormatView; maxChunkFrames: number }
  | { type: "nativePcmAck"; seq: number }
  | { type: "nativeFallback"; songId: number; reason: string }
  | { type: "playerError"; message: string }
  | { type: "theme"; kind: string }
  | { type: "qr"; dataUrl: string; qrContent: string; code: number; message: string }
  | { type: "loginResult"; ok: boolean; message: string }
  | { type: "openLogin" }
  | { type: "switchTab"; tab: string }
  | { type: "favoritePicker"; trackId: number; playlists: FavoritePickerEntry[] }
  | { type: "toggleFavoritePicker"; trackId: number; playlists: FavoritePickerEntry[] }
  | { type: "playlists"; state: SidebarState };

export type WebviewCommand =
  | "ready"
  | "openDir"
  | "clearCache"
  | "moveSortPriority"
  | "setSidebarItem"
  | "setHeadsetGesture"
  | "setLyricOffset"
  | "resetImmersive"
  | "resetHeadset"
  | "refreshLibraryCache"
  | "refreshRecommendCache"
  | "restartApp"
  | "setSleepTimer"
  | "setPlaybackRate"
  | "nav"
  | "openPlaylist"
  | "openSongDetail"
  | "followSongDetail"
  | "openSongComments"
  | "immersive"
  | "toggleSpectrum"
  | "installPlugin"
  | "setPluginEnabled"
  | "removePlugin"
  | "choosePlugin"
  | "choosePluginFolder"
  | "createPluginTemplate"
  | "setPluginSetting"
  | "openPluginDocs"
  | "openPluginDir"
  | "pluginAssetStatus"
  | "postComment"
  | "loadCommentReplies"
  | "likeComment"
  | "replyComment"
  | "openUser"
  | "openMyProfile"
  | "openArtistByName"
  | "fixSampleRate"
  | "openLiked"
  | "openAllMusic"
  | "openRecent"
  | "openCollections"
  | "openDownloads"
  | "openLocal"
  | "openCloud"
  | "openSettings"
  | "createPlaylist"
  | "deletePlaylist"
  | "movePlaylist"
  | "setVolume"
  | "openFriends"
  | "openFriendChat"
  | "sendFriendMessage"
  | "copyText"
  | "joinListen"
  | "leaveListen"
  | "openMain"
  | "openNow"
  | "openQueue"
  | "openAlbum"
  | "openArtist"
  | "openArtistSongs"
  | "loadMoreArtistSongs"
  | "openRadio"
  | "playTrack"
  | "playQueueIndex"
  | "playAll"
  | "playNext"
  | "enqueueTrack"
  | "enqueuePlaylist"
  | "removeFromQueue"
  | "clearQueue"
  | "playPause"
  | "next"
  | "previous"
  | "seek"
  | "volume"
  | "mode"
  | "quality"
  | "setShortcut"
  | "choosePlaylistCover"
  | "resetShortcuts"
  | "qrStop"
  | "chooseFontFile"
  | "resetLyricsSettings"
  | "qualityPicker"
  | "sleepTimer"
  | "playbackRate"
  | "playlistSubscribe"
  | "downloadQuality"
  | "search"
  | "searchKind"
  | "likeTrack"
  | "openFavorite"
  | "favoriteTo"
  | "favoriteClosed"
  | "favoriteRemove"
  | "removeFromPlaylist"
  | "back"
  | "downloadTrack"
  | "downloadCover"
  | "downloadCurrent"
  | "cancelDownload"
  | "clearDownloads"
  | "openDownloadDir"
  | "login"
  | "qrStart"
  | "phoneLogin"
  | "emailLogin"
  | "sendCaptcha"
  | "logout"
  | "refreshAccount"
  | "refreshPage"
  | "tab"
  | "loadComments"
  | "loadSubscribers"
  | "playLocal"
  | "copy"
  | "openLink"
  | "setConfig"
  | "setPanel"
  | "chooseDir"
  | "openConfigFile"
  | "openVscodeSettings"
  | "openDocs"
  | "showLog"
  | "refreshComponents"
  | "installComponent"
  | "enableComponent"
  | "disableComponent"
  | "removeComponent"
  | "verifyComponent"
  | "locateComponent"
  | "restoreBundled"
  | "openComponentDir"
  | "probeAudio"
  | "selectDevice"
  | "extras";

export type WebviewMessage =
  | { type: "ready" }
  | { type: "cmd"; cmd: WebviewCommand; payload?: any }
  | { type: "time"; position: number; duration: number; buffered?: number }
  | { type: "ended" }
  | { type: "loadError"; message: string }
  | { type: "nativeBegin"; songId: number; sampleRate: number; channels: number; length: number; bits: number; integer?: boolean }
  | { type: "pcm"; seq: number; data: string; frames: number }
  | { type: "pcmInt"; seq: number; data: string; frames: number; bits: number }
  | { type: "pcmDone"; songId: number; totalFrames: number }
  | { type: "decodeError"; message: string }
  | { type: "nativeFallbackLocal"; reason: string }
  | { type: "spectrumLocal"; bands: number[] }
  | { type: "spectrumLocalActive"; active: boolean }
  | { type: "spectrumLocalError"; message: string };

export type { MusicConfig, PlayMode, Quality, QualityOption, SearchResult, Toplist, DjRadio };
