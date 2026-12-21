import axios from "axios";
import { computed, ref, shallowRef } from "vue";
import type { desktopNotice, desktopPolicy, desktopPolicyResponse, websiteInstaller } from "@toonflow/server/desktop";
import { settings, saveSettings } from "@/stores/settings";

export type { desktopNotice };
export const desktopInstaller = shallowRef<websiteInstaller>();
export const desktopPolicyInfo = shallowRef<desktopPolicy>();
export const desktopVersion = ref("");
export const policyLoading = ref(false);
export const policyError = ref("");
export const policySection = ref<"changelog" | "inbox">();
export const forcedUpdate = computed(() => !!desktopPolicyInfo.value?.forceUpdate);
const sessionSeen = ref(new Set<string>());
let pending: Promise<void> | undefined;
let cacheUntil = 0;

const versionPattern = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
function validPolicy(policy: desktopPolicy | undefined, version: string): policy is desktopPolicy {
  if (!policy || typeof policy.hasUpdate !== "boolean" || typeof policy.forceUpdate !== "boolean") return false;
  if (!Array.isArray(policy.announcements) || !policy.announcements.every(item => item && typeof item.id === "string"
    && typeof item.title === "string" && typeof item.body === "string" && Number.isFinite(item.end) && Number.isFinite(item.start))) return false;
  if (!Array.isArray(policy.changelog) || !policy.changelog.every(item => item && typeof item.notes === "string"
    && typeof item.title === "string" && versionPattern.test(item.version))) return false;
  if (!policy.hasUpdate) return !policy.forceUpdate;
  const { latestVersion, minSupportedVersion, hash } = policy;
  if (!latestVersion || !versionPattern.test(latestVersion) || !hash || !/^[a-zA-Z0-9]{1,64}$/.test(hash)) return false;
  if (policy.delivery !== undefined && (policy.delivery !== "installer" || !/^[a-f0-9]{64}$/.test(hash))) return false;
  if (typeof policy.description !== "string" || typeof policy.title !== "string" || typeof policy.forceUpdateMessage !== "string") return false;
  const order = new Intl.Collator("en", { numeric: true });
  if (order.compare(version, latestVersion) >= 0) return false;
  if (!minSupportedVersion) return !policy.forceUpdate;
  return versionPattern.test(minSupportedVersion) && order.compare(minSupportedVersion, latestVersion) <= 0
    && policy.forceUpdate === (order.compare(version, minSupportedVersion) < 0);
}

export function policyWasSeen(key: string) {
  const seen = settings.value.desktopMessagesSeen;
  return sessionSeen.value.has(key) || (Array.isArray(seen) && seen.includes(key));
}
export function rememberPolicy(key: string, persist = true) {
  sessionSeen.value.add(key);
  if (!persist) return;
  void saveSettings(current => {
    const seen = Array.isArray(current.desktopMessagesSeen) ? current.desktopMessagesSeen : [];
    return { desktopMessagesSeen: [...seen.slice(-199), key] };
  }).catch(() => { policyError.value = "保存阅读记录失败，下次启动可能再次提示。"; });
}
export function refreshDesktopPolicy() {
  if (pending) return pending;
  policyLoading.value = true;
  pending = (async () => {
    const { data } = await axios.get<{ data: desktopPolicyResponse }>("/api/desktop/update?policy=1", { timeout: 6500 });
    const { channel, version, platform, arch, policy, websiteInstaller, isTestBuild } = data.data;
    if (channel !== "stable") return;
    if (!versionPattern.test(version)) throw new Error("Invalid desktop version");
    desktopVersion.value = version;
    const target = [platform, arch, version].join("/") + (isTestBuild ? "/test" : "");
    window.sottoDesktopTarget = isTestBuild ? undefined : target;
    if (!validPolicy(policy, version) || (policy.delivery === "installer" && !policy.downloadUrl)) {
      const cached = settings.value.desktopPolicyCache as { target: string; expires: number; data: desktopPolicy } | undefined;
      if (!desktopPolicyInfo.value && cached?.target === target && Number.isFinite(cached.expires) && cached.expires > Date.now()
        && cached.expires <= Date.now() + 21600000 && validPolicy(cached.data, version)) {
        cacheUntil = cached.expires;
        desktopPolicyInfo.value = { ...cached.data, downloadUrl: undefined };
      }
      throw new Error("offline");
    }
    policyError.value = "";
    const policyInstaller = policy.delivery === "installer" && policy.latestVersion && policy.downloadUrl
      ? { version: policy.latestVersion, url: policy.downloadUrl } : undefined;
    const websiteDownload = websiteInstaller && versionPattern.test(websiteInstaller.version) && /^https?:\/\//.test(websiteInstaller.url)
      && websiteInstaller.version.localeCompare(version, "en", { numeric: true }) > 0
      && (!policy.latestVersion || websiteInstaller.version.localeCompare(policy.latestVersion, "en", { numeric: true }) >= 0)
      ? websiteInstaller : undefined;
    desktopInstaller.value = policyInstaller ?? websiteDownload;
    desktopPolicyInfo.value = policy;
    cacheUntil = Date.now() + 21600000;
    const cached = settings.value.desktopPolicyCache as { target?: string; expires?: number; data?: desktopPolicy } | undefined;
    if (cached?.target !== target || (cached.expires ?? 0) < Date.now() + 18000000 || JSON.stringify(cached.data) !== JSON.stringify(policy)) {
      void saveSettings(() => ({ desktopPolicyCache: { target, expires: cacheUntil, data: policy } })).catch(() => {});
    }
  })().catch(() => {
    desktopInstaller.value = undefined;
    if (Date.now() >= cacheUntil) desktopPolicyInfo.value = undefined;
    else if (desktopPolicyInfo.value?.downloadUrl) desktopPolicyInfo.value = { ...desktopPolicyInfo.value, downloadUrl: undefined };
    policyError.value = "暂时无法连接版本服务，请检查网络后重试。";
  }).finally(() => { pending = undefined; policyLoading.value = false; });
  return pending;
}

declare global { interface Window { sottoDesktopTarget?: string } }
export function observeDesktopPolicy() {
  let last = Date.now();
  function checkIfDue() {
    if (Date.now() - last < (forcedUpdate.value || policyError.value ? 60000 : 300000)) return;
    last = Date.now();
    void refreshDesktopPolicy();
  }
  const timer = window.setInterval(checkIfDue, 15000);
  window.addEventListener("focus", checkIfDue);
  window.addEventListener("online", refreshDesktopPolicy);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", checkIfDue);
    window.removeEventListener("online", refreshDesktopPolicy);
  };
}
