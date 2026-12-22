export type PluginInstallType = "node" | "tool" | "skill" | "provider" | "agent" | "ext";
export type PluginInstallRequest = { type: PluginInstallType; url: string; fileName: string };

export type desktopNotice = {
  id: string; title: string; body: string; start: number; end: number; level: "normal" | "important" | "urgent";
  mode: "banner" | "dialog" | "inbox"; frequency: "once" | "startup" | "daily"; audience: "all" | "signedIn"; closable: boolean;
};
export type desktopPolicy = {
  hasUpdate: boolean; forceUpdate: boolean; latestVersion?: string; minSupportedVersion?: string; hash?: string; downloadUrl?: string;
  title?: string; description?: string; forceUpdateMessage?: string; delivery?: "installer";
  recommended?: boolean; publishAt?: number; installerSize?: number;
  announcements: desktopNotice[]; changelog: { version: string; title: string; notes: string }[];
};
export type websiteInstaller = { version: string; url: string; recommended?: boolean; publishAt?: number; fileSize?: number; description?: string };
export type desktopPolicyResponse = {
  platform: string; arch: string; version: string; channel: string; isTestBuild: boolean;
  policy?: desktopPolicy; websiteInstaller?: websiteInstaller;
};

export type desktopUpdateAttempt = {
  attemptId: string;
  runtimeId: string;
  channel: string;
  targetVersion: string;
  targetHash: string;
  failure?: string;
};

export type updateSnapshot = {
  activeMediaTasks: number;
  version: string;
  channel: string;
  hash: string;
  latestVersion: string;
  latestHash: string;
  error: string;
  updateAvailable: boolean;
  updateReady: boolean;
  updating: boolean;
  canUpdate: boolean;
  isTestBuild: boolean;
  usesSystemInstaller?: boolean;
  updateProgress?: { phase: "downloading" | "preparing"; received: number; total?: number };
  installFailure?: {
    attemptId: string;
    targetVersion: string;
    targetHash: string;
    currentVersion: string;
    currentHash: string;
    message: string;
    downloadUrl: string;
  };
};

export interface DesktopRuntime {
  openUrl(url: string): void;
  showNotification(options: { title: string; body?: string; silent?: boolean }): void | Promise<void>;
  showItemInFolder(path: string): void;
  readClipboardText(): string | null;
  readClipboardImage(): Uint8Array | null;
  writeClipboardImage(image: Uint8Array): void;
  writeClipboardText(text: string): void;
  selectProviderFile(): Promise<string | null>;
  selectDirectory(): Promise<string | null>;
  selectSaveFile(fileName: string): Promise<string | null>;
  saveFile(token: string, content: Uint8Array): Promise<boolean>;
  ready(failed?: boolean): Promise<void>;
  openDevTools(): void;
  updater: {
    usesSystemInstaller?: boolean;
    getLocalInfo(): Promise<{ identifier: string; version: string; channel: string; hash: string; baseUrl: string }>;
    updateInfo(): { version?: string; hash?: string; error?: string; installError?: string; updateAvailable?: boolean; updateReady?: boolean; updateProgress?: updateSnapshot["updateProgress"] } | undefined;
    checkForUpdate(): Promise<{ error?: string }>;
    onStatusChange?(callback: ((entry: { status: string; details?: { bytesDownloaded?: number; totalBytes?: number } }) => void) | null): void;
    downloadUpdate?(): Promise<void>;
    applyUpdate?(): Promise<void>;
  };
}
