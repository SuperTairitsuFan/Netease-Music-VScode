export interface PluginTrack {
  id: number;
  name: string;
  duration?: number;
  artists?: Array<{ id: number; name: string }>;
  album?: { id: number; name: string; picUrl?: string };
}

export interface PluginPlayer {
  track?: PluginTrack | null;
  position: number;
  duration: number;
  playing: boolean;
}

export interface PluginApi {
  getPlayer(): PluginPlayer | null;
  getSpectrum(): number[];
  getSpectrumConfig(): Record<string, unknown>;
  getSpectrumPluginEnabled(): boolean;
  getPluginSettings(id?: string): Record<string, string | number | boolean>;
  getListen(): Record<string, unknown> | null;
  send(cmd: string, payload?: unknown): void;
  version: string;
}

declare global {
  interface Window {
    __neteasePluginApi?: PluginApi;
  }
}

export {};
