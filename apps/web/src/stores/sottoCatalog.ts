import { ref, watch } from "vue";
import { forcedUpdate } from "@/stores/desktopPolicy";
import { buildSottoProvider, getSottoModels, getSottoSession, isSottoStorageChange, restoreSottoSession, sottoSessionEvent, xiuyingProviderId, type SottoModel } from "@/lib/sottoBilling";
import { saveSettings } from "@/stores/settings";
import { imageParameterRules, mediaDurations } from "@/lib/creativeMedia";

export const creativeModels = ref<SottoModel[]>([]);
export const catalogLoading = ref(false);
export const catalogReady = ref(false);
export const creativeLoginRequired = ref(false);
export const sessionError = ref("");
export const checkingSession = ref(false);
let verification: AbortController | undefined;
export const catalogError = ref("");
let controller: AbortController | undefined;
let lastToken: string | undefined;
let expiryTimer: number | undefined;

function managed(item: { id?: string }) {
  return item?.id === xiuyingProviderId || item?.id?.toLowerCase() === "sottosubscription";
}

export async function refreshCreativeCatalog() {
  if (forcedUpdate.value) return;
  const session = getSottoSession();
  controller?.abort();
  const active = new AbortController();
  controller = active;
  const token = session?.appAccessToken;
  const changed = token !== lastToken;
  lastToken = token;
  if (changed || !session) creativeModels.value = [];
  catalogLoading.value = !!session;
  catalogReady.value = false;
  catalogError.value = "";
  try {
    await saveSettings(settings => {
      if (active.signal.aborted) return;
      const all = Array.isArray(settings.customProviders) ? settings.customProviders : [];
      const previous = all.find(managed);
      if (session && previous?.apiKey === session.apiKey && previous.expiresAt > Date.now() && !changed) return;
      if (!previous && !settings.xiuyingMediaModels) return;
      return { customProviders: all.filter(item => !managed(item)), xiuyingMediaModels: null };
    });
    if (!session || active.signal.aborted) return;
    const available = await getSottoModels(session, active.signal);
    const provider = buildSottoProvider(session, available);
    const media = available.filter(item => item.type !== "text").map(item => {
      const video = item.video;
      return { id: item.id, label: item.label, type: item.type, ...(video ? {
        mode: ["text"], audio: video.audio_enabled ? "optional" : false,
        durationResolutionMap: [{ duration: mediaDurations(video), resolution: video.resolutions, ratio: item.ratios }],
      } : { protocol: item.protocol, imageSizes: item.sizes, imageRatios: item.ratios, rules: imageParameterRules(item) }) };
    });
    await saveSettings(settings => {
      if (active.signal.aborted || getSottoSession()?.appAccessToken !== token) return;
      const all = Array.isArray(settings.customProviders) ? settings.customProviders : [];
      if (JSON.stringify(all.find(managed)) === JSON.stringify(provider) && JSON.stringify(settings.xiuyingMediaModels) === JSON.stringify(media)) return;
      return { customProviders: [...all.filter(item => !managed(item)), provider], xiuyingMediaModels: media };
    });
    if (!active.signal.aborted) {
      creativeModels.value = available;
      catalogReady.value = true;
    }
  } catch (error) {
    if (!active.signal.aborted) catalogError.value = error instanceof Error ? error.message : "模型目录加载失败";
  } finally { if (!active.signal.aborted) catalogLoading.value = false; }
}

export async function verifyCreativeSession() {
  if (verification || forcedUpdate.value) return;
  const active = new AbortController();
  verification = active;
  checkingSession.value = true;
  try {
    await restoreSottoSession(active.signal);
  } catch (error) {
    if (active.signal.aborted) return;
    sessionError.value = error instanceof Error && error.name === "TimeoutError" ? "登录验证超时，请重试"
      : error instanceof TypeError ? "暂时无法验证登录状态，请检查网络后重试" : error instanceof Error ? error.message : "登录验证失败，请重试";
    creativeLoginRequired.value = true;
  } finally {
    if (verification === active) {
      checkingSession.value = false;
      verification = undefined;
    }
  }
}

export async function registerCreativeCatalog() {
  const stopPolicy = watch(forcedUpdate, blocked => {
    if (blocked) {
      verification?.abort();
      controller?.abort();
      catalogLoading.value = false;
      return;
    }
    void verifyCreativeSession();
  });
  const onSession = () => {
    verification?.abort();
    sessionError.value = "";
    const session = getSottoSession();
    creativeLoginRequired.value = !session;
    window.clearTimeout(expiryTimer);
    const remaining = session ? session.expiresAt - Date.now() : 0;
    if (remaining > 0) expiryTimer = window.setTimeout(verifyCreativeSession, Math.min(2147483647, remaining));
    if (!session || session.appAccessToken !== lastToken || (!catalogReady.value && !catalogLoading.value)) void refreshCreativeCatalog();
  };
  const onStorage = (event: StorageEvent) => {
    if (!isSottoStorageChange(event)) return;
    verification?.abort();
    verification = undefined;
    void verifyCreativeSession();
  };
  let away = false;
  const onLeave = () => { away = true; };
  const onReturn = () => {
    if (document.hidden) return onLeave();
    if (!away) return;
    away = false;
    if (getSottoSession()) void verifyCreativeSession();
  };
  window.addEventListener(sottoSessionEvent, onSession);
  window.addEventListener("storage", onStorage);
  window.addEventListener("blur", onLeave);
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);
  await verifyCreativeSession();
  return () => {
    stopPolicy();
    verification?.abort();
    controller?.abort(); window.clearTimeout(expiryTimer);
    window.removeEventListener(sottoSessionEvent, onSession); window.removeEventListener("storage", onStorage);
    window.removeEventListener("blur", onLeave);
    window.removeEventListener("focus", onReturn);
    document.removeEventListener("visibilitychange", onReturn);
  };
}

const points = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 });
export function modelPriceLabel(item: SottoModel, params?: { size: string; duration: number; count: number }) {
  const fixedPoints = typeof item.price === "number" && Number.isFinite(item.price) && item.price >= 0 ? item.price * 100 : undefined;
  if (fixedPoints === undefined && typeof item.ratio === "number" && Number.isFinite(item.ratio) && item.ratio >= 0) return `倍率 ${item.ratio}×`;
  if (fixedPoints === undefined && item.video) {
    const { per_second, discount } = item.video.pricing;
    const rate = params && per_second[params.size];
    if (params && rate !== undefined && Number.isFinite(rate) && rate >= 0) return `预计 ${points.format(rate * discount * params.duration)} 创作点 / ${params.duration} 秒`;
    const rates = Object.values(per_second).filter(value => Number.isFinite(value) && value > 0);
    if (rates.length) return `${points.format(Math.min(...rates) * discount)} 创作点/秒起${discount < 1 ? ` · ${points.format(discount * 10)}折` : ""}`;
  }
  const unitPoints = fixedPoints ?? item.points_per_call;
  if (unitPoints !== undefined) {
    if (item.type === "image" && params) return `预计 ${points.format(unitPoints * params.count)} 创作点 / ${params.count} 张`;
    return `${points.format(unitPoints)} 创作点/${item.type === "image" ? "张" : "次"}`;
  }
  if (item.input_points_per_million !== undefined && item.output_points_per_million !== undefined) return `输入 ${points.format(item.input_points_per_million)} / 输出 ${points.format(item.output_points_per_million)} 创作点/百万 Token`;
  return "按实际用量结算";
}
