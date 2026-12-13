import { ref, watch } from "vue";
import { forcedUpdate } from "@/stores/desktopPolicy";
import { buildSottoProvider, getSottoModels, getSottoSession, saveSottoSession, sottoSessionEvent, xiuyingProviderId, type SottoModel } from "@/lib/sottoBilling";
import { saveSettings } from "@/stores/settings";
import { imageParameterRules, mediaDurations } from "@/lib/creativeMedia";

export const creativeModels = ref<SottoModel[]>([]);
export const catalogLoading = ref(false);
export const catalogReady = ref(false);
export const creativeLoginRequired = ref(false);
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
  window.clearTimeout(expiryTimer);
  if (session) {
    const expiry = Math.min(session.expiresAt, session.apiKeyExpiresAt > 0 ? session.apiKeyExpiresAt : Infinity);
    expiryTimer = window.setTimeout(() => { if (!getSottoSession()) saveSottoSession(null); else void refreshCreativeCatalog(); }, Math.min(2147483647, Math.max(0, expiry - Date.now())));
  }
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

export function registerCreativeCatalog() {
  const stopPolicy = watch(forcedUpdate, blocked => {
    if (blocked) {
      controller?.abort();
      catalogLoading.value = false;
      return;
    }
    creativeLoginRequired.value = !getSottoSession();
    void refreshCreativeCatalog();
  });
  const onSession = () => {
    const session = getSottoSession();
    creativeLoginRequired.value = !session;
    if (session?.appAccessToken !== lastToken) void refreshCreativeCatalog();
  };
  window.addEventListener(sottoSessionEvent, onSession);
  window.addEventListener("storage", onSession);
  window.addEventListener("focus", onSession);
  creativeLoginRequired.value = !getSottoSession();
  void refreshCreativeCatalog();
  return () => {
    stopPolicy();
    controller?.abort(); window.clearTimeout(expiryTimer);
    window.removeEventListener(sottoSessionEvent, onSession); window.removeEventListener("storage", onSession);
    window.removeEventListener("focus", onSession);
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
