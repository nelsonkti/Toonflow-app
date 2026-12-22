import axios from "axios";
import { computed, ref, shallowRef, watch } from "vue";
import { ElMessageBox } from "element-plus";
import type { updateSnapshot } from "@toonflow/server/desktop";
import { settings } from "@/stores/settings";
import { desktopInstaller, desktopPolicyInfo, forcedUpdate, policyError, policyWasSeen, refreshDesktopPolicy } from "@/stores/desktopPolicy";
import { actualPlatform } from "@/lib/platform";

export const desktopAutoUpdate = computed(() => settings.value.desktopAutoUpdate !== false);
export const desktopUpdateCustomUrl = computed(() => typeof settings.value.desktopUpdateCustomUrl === "string" ? settings.value.desktopUpdateCustomUrl : "");
export const desktopUpdateSource = computed(() => settings.value.desktopUpdateSource === "custom" && desktopUpdateCustomUrl.value ? "custom"
  : settings.value.desktopUpdateSource === "github" ? "github" : "official");
export const desktopUpdateKey = computed(() => desktopUpdateSource.value === "custom" ? `custom:${desktopUpdateCustomUrl.value}` : desktopUpdateSource.value);
export const desktopUpdateSnapshot = shallowRef<updateSnapshot | null>(null);
export const desktopUpdateAction = ref<"read" | "check" | "download" | "apply" | null>(null);
export const desktopUpdateChecking = computed(() => desktopUpdateAction.value === "check");
export const desktopUpdateError = ref("");
export const manualUpdateVisible = ref(false);
export const officialInstaller = computed(() => {
  const snapshot = desktopUpdateSnapshot.value;
  const installer = desktopInstaller.value;
  if (!installer || desktopUpdateSource.value !== "official" || snapshot?.isTestBuild || snapshot?.installFailure || snapshot?.updateReady) return;
  if (snapshot?.updateAvailable && installer.version.localeCompare(snapshot.latestVersion, "en", { numeric: true }) <= 0) return;
  const policy = desktopPolicyInfo.value;
  if (policy?.delivery !== "installer" && policy?.latestVersion === installer.version && !/HTTP\s*404\b/i.test(snapshot?.error ?? "")) return;
  return installer;
});
export const optionalUpdate = computed(() => {
  const snapshot = desktopUpdateSnapshot.value;
  if (snapshot?.isTestBuild || snapshot?.channel === "dev") return "";
  if (officialInstaller.value && desktopPolicyInfo.value?.delivery !== "installer") return "installer";
  if (desktopUpdateSource.value === "official" && desktopPolicyInfo.value?.hasUpdate) return "update";
  if (snapshot && !snapshot.installFailure && (snapshot.updateReady || snapshot.updateAvailable)
    && snapshot.latestVersion.localeCompare(snapshot.version, "en", { numeric: true }) > 0) return "manifest";
  return "";
});
export const hasDesktopUpdate = computed(() => !!optionalUpdate.value || !!desktopUpdateSnapshot.value?.updateAvailable || !!desktopUpdateSnapshot.value?.updateReady);
export const recommendedUpdate = computed(() => optionalUpdate.value === "installer" ? officialInstaller.value?.recommended === true
  : optionalUpdate.value === "update" && desktopPolicyInfo.value?.recommended === true);
export const updateKey = computed(() => {
  const version = optionalUpdate.value === "installer" ? officialInstaller.value?.version
    : optionalUpdate.value === "manifest" ? desktopUpdateSnapshot.value?.latestVersion : desktopPolicyInfo.value?.latestVersion;
  if (recommendedUpdate.value) return `recommended:${version}`;
  return desktopUpdateSource.value === "official" ? `update:${version}` : `update:${desktopUpdateSource.value}:${version}`;
});
export const desktopUpdatePrompt = computed(() => {
  if (manualUpdateVisible.value || policyWasSeen(updateKey.value)) return "";
  if (optionalUpdate.value === "update" && policyError.value && !desktopUpdateSnapshot.value?.updateReady) return "";
  return optionalUpdate.value;
});

watch(desktopUpdateKey, () => {
  desktopInstaller.value = undefined;
  if (desktopUpdateSnapshot.value) desktopUpdateSnapshot.value = {
    ...desktopUpdateSnapshot.value, latestVersion: "", latestHash: "", error: "", updateAvailable: false, updateReady: false, updateProgress: undefined,
  };
  desktopUpdateError.value = "";
}, { flush: "sync" });

let pendingUpdate: Promise<updateSnapshot> | undefined;
let updateController: AbortController | undefined;

function getUpdateError(error: unknown) {
  return axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message || error.message : String(error);
}

function publishUpdate(snapshot: updateSnapshot, source: string) {
  desktopUpdateSnapshot.value = desktopUpdateKey.value === source ? snapshot : {
    ...snapshot, latestVersion: "", latestHash: "", error: snapshot.installFailure?.message || "", updateAvailable: false, updateReady: false, updateProgress: undefined,
  };
  desktopUpdateError.value = desktopUpdateSnapshot.value.error;
  return snapshot;
}

function waitForUpdateRead(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 1500);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

async function readUpdate(source: string, signal: AbortSignal, attempts = 3, timeout = 10000): Promise<updateSnapshot> {
  for (let attempt = 1; ; attempt++) {
    try {
      const { data } = await axios.get<{ data: updateSnapshot }>("/api/desktop/update", { signal, timeout });
      signal.throwIfAborted();
      return publishUpdate(data.data, source);
    } catch (error) {
      if (signal.aborted || attempt >= attempts) throw error;
      await waitForUpdateRead(signal);
    }
  }
}

async function observeDownloadProgress(source: string, signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      await waitForUpdateRead(signal);
      await readUpdate(source, signal, 1);
    } catch {
      // ACT: 下载请求负责最终结果；进度查询短暂失败只等下一次读取，不重发下载。
    }
  }
}

async function observeUpdate(snapshot: updateSnapshot, source: string, signal: AbortSignal) {
  // ACT: 仅重复读取状态，最多观察三分钟；短暂断连不代表宿主已成功退出，不重发更新请求。
  const deadline = performance.now() + 180000;
  while (snapshot.updating && !snapshot.installFailure) {
    if (performance.now() >= deadline) throw new Error("暂时无法确认更新结果，请稍后重新读取状态，或重新打开客户端。");
    await waitForUpdateRead(signal);
    if (performance.now() >= deadline) continue;
    try { snapshot = await readUpdate(source, signal, 1, Math.max(1, Math.min(10000, deadline - performance.now()))); }
    catch (error) { if (signal.aborted) throw error; }
  }
  return snapshot;
}

export function stopDesktopUpdateObservation() {
  updateController?.abort();
}

export async function confirmDesktopInstall() {
  const target = desktopUpdateSnapshot.value;
  const source = desktopUpdateKey.value;
  if (!target?.updateReady || pendingUpdate) return false;
  const current = await runDesktopUpdate("read").catch(() => null);
  if (!current?.updateReady || current.latestHash !== target.latestHash || current.latestVersion !== target.latestVersion) return false;
  const message = current.activeMediaTasks > 0
    ? `当前还有 ${current.activeMediaTasks} 个生成任务正在执行，安装可能中断任务。建议等待任务完成并保存项目后再更新。`
    : "安装可能关闭客户端并中断任务，请先保存项目并等待任务完成。";
  const confirmed = await ElMessageBox.confirm(message, "确认安装更新", {
    confirmButtonText: "已保存，继续安装", cancelButtonText: "稍后安装", type: "warning",
  }).then(() => true, () => false);
  const latest = desktopUpdateSnapshot.value;
  return confirmed && source === desktopUpdateKey.value && latest?.updateReady && !pendingUpdate
    && latest.latestVersion === target.latestVersion && latest.latestHash === target.latestHash;
}

export function registerDesktopAutoUpdate() {
  const session = new AbortController();
  let checking = false;
  let retry = false;
  async function check() {
    if (checking || pendingUpdate || session.signal.aborted) return;
    checking = true;
    try {
      const snapshot = await startDesktopUpdate(session.signal);
      retry = !!policyError.value || !!snapshot.error;
    } catch {
      retry = true;
    } finally {
      checking = false;
    }
  }
  void check();
  const stopSourceWatch = watch(desktopUpdateKey, check);
  const interval = window.setInterval(check, 6 * 60 * 60 * 1000);
  window.addEventListener("online", () => { if (retry) void check(); }, { signal: session.signal });
  return () => {
    session.abort();
    stopSourceWatch();
    window.clearInterval(interval);
  };
}

function matchesForcedUpdate(source: string, snapshot: updateSnapshot | null) {
  const policy = desktopPolicyInfo.value;
  return !policy?.forceUpdate || (source === "official" && policy.delivery !== "installer"
    && snapshot?.latestVersion === policy.latestVersion && snapshot?.latestHash === policy.hash);
}

export async function startDesktopUpdate(signal?: AbortSignal) {
  const source = desktopUpdateKey.value;
  let [snapshot] = await Promise.all([runDesktopUpdate("read"), refreshDesktopPolicy()]);
  signal?.throwIfAborted();
  if (forcedUpdate.value && (source !== "official" || desktopPolicyInfo.value?.delivery === "installer")) return snapshot;
  if (desktopUpdateKey.value !== source || snapshot.channel === "dev" || snapshot.isTestBuild
    || snapshot.updating || snapshot.updateReady || snapshot.installFailure) return snapshot;
  snapshot = await runDesktopUpdate("check");
  signal?.throwIfAborted();
  if (!matchesForcedUpdate(source, snapshot) || officialInstaller.value || (!forcedUpdate.value && policyWasSeen(updateKey.value))) return snapshot;
  if (!desktopAutoUpdate.value || desktopUpdateKey.value !== source || snapshot.channel === "dev" || snapshot.error
    || snapshot.updating || snapshot.installFailure || !snapshot.canUpdate || !snapshot.updateAvailable || snapshot.updateReady) return snapshot;
  // ACT: 关闭开关仅阻止尚未开始的自动步骤，已开始的下载继续完成；安装仍由用户确认。
  return runDesktopUpdate("download");
}

export function runDesktopUpdate(nextAction: NonNullable<typeof desktopUpdateAction.value>) {
  if (!actualPlatform.isLocalDesktop) {
    desktopUpdateError.value = actualPlatform.isDesktop ? "连接其他设备时无法更新本机客户端，请断开并独立运行后重试。" : "请在桌面客户端中检查更新。";
    return Promise.reject(new Error(desktopUpdateError.value));
  }
  if (pendingUpdate) return pendingUpdate;
  // 上轮观察超时后只能重新读取，不能因客户端没有收到结果而再次提交安装。
  if (desktopUpdateSnapshot.value?.updating) nextAction = "read";
  const source = desktopUpdateKey.value;
  const controller = new AbortController();
  updateController = controller;
  desktopUpdateAction.value = nextAction;
  desktopUpdateError.value = "";
  pendingUpdate = (async () => {
    if (nextAction === "read") {
      const snapshot = await readUpdate(source, controller.signal);
      return observeUpdate(snapshot, source, controller.signal);
    }
    if ((nextAction === "apply" || nextAction === "download") && !matchesForcedUpdate(source, desktopUpdateSnapshot.value)) {
      throw new Error("更新策略已变更，请使用当前指定的官方更新包。");
    }
    let snapshot: updateSnapshot;
    if ((nextAction === "download" || nextAction === "apply") && desktopUpdateSnapshot.value)
      desktopUpdateSnapshot.value = { ...desktopUpdateSnapshot.value, updating: true, updateProgress: undefined };
    const progressController = nextAction === "download" ? new AbortController() : undefined;
    const progressTask = progressController && observeDownloadProgress(source, AbortSignal.any([controller.signal, progressController.signal]));
    try {
      const { data } = await axios.post<{ data: updateSnapshot }>(`/api/desktop/update/${nextAction}`, null, {
        headers: { "x-toonflow-desktop": "1" }, signal: controller.signal,
        timeout: nextAction === "check" ? 45000 : nextAction === "apply" ? 180000 : 0,
      }).finally(async () => {
        progressController?.abort();
        await progressTask;
      });
      controller.signal.throwIfAborted();
      snapshot = publishUpdate(data.data, source);
    } catch (error) {
      if (controller.signal.aborted) throw error;
      // POST 断连也可能已经交接，只读回查；请求随 App 存活，不随关于页卸载而取消。
      try { snapshot = await readUpdate(source, controller.signal); }
      catch (readError) {
        if (!desktopUpdateSnapshot.value?.updating || controller.signal.aborted) throw readError;
        return observeUpdate(desktopUpdateSnapshot.value, source, controller.signal);
      }
      if (nextAction === "apply" && !snapshot.updating && !snapshot.installFailure) await refreshDesktopPolicy();
      if (!snapshot.updating && !snapshot.error && !snapshot.installFailure) throw error;
    }
    return observeUpdate(snapshot, source, controller.signal);
  })().catch(error => {
    // 切源后丢弃旧源的检查错误，已经交接或核验失败的安装结果仍需显示。
    if (!controller.signal.aborted && (nextAction !== "check" || desktopUpdateKey.value === source
      || desktopUpdateSnapshot.value?.updating || desktopUpdateSnapshot.value?.installFailure))
      desktopUpdateError.value = desktopUpdateSnapshot.value?.installFailure?.message || getUpdateError(error);
    throw error;
  }).finally(() => {
    pendingUpdate = undefined;
    updateController = undefined;
    desktopUpdateAction.value = null;
  });
  return pendingUpdate;
}
