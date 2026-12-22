import { basename } from "node:path";
import { file } from "@toonflow/file/bun";
import type { Request } from "express";
import conf from "@/utils/conf";
import type { DesktopRuntime, desktopPolicy, desktopPolicyResponse, desktopUpdateAttempt, updateSnapshot } from "@/types/desktop";
import { msg, translateError, translateMessage } from "@/lib/i18n";
import { messageError } from "@toonflow/i18n/errors";
import { desktopPlatform, getNexApiHeaders, nexApiBrowserUrl, nexApiServerOrigin } from "@/lib/nexApi";
import { getActiveMediaTaskCount } from "@/utils/media/tasks";

const updateBaseUrls = {
  official: `${nexApiServerOrigin}/api/xiuying/desktop`,
  github: "https://github.com/HBAI-Ltd/Toonflow-app/releases/latest/download",
};
const updateRuntimeId = crypto.randomUUID();
let cancelledUpdateAttempt: string | undefined;

function getInstallFailure(local: Awaited<ReturnType<DesktopRuntime["updater"]["getLocalInfo"]>>, applyError?: string): updateSnapshot["installFailure"] {
  if (local.channel === "dev") return;
  const attempt = conf.get("desktopUpdateAttempt");
  if (!attempt) return;
  if (typeof attempt !== "object" || ![attempt.attemptId, attempt.runtimeId, attempt.channel, attempt.targetVersion, attempt.targetHash]
    .every(value => typeof value === "string" && value.length > 0 && value.length <= 512)
    || (attempt.failure !== undefined && typeof attempt.failure !== "string")) {
    try { conf.delete("desktopUpdateAttempt"); }
    catch (error) { console.error("清理无效更新核验记录失败：", error); }
    return;
  }
  if (attempt.attemptId === cancelledUpdateAttempt) {
    // 取消时可能遇到短暂写锁；后续只读回查继续清理，不能误报为安装失败。
    try { conf.delete("desktopUpdateAttempt"); }
    catch (error) { console.error("清理已取消更新核验记录失败：", error); }
    return;
  }
  // ACT: 页面刷新不算重启；由进程内标识区分交接中与下一次实际启动。
  if (attempt.runtimeId === updateRuntimeId && !attempt.failure && !applyError) return;
  try {
    Bun.semver.order(attempt.targetVersion, attempt.targetVersion);
  } catch {
    try { conf.delete("desktopUpdateAttempt"); }
    catch (error) { console.error("清理无效更新核验记录失败：", error); }
    return;
  }
  let installedNewerVersion = false;
  try { installedNewerVersion = Bun.semver.order(local.version, attempt.targetVersion) > 0; }
  catch { /* 本地版本异常也属于核验失败，保留合法的更新目标。 */ }
  if (local.channel === attempt.channel && (local.version === attempt.targetVersion && local.hash === attempt.targetHash
    || installedNewerVersion)) {
    try { conf.delete("desktopUpdateAttempt"); }
    catch (error) { console.error("清理已完成更新核验记录失败：", error); }
    return;
  }
  const message = attempt.failure || applyError || "更新重启后的版本或构建号与目标不一致，请下载完整安装包重新安装。";
  if (!attempt.failure) {
    // ACT: 磁盘满或权限异常时，已有目标仍足以显示完整安装指引，补记失败不能阻断状态查询。
    try { conf.set("desktopUpdateAttempt", { ...attempt, failure: message }); }
    catch (error) { console.error("保存更新核验失败信息失败：", error); }
  }
  return {
    attemptId: attempt.attemptId,
    targetVersion: attempt.targetVersion,
    targetHash: attempt.targetHash,
    currentVersion: local.version,
    currentHash: local.hash,
    message: translateMessage(message),
    downloadUrl: "https://img.ehytech.com/xiuying",
  };
}

interface DesktopState {
  selectedProviderFile?: { token: string; path: string };
  checkingUpdate: boolean;
  downloadingUpdate: boolean;
  applyingUpdate: boolean;
  updateHandoffComplete?: boolean;
  updateError: string | Error;
  updateProgress?: updateSnapshot["updateProgress"];
  checkedBaseUrl?: string;
  lastBaseUrl?: string;
}

export function isValidUpdateUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 2048 || value.trim() !== value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password && !url.search && !url.hash;
}

function getUpdateBaseUrl(): string {
  const settings = conf.get("settings", {});
  if (settings.desktopUpdateSource === "github") return updateBaseUrls.github;
  if (settings.desktopUpdateSource === "custom" && isValidUpdateUrl(settings.desktopUpdateCustomUrl)) return settings.desktopUpdateCustomUrl;
  return updateBaseUrls.official;
}

async function withUpdateSource<T>(updater: DesktopRuntime["updater"], updateBaseUrl: string, run: () => Promise<T>) {
  // ACT: SDK 和 Windows 更新器均返回缓存对象；只在互斥的更新操作期间覆盖地址。
  const info = await updater.getLocalInfo();
  const baseUrl = info.baseUrl;
  info.baseUrl = updateBaseUrl;
  try {
    return await run();
  } finally {
    info.baseUrl = baseUrl;
  }
}

async function assertUpdateVersion(updater: DesktopRuntime["updater"], state: DesktopState) {
  const version = updater.updateInfo()?.version;
  if (!version) return;
  const local = await updater.getLocalInfo();
  if (Bun.semver.order(version, local.version) >= 0) return;
  state.checkedBaseUrl = undefined;
  throw messageError(msg`更新源版本 ${version} 早于当前版本 ${local.version}，已阻止降级`);
}

function getDesktopState(req: Request): DesktopState {
  return req.app.locals.desktopState ??= { checkingUpdate: false, downloadingUpdate: false, applyingUpdate: false, updateError: "" };
}

export function getDesktopRuntime(req: Request): DesktopRuntime {
  return req.app.locals.desktop;
}

export async function selectProviderFile(req: Request) {
  const path = await getDesktopRuntime(req).selectProviderFile();
  if (!path) return null;
  if (!/\.ts$/i.test(path)) throw Object.assign(new Error("请选择 .ts 供应商文件"), { status: 400 });
  const selected = { token: crypto.randomUUID(), path };
  getDesktopState(req).selectedProviderFile = selected;
  return { token: selected.token, name: basename(path) };
}

export async function readProviderFile(req: Request, token: string) {
  const selected = getDesktopState(req).selectedProviderFile;
  if (!selected || token !== selected.token) throw Object.assign(new Error("请重新选择并授权供应商文件"), { status: 403 });
  const providerFile = file(selected.path);
  if (!(await providerFile.exists())) throw Object.assign(new Error("供应商文件已被移动或删除，请重新选择"), { status: 404 });
  if (providerFile.size > 2 * 1024 * 1024) throw Object.assign(new Error("供应商文件不能超过 2 MB"), { status: 400 });
  return { name: basename(selected.path), source: await providerFile.text(), lastModified: providerFile.lastModified };
}

async function getWebsiteInstaller(platform: string, arch: string, version: string, signal: AbortSignal) {
  if (platform === "linux" || getUpdateBaseUrl() !== updateBaseUrls.official) return;
  try {
    const response = await fetch(`${nexApiServerOrigin}/api/xiuying/downloads`, { headers: getNexApiHeaders(), redirect: "error", signal, cache: "no-store" });
    if (!response.ok) return;
    const result = await response.json() as { success: boolean; data?: { platform: string; arch: string; available: boolean; version: string;
      recommended?: boolean; publishAt?: number; fileSize?: number; description?: string }[] };
    if (result.success !== true || !Array.isArray(result.data)) return;
    const item = result.data.find(entry => entry?.platform === platform && entry.arch === arch && entry.available === true);
    if (typeof item?.version !== "string" || !/^\d+\.\d+\.\d+$/.test(item.version) || Bun.semver.order(item.version, version) <= 0) return;
    const query = new URLSearchParams({ platform, arch });
    return {
      version: item.version, url: nexApiBrowserUrl(`${nexApiServerOrigin}/api/xiuying/download/latest?${query}`),
      recommended: item.recommended === true, publishAt: item.publishAt, fileSize: item.fileSize,
      description: typeof item.description === "string" ? item.description : undefined,
    };
  } catch {
    return;
  }
}

export async function getDesktopPolicy(req: Request, includeWebsite = true): Promise<desktopPolicyResponse> {
  const { identifier, version, channel } = await getDesktopRuntime(req).updater.getLocalInfo();
  const platform = desktopPlatform;
  const arch = process.arch;
  const target: desktopPolicyResponse = { version, platform, arch, channel, isTestBuild: identifier === "local.toonflow.desktop.test" };
  if (channel !== "stable") return target;
  const query = new URLSearchParams({ platform, arch, version });
  try {
    const signal = AbortSignal.timeout(4500);
    const response = await fetch(`${nexApiServerOrigin}/api/xiuying/version/check?${query}`, { headers: getNexApiHeaders(), redirect: "error", signal, cache: "no-store" });
    if (!response.ok) return target;
    const result = await response.json() as {
      success: boolean;
      data?: desktopPolicy & { installerFile?: string };
    };
    const data = result.data;
    if (result.success !== true || !data || typeof data.forceUpdate !== "boolean" || typeof data.hasUpdate !== "boolean") return target;
    if (target.isTestBuild) {
      const { announcements, changelog } = data;
      return { ...target, policy: { hasUpdate: false, forceUpdate: false, announcements, changelog } };
    }
    const installer = data.installerFile;
    const downloadUrl = installer && /^[a-zA-Z0-9][a-zA-Z0-9._-]+\.(exe|pkg|deb)$/.test(installer) ? nexApiBrowserUrl(`${updateBaseUrls.official}/${installer}`) : "";
    const websiteInstaller = includeWebsite && !data.forceUpdate ? await getWebsiteInstaller(platform, arch, version, signal) : undefined;
    return { ...target, policy: { ...data, downloadUrl }, websiteInstaller };
  } catch {
    return target;
  }
}

export async function getDesktopUpdate(req: Request): Promise<updateSnapshot> {
  const { updater } = getDesktopRuntime(req);
  const state = getDesktopState(req);
  const local = await updater.getLocalInfo();
  const { version, channel, hash } = local;
  const update = updater.updateInfo();
  const updateBaseUrl = getUpdateBaseUrl();
  const isTestBuild = local.identifier === "local.toonflow.desktop.test";
  const validUpdate = !isTestBuild && state.checkedBaseUrl === updateBaseUrl;
  const applyError = state.applyingUpdate && state.updateHandoffComplete ? update?.error : undefined;
  const installFailure = isTestBuild ? undefined : getInstallFailure(local, applyError);
  if (applyError) state.applyingUpdate = false;
  // ACT: 安装失败跨重启保留，不被切换更新源或普通联网错误覆盖。
  const error = installFailure?.message || (state.lastBaseUrl === updateBaseUrl ? state.updateError || (validUpdate ? update?.error || "" : "") : "") || update?.installError || "";
  return {
    version, channel, hash, isTestBuild, activeMediaTasks: getActiveMediaTaskCount(),
    latestVersion: validUpdate ? update?.version || "" : "",
    latestHash: validUpdate ? update?.hash || "" : "",
    error: translateError(error),
    installFailure,
    updateAvailable: !installFailure && validUpdate && (update?.updateAvailable ?? false),
    updateReady: !installFailure && validUpdate && (update?.updateReady ?? false),
    updating: state.downloadingUpdate || state.applyingUpdate,
    canUpdate: !isTestBuild && typeof updater.downloadUpdate === "function" && typeof updater.applyUpdate === "function",
    usesSystemInstaller: updater.usesSystemInstaller,
    updateProgress: state.downloadingUpdate && validUpdate ? update?.updateProgress ?? state.updateProgress : undefined,
  };
}

export async function checkDesktopUpdate(req: Request): Promise<void> {
  const { updater } = getDesktopRuntime(req);
  const state = getDesktopState(req);
  if (state.checkingUpdate || state.downloadingUpdate || state.applyingUpdate)
    throw Object.assign(new Error("更新操作正在执行，请稍后再试。"), { status: 409 });
  state.checkingUpdate = true;
  state.updateError = "";
  const updateBaseUrl = getUpdateBaseUrl();
  state.checkedBaseUrl = undefined;
  state.lastBaseUrl = updateBaseUrl;
  try {
    if ((await updater.getLocalInfo()).identifier === "local.toonflow.desktop.test") return;
    state.updateError = (await withUpdateSource(updater, updateBaseUrl, () => updater.checkForUpdate())).error || "";
    if (!state.updateError) {
      await assertUpdateVersion(updater, state);
      state.checkedBaseUrl = updateBaseUrl;
    }
  } catch (error) {
    state.updateError = error instanceof Error ? error : String(error);
  } finally {
    state.checkingUpdate = false;
  }
}

export async function downloadDesktopUpdate(req: Request): Promise<void> {
  const { updater } = getDesktopRuntime(req);
  const state = getDesktopState(req);
  if (!updater.downloadUpdate || !updater.applyUpdate)
    throw Object.assign(new Error("当前客户端不支持应用内更新，请下载安装包。"), { status: 400 });
  if (state.checkingUpdate || state.downloadingUpdate || state.applyingUpdate)
    throw Object.assign(new Error("更新操作正在执行，请稍后再试。"), { status: 409 });
  const updateBaseUrl = getUpdateBaseUrl();
  if (state.checkedBaseUrl !== updateBaseUrl)
    throw Object.assign(new Error("更新源已切换，请重新检查更新。"), { status: 400 });
  if (!updater.updateInfo()?.updateAvailable)
    throw Object.assign(new Error("请先检查并确认有可用更新。"), { status: 400 });
  state.downloadingUpdate = true;
  state.updateError = "";
  state.updateProgress = { phase: "downloading", received: 0 };
  try {
    updater.onStatusChange?.(entry => {
      if (entry.status === "download-progress") {
        const received = entry.details?.bytesDownloaded;
        const total = entry.details?.totalBytes;
        state.updateProgress = {
          phase: "downloading",
          received: typeof received === "number" && Number.isSafeInteger(received) && received >= 0 ? received : 0,
          total: typeof total === "number" && Number.isSafeInteger(total) && total > 0 ? total : undefined,
        };
      } else if (["download-starting", "fetching-patch", "downloading-patch", "downloading-full-bundle"].includes(entry.status)) {
        state.updateProgress = { phase: "downloading", received: 0 };
      } else if (["applying-patch", "extracting-version", "patch-chain-complete", "decompressing", "download-complete"].includes(entry.status)) {
        state.updateProgress = { ...state.updateProgress, phase: "preparing", received: state.updateProgress?.received ?? 0 };
      }
    });
    await withUpdateSource(updater, updateBaseUrl, () => updater.downloadUpdate!());
    const update = updater.updateInfo();
    if (update?.error || !update?.updateReady) throw new Error(update?.error || "更新包尚未准备完成，请重试。");
    await assertUpdateVersion(updater, state);
  } catch (error) {
    state.updateError = error instanceof Error ? error : String(error);
    throw error;
  } finally {
    state.downloadingUpdate = false;
    state.updateProgress = undefined;
    updater.onStatusChange?.(null);
  }
}

export async function applyDesktopUpdate(req: Request): Promise<void> {
  const { updater } = getDesktopRuntime(req);
  const state = getDesktopState(req);
  if (!updater.downloadUpdate || !updater.applyUpdate)
    throw Object.assign(new Error("当前客户端不支持应用内更新，请下载安装包。"), { status: 400 });
  if (state.checkingUpdate || state.downloadingUpdate || state.applyingUpdate)
    throw Object.assign(new Error("更新操作正在执行，请稍后再试。"), { status: 409 });
  const updateBaseUrl = getUpdateBaseUrl();
  if (state.checkedBaseUrl !== updateBaseUrl)
    throw Object.assign(new Error("更新源已切换，请重新检查更新。"), { status: 400 });
  if (!updater.updateInfo()?.updateReady)
    throw Object.assign(new Error("请先下载更新。"), { status: 400 });
  state.applyingUpdate = true;
  state.updateHandoffComplete = false;
  state.updateError = "";
  let attempt: desktopUpdateAttempt | undefined;
  try {
    await assertUpdateVersion(updater, state);
    const target = updater.updateInfo();
    if (!target?.version || !target.hash) throw new Error("更新包缺少目标版本或构建号，请重新下载。");
    const { version, hash } = target;
    const official = updateBaseUrl === updateBaseUrls.official;
    const latest = await getDesktopPolicy(req, false);
    if (latest.isTestBuild) throw new Error("测试版不提供应用内更新。");
    if (latest.channel === "stable" && !official && !latest.policy) throw new Error("暂时无法确认官方更新策略，请联网后重试。");
    if (latest.policy?.forceUpdate && (!official || latest.policy.delivery === "installer"
      || latest.policy.latestVersion !== version || latest.policy.hash !== hash)) {
      state.checkedBaseUrl = undefined;
      throw new Error("更新策略已变更，请使用当前指定的官方更新包。");
    }
    state.checkedBaseUrl = undefined;
    if (official) {
      const result = await withUpdateSource(updater, updateBaseUrl, () => updater.checkForUpdate());
      if (result.error) throw new Error(result.error);
    }
    const current = updater.updateInfo();
    if (getUpdateBaseUrl() !== updateBaseUrl || !current?.updateReady || current.version !== version || current.hash !== hash)
      throw new Error("更新已撤回或目标已变更，请重新检查更新。");
    state.checkedBaseUrl = updateBaseUrl;
    if (updater.usesSystemInstaller) {
      // 用户可在系统安装器中取消或稍后安装，打开窗口就释放互斥，允许再次打开。
      await withUpdateSource(updater, updateBaseUrl, () => updater.applyUpdate!());
      state.applyingUpdate = false;
      return;
    }
    const local = await updater.getLocalInfo();
    attempt = { attemptId: crypto.randomUUID(), runtimeId: updateRuntimeId, channel: local.channel, targetVersion: target.version, targetHash: target.hash };
    // ACT: SDK 可能直接退出进程，必须在交接前写入 app 外的数据目录。
    conf.set("desktopUpdateAttempt", attempt);
    await withUpdateSource(updater, updateBaseUrl, () => updater.applyUpdate!());
    const error = updater.updateInfo()?.error;
    if (error) throw new Error(error);
    state.updateHandoffComplete = true;
    // ACT: 成功后宿主即将退出，保持互斥直到进程结束。
  } catch (error) {
    state.updateError = error instanceof Error ? error : String(error);
    // 交接未完成或用户取消时没有发生重启，不留下虚假的重启失败记录。
    if (attempt) {
      cancelledUpdateAttempt = attempt.attemptId;
      // ACT: 短暂写锁仅重试一次，后续查询可补清理；退出前仍不可写时无法跨进程确认取消。
      for (let retry = 0; retry < 2; retry++) {
        try {
          if (conf.get("desktopUpdateAttempt")?.attemptId === attempt.attemptId) conf.delete("desktopUpdateAttempt");
          break;
        } catch (cleanupError) {
          if (retry === 0) await Bun.sleep(100);
          else console.error("清理已取消更新核验记录失败：", cleanupError);
        }
      }
    }
    state.applyingUpdate = false;
    throw error;
  }
}
