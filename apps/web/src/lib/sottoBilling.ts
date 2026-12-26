import type { CustomProvider, CustomProviderModel } from "@/stores/settings";
import { nexApiHeaders } from "@toonflow/server/nexApiHeaders";
import { actualPlatform } from "@/lib/platform";

const configuredApiUrl = typeof import.meta.env.VITE_NEX_API_URL === "string" ? import.meta.env.VITE_NEX_API_URL : "";
const localHostnames = new Set(["localhost", "127.0.0.1", "::1"]);
const currentHostname = typeof window !== "undefined" ? window.location.hostname : "";
const isLocalHost = localHostnames.has(currentHostname);
const defaultApiUrl = isLocalHost ? (import.meta.env.DEV ? "/nex-api" : "http://127.0.0.1:3008") : "https://nexapi.ehytech.com";

function stripVersionPath(value: string) {
  return value.replace(/\/v1\/?$/i, "").replace(/\/+$/, "");
}

export const sottoApiUrl = stripVersionPath(configuredApiUrl || defaultApiUrl);
export const sottoAppId = (typeof import.meta.env.VITE_NEX_APP_ID === "string" && import.meta.env.VITE_NEX_APP_ID.trim()) || "sotto-images";
const configuredApiOrigin = /^https?:\/\//i.test(configuredApiUrl)
  ? stripVersionPath(configuredApiUrl)
  : isLocalHost ? "http://127.0.0.1:3008" : "https://nexapi.ehytech.com";
const defaultModelBaseUrl = `${configuredApiOrigin}/v1`;
export const xiuyingProviderId = "xiuyingApiKey";

function clientHeaders() {
  return nexApiHeaders(actualPlatform.isDesktop, import.meta.env.appVersion, window.sottoDesktopTarget);
}

export function fetchNexApi(path: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(clientHeaders())) headers.set(name, value);
  return fetch(`${sottoApiUrl}${path}`, { ...init, headers });
}

const sessionStorageKey = "xiuying:sotto-session:v1";
const legacySessionStorageKey = "toonflow:sotto-session:v1";
export const sottoSessionEvent = "xiuying:sotto-session-changed";
export const sottoQuotaPerCreativePoint = 5000;

export type SottoSession = {
  appAccessToken: string;
  apiKey: string;
  expiresAt: number;
  apiKeyExpiresAt: number;
  baseUrl: string;
  user: { id: number; username: string; displayName: string };
  account: SottoAccount;
  models: string[];
};

export type SottoAccount = { quota: number; usedQuota: number; requestCount: number; group: string };

export type SottoUsageSummary = {
  requestCount: number;
  quota: number;
  promptTokens: number;
  completionTokens: number;
};

export type SottoUsageItem = {
  id: number;
  createdAt: number;
  modelName: string;
  quota: number;
  promptTokens: number;
  completionTokens: number;
  useTime: number;
  requestId: string;
};

export type SottoProduct = "monthly" | "addon";
export type AccountSection = "overview" | "wallet" | "addon" | "orders" | "usage";

export type SottoPlan = {
  product: SottoProduct;
  id: number;
  title: string;
  subtitle: string;
  priceCents: number;
  originalPriceCents: number;
  currency: string;
  quotaTotal: number;
  validity: string;
  sellingPoints: string[];
  paymentProviders: string[];
  recommended: boolean;
  badgeText: string;
  newUserOnly: boolean;
};

export type SottoSubscription = {
  id: number;
  planId: number;
  quotaTotal: number;
  quotaUsed: number;
  startTime: number;
  endTime: number;
  nextResetTime: number;
  status: string;
};

export type SottoOrder = {
  canResume: boolean;
  product: SottoProduct;
  id: number;
  tradeNo: string;
  planTitle: string;
  money: number;
  currency: string;
  paymentMethod: string;
  status: string;
  quotaTotal: number;
  createTime: number;
  completeTime: number;
  subscriptionStartTime: number;
  subscriptionEndTime: number;
};

export type SottoPayment = {
  tradeNo: string;
  order?: SottoOrder;
  paymentUrl?: string;
  paymentParams?: Record<string, string>;
  paymentQrUrl?: string;
  paymentMode?: string;
  jsapiConfig?: Record<string, string>;
};

export type SottoModel = {
  id: string; label: string; type: "text" | "image" | "video";
  protocol?: string; ratios?: string[]; sizes?: string[];
  price?: number; ratio?: number; points_per_call?: number; input_points_per_million?: number; output_points_per_million?: number;
  video?: { min_duration: number; max_duration: number; resolutions: string[]; audio_enabled: boolean;
    pricing: { per_second: Record<string, number>; discount: number } };
};
export type SottoRequestError = Error & { status?: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown) {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map(item => item.trim());
  if (typeof value === "string") return value.split(/[\n,\r]+/).map(item => item.trim()).filter(Boolean);
  return [];
}

declare global {
  interface Window { sottoDesktopFetch?: (path: string, init: RequestInit) => Promise<Response> }
}

const sessionScope = JSON.stringify([defaultModelBaseUrl, sottoAppId]);
let currentSession: SottoSession | null = null;

export function getSottoSession() {
  return currentSession;
}

export function isSottoStorageChange(event: StorageEvent) {
  return !window.sottoDesktopFetch && event.storageArea === localStorage && [null, sessionStorageKey, legacySessionStorageKey].includes(event.key);
}

async function desktopStorage(value?: string | null): Promise<string | null> {
  if (!window.sottoDesktopFetch) return null;
  const response = await window.sottoDesktopFetch("storage", {
    method: "POST", signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope: sessionScope, value }),
  });
  if (!response.ok) throw new Error("无法访问系统凭证库，请重试");
  return (await response.json()).value;
}

function requestAuth(action: string, init: RequestInit) {
  const path = `${encodeURIComponent(sottoAppId)}/${action}`;
  return window.sottoDesktopFetch?.(path, init) ?? fetchNexApi(`/api/app-auth/${path}`, init);
}

async function readSession() {
  const raw = await desktopStorage() ?? localStorage.getItem(sessionStorageKey) ?? localStorage.getItem(legacySessionStorageKey);
  if (!raw) return null;
  const value = JSON.parse(raw) as Partial<SottoSession>;
  if (value?.baseUrl !== defaultModelBaseUrl || typeof value.appAccessToken !== "string" || !value.appAccessToken
    || typeof value.apiKey !== "string" || !value.apiKey) return null;
  return value as SottoSession;
}

function publishSession(session: SottoSession | null) {
  currentSession = session;
  window.dispatchEvent(new Event(sottoSessionEvent));
}

export async function saveSottoSession(session: SottoSession | null) {
  if (window.sottoDesktopFetch) {
    await desktopStorage(session ? JSON.stringify({ ...session, models: [] }) : null);
    localStorage.removeItem(sessionStorageKey);
  } else if (session) localStorage.setItem(sessionStorageKey, JSON.stringify(session));
  else localStorage.removeItem(sessionStorageKey);
  localStorage.removeItem(legacySessionStorageKey);
  publishSession(session);
}

export async function restoreSottoSession(signal: AbortSignal) {
  const session = await readSession();
  if (signal.aborted) return;
  if (!session) return publishSession(null);
  const data = await requestSotto<Record<string, unknown>>("/session", session, { signal });
  if (signal.aborted) return;
  const user = data?.user;
  if (data?.app_id !== sottoAppId || !isRecord(user) || typeof user.id !== "number" || user.id <= 0
    || typeof user.username !== "string" || typeof data.expires_at !== "number") throw new Error("登录信息返回不完整，请重试");
  session.user = { id: user.id, username: user.username, displayName: typeof user.display_name === "string" ? user.display_name : user.username };
  session.expiresAt = data.expires_at * 1000;
  session.account = currentSession?.appAccessToken === session.appAccessToken ? currentSession.account : session.account ?? normalizeAccount({});
  if (localStorage.getItem(legacySessionStorageKey) || (window.sottoDesktopFetch && localStorage.getItem(sessionStorageKey))) {
    await saveSottoSession(session);
  } else publishSession(session);
}

function errorMessage(payload: Record<string, unknown>, fallback: string, status: number) {
  return typeof payload.message === "string" && payload.message.trim()
    ? payload.message
    : status === 429 ? "请求过于频繁，请稍后重试" : fallback;
}

function createRequestError(message: string, status: number): SottoRequestError {
  return Object.assign(new Error(message), { status });
}

function billingSignal(signal?: AbortSignal | null) {
  const timeout = AbortSignal.timeout(15000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function clearCurrentSession(session: SottoSession) {
  const stored = await readSession();
  if (stored?.appAccessToken === session.appAccessToken) await saveSottoSession(null);
}

async function requestSotto<T>(path: string, session: SottoSession, init: RequestInit = {}) {
  if (!session.appAccessToken) throw new Error("请先连接秀影创作账户");
  const options: RequestInit = {
    ...init,
    signal: billingSignal(init.signal),
    headers: {
      Authorization: `Bearer ${session.appAccessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  };
  const appPath = `${encodeURIComponent(sottoAppId)}${path}`;
  const response = await (path === "/session" ? requestAuth("session", options)
    : window.sottoDesktopFetch?.(appPath, options) ?? fetchNexApi(`/api/apps/${appPath}`, options));
  const payload = (await response.json().catch(() => null) ?? {}) as Record<string, unknown>;
  if (!response.ok || payload.success !== true || payload.data === undefined) {
    if (response.status === 401 && !init.signal?.aborted && typeof payload.message === "string"
      && ["Application access token is invalid", "Application access token is expired or revoked", "Application access token is required"].includes(payload.message)) {
      await clearCurrentSession(session);
    }
    throw createRequestError(errorMessage(payload, "秀影服务暂时不可用", response.status), response.status);
  }
  return payload.data as T;
}

export async function startSottoQrLogin(signal?: AbortSignal) {
  const response = await requestAuth("wechat/qr/start", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: billingSignal(signal),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  const data = isRecord(payload.data) ? payload.data : {};
  if (!response.ok || payload.success !== true || typeof data.flow_id !== "string" || typeof data.qr_code_url !== "string") {
    throw createRequestError(errorMessage(payload, "无法生成登录二维码", response.status), response.status);
  }
  return { flowId: data.flow_id, qrCodeUrl: data.qr_code_url, expiresAt: typeof data.expires_at === "number" ? data.expires_at * 1000 : Date.now() + 120000 };
}

export async function pollSottoQrLogin(flowId: string, signal?: AbortSignal) {
  const response = await requestAuth("wechat/qr/poll", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow_id: flowId }), cache: "no-store", signal: billingSignal(signal),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  const data = isRecord(payload.data) ? payload.data : {};
  if (!response.ok || payload.success !== true) throw createRequestError(errorMessage(payload, "无法查询登录状态", response.status), response.status);
  const status = data.status;
  if (status !== "confirmed") return { status: typeof status === "string" ? status : "waiting", session: null };
  const user = isRecord(data.user) ? data.user : {};
  const account = isRecord(data.account) ? data.account : {};
  const appAccessToken = data.app_access_token;
  const apiKey = data.api_key;
  if (typeof appAccessToken !== "string" || typeof apiKey !== "string" || !appAccessToken.startsWith("nexapp_") || !apiKey.startsWith("sk-")) throw new Error("登录信息不完整，请重新扫码");
  const session: SottoSession = {
    appAccessToken,
    apiKey,
    expiresAt: Date.now() + (typeof data.app_token_expires_in === "number" ? data.app_token_expires_in * 1000 : 86400000),
    apiKeyExpiresAt: typeof data.api_key_expires_at === "number" ? data.api_key_expires_at * 1000 : -1,
    baseUrl: defaultModelBaseUrl,
    user: { id: typeof user.id === "number" ? user.id : 0, username: typeof user.username === "string" ? user.username : "", displayName: typeof user.display_name === "string" ? user.display_name : "秀影用户" },
    account: normalizeAccount(account),
    models: stringList(data.models),
  };
  return { status: "confirmed", session };
}

function productPath(product: SottoProduct) {
  return product === "addon" ? "/addon" : "/subscription";
}

export async function getSottoPlans(session: SottoSession, product: SottoProduct, signal?: AbortSignal) {
  const data = await requestSotto<unknown[]>(`${productPath(product)}/plans`, session, { signal });
  return (Array.isArray(data) ? data : []).flatMap((item): SottoPlan[] => {
    if (!isRecord(item) || typeof item.id !== "number" || typeof item.title !== "string" || typeof item.price_cents !== "number") return [];
    const subtitle = product === "addon" ? item.description : item.subtitle;
    const quotaTotal = product === "addon" ? Number(item.grant_quota ?? 0) + Number(item.bonus_quota ?? 0) : Number(item.quota_total ?? 0);
    return [{
      product, id: item.id, title: item.title, quotaTotal, priceCents: item.price_cents,
      subtitle: typeof subtitle === "string" ? subtitle.replace(/\[\*\*([^*]+)\*\*\s*\]\s*\(#text-color-[a-f\d]+\)/gi, "$1") : "",
      validity: product === "addon" ? `${item.validity_days} 天有效，不超过月付到期日` : `${item.duration_months ?? 1} 个月有效`,
      originalPriceCents: typeof item.original_price_cents === "number" ? item.original_price_cents : 0,
      currency: typeof item.currency === "string" ? item.currency : "CNY", sellingPoints: stringList(item.selling_points),
      paymentProviders: stringList(item.payment_providers), recommended: item.recommended === true,
      badgeText: typeof item.badge_text === "string" ? item.badge_text : "", newUserOnly: item.new_user_only === true,
    }];
  });
}

export async function getSottoBillingSummary(session: SottoSession, signal?: AbortSignal) {
  const data = await requestSotto<{ subscription: { active: unknown }; addon: { remaining_quota: number; grants: unknown } }>("/billing/summary", session, { signal });
  const active = isRecord(data.subscription.active) ? data.subscription.active : null;
  return {
    subscription: active ? normalizeSubscription(active) : null,
    subscriptionOrderId: typeof active?.order_id === "number" ? active.order_id : 0,
    addonQuota: data.addon.remaining_quota,
    addonOrderIds: Array.isArray(data.addon.grants) ? data.addon.grants.flatMap(grant =>
      isRecord(grant) && grant.status === "active" && typeof grant.source_order_id === "number" ? [grant.source_order_id] : []) : [],
  };
}

function normalizeAccount(value: Record<string, unknown>): SottoAccount {
  return { quota: typeof value.quota === "number" ? value.quota : 0, usedQuota: typeof value.used_quota === "number" ? value.used_quota : 0, requestCount: typeof value.request_count === "number" ? value.request_count : 0, group: typeof value.group === "string" ? value.group : "" };
}

export async function getSottoAccount(session: SottoSession, signal?: AbortSignal) {
  const data = await requestSotto<Record<string, unknown>>("/account", session, { signal });
  return normalizeAccount(data);
}

export async function logoutSottoSession(session: SottoSession | null) {
  if (!session?.appAccessToken) {
    await saveSottoSession(null);
    return;
  }
  try {
    await requestAuth("logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.appAccessToken}` },
      cache: "no-store",
      signal: billingSignal(),
    });
  } catch {
    // 退出登录以本地清理为准，服务端注销失败不应把用户卡在已登录界面。
  } finally {
    await clearCurrentSession(session);
  }
}

export async function getSottoUsageSummary(session: SottoSession, startTimestamp?: number, endTimestamp?: number, signal?: AbortSignal) {
  const query = new URLSearchParams();
  if (startTimestamp) query.set("start_timestamp", String(startTimestamp));
  if (endTimestamp) query.set("end_timestamp", String(endTimestamp));
  const data = await requestSotto<Record<string, unknown>>(`/usage/summary${query.size ? `?${query}` : ""}`, session, { signal });
  return { requestCount: typeof data.request_count === "number" ? data.request_count : 0, quota: typeof data.quota === "number" ? data.quota : 0, promptTokens: typeof data.prompt_tokens === "number" ? data.prompt_tokens : 0, completionTokens: typeof data.completion_tokens === "number" ? data.completion_tokens : 0 } satisfies SottoUsageSummary;
}

function normalizeUsageItem(value: unknown): SottoUsageItem | null {
  if (!isRecord(value)) return null;
  return { id: typeof value.id === "number" ? value.id : 0, createdAt: typeof value.created_at === "number" ? value.created_at : 0, modelName: typeof value.model_name === "string" && value.model_name ? value.model_name : "未命名模型", quota: typeof value.quota === "number" ? value.quota : 0, promptTokens: typeof value.prompt_tokens === "number" ? value.prompt_tokens : 0, completionTokens: typeof value.completion_tokens === "number" ? value.completion_tokens : 0, useTime: typeof value.use_time === "number" ? value.use_time : 0, requestId: typeof value.request_id === "string" ? value.request_id : "" };
}

export const usagePageSize = 10;

export async function getSottoUsage(session: SottoSession, page = 1, signal?: AbortSignal) {
  const pageSize = usagePageSize;
  const data = await requestSotto<{ items?: unknown[]; total?: number; page?: number; page_size?: number }>(`/usage?p=${Math.max(1, page)}&page_size=${pageSize}`, session, { signal });
  return { items: (Array.isArray(data.items) ? data.items : []).map(normalizeUsageItem).filter((item): item is SottoUsageItem => Boolean(item)), total: typeof data.total === "number" ? data.total : 0, page: typeof data.page === "number" ? data.page : page, pageSize: typeof data.page_size === "number" ? data.page_size : pageSize };
}

function normalizeSubscription(value: Record<string, unknown>): SottoSubscription {
  return { id: typeof value.id === "number" ? value.id : 0, planId: typeof value.plan_id === "number" ? value.plan_id : 0, quotaTotal: typeof value.quota_total === "number" ? value.quota_total : 0, quotaUsed: typeof value.quota_used === "number" ? value.quota_used : 0, startTime: typeof value.start_time === "number" ? value.start_time : 0, endTime: typeof value.end_time === "number" ? value.end_time : 0, nextResetTime: typeof value.next_reset_time === "number" ? value.next_reset_time : 0, status: typeof value.status === "string" ? value.status : "" };
}

function normalizeOrder(value: unknown): SottoOrder | null {
  if (!isRecord(value) || typeof value.id !== "number" || typeof value.trade_no !== "string") return null;
  const product = value.product_type === "addon" ? "addon" : "monthly";
  return {
    product, id: value.id, tradeNo: value.trade_no, canResume: value.can_resume === true,
    planTitle: typeof value.plan_title === "string" && value.plan_title ? value.plan_title : product === "addon" ? "加量包" : "月付套餐",
    money: typeof value.money === "number" ? value.money : 0,
    currency: typeof value.currency === "string" ? value.currency : "CNY",
    paymentMethod: typeof value.payment_method === "string" ? value.payment_method : "",
    status: typeof value.status === "string" ? value.status : "pending",
    quotaTotal: typeof value.quota_total === "number" ? value.quota_total : 0,
    createTime: typeof value.create_time === "number" ? value.create_time : 0,
    completeTime: typeof value.complete_time === "number" ? value.complete_time : 0,
    subscriptionStartTime: typeof value.subscription_start_time === "number" ? value.subscription_start_time : 0,
    subscriptionEndTime: typeof value.subscription_end_time === "number" ? value.subscription_end_time : 0,
  };
}

export const orderPageSize = 10;
export async function listSottoOrders(session: SottoSession, page: number, signal?: AbortSignal) {
  const data = await requestSotto<{ items: unknown[]; total: number }>(`/billing/orders?page=${page}&page_size=${orderPageSize}`, session, { signal });
  return { items: data.items.map(normalizeOrder).filter((item): item is SottoOrder => Boolean(item)), total: data.total };
}

export async function createSottoOrder(session: SottoSession, plan: SottoPlan, paymentProvider: string, paymentMode?: "native_qr") {
  const data = await requestSotto<unknown>(`${productPath(plan.product)}/orders`, session, { method: "POST", body: JSON.stringify({ plan_id: plan.id, payment_provider: paymentProvider, ...(paymentMode ? { payment_mode: paymentMode } : {}) }) });
  if (!isRecord(data) || typeof data.trade_no !== "string") throw new Error("订单响应不完整");
  if (data.payment_mode === "native_qr") {
    const order = normalizeOrder(data.order);
    if (!order?.canResume || order.tradeNo !== data.trade_no || order.product !== plan.product || order.status !== "pending" || order.money <= 0 || order.quotaTotal <= 0) throw new Error("订单信息异常");
    return { tradeNo: data.trade_no, order, paymentMode: data.payment_mode };
  }
  const params = isRecord(data.payment_params) ? Object.fromEntries(Object.entries(data.payment_params).map(([key, value]) => [key, String(value)])) : undefined;
  const returnedPaymentMode = typeof data.payment_mode === "string" ? data.payment_mode : undefined;
  if (returnedPaymentMode === "wechat_jsapi") {
    return { tradeNo: data.trade_no, paymentMode: returnedPaymentMode, jsapiConfig: isRecord(data.jsapi_config) ? Object.fromEntries(Object.entries(data.jsapi_config).map(([key, value]) => [key, String(value)])) : undefined };
  }
  if (typeof data.payment_url !== "string" || !params || !Object.keys(params).length) throw new Error("此订单无法在当前设备支付");
  return { tradeNo: data.trade_no, paymentUrl: data.payment_url, paymentParams: params, paymentMode: returnedPaymentMode };
}

export async function getSottoPaymentQr(session: SottoSession, tradeNo: string, signal: AbortSignal) {
  const data = await requestSotto<unknown>(`/billing/orders/${encodeURIComponent(tradeNo)}/qr`, session, { method: "POST", signal });
  if (!isRecord(data) || data.trade_no !== tradeNo) throw new Error("付款码与订单不匹配");
  if (data.confirming === true) return null;
  if (typeof data.qr_code !== "string" || !data.qr_code || typeof data.expires_in !== "number" || data.expires_in <= 0) throw new Error("付款码无效，请刷新");
  return { code: data.qr_code, expiresAt: Date.now() + data.expires_in * 1000 };
}

export async function getSottoOrder(session: SottoSession, product: SottoProduct, tradeNo: string, signal?: AbortSignal) {
  const data = await requestSotto<unknown>(`${productPath(product)}/orders/${encodeURIComponent(tradeNo)}`, session, { signal });
  const order = normalizeOrder(data);
  if (!order || order.tradeNo !== tradeNo || order.product !== product) throw new Error("订单状态数据不完整");
  return order;
}

export async function cancelSottoOrder(session: SottoSession, product: SottoProduct, tradeNo: string) {
  const data = await requestSotto<unknown>(`${productPath(product)}/orders/${encodeURIComponent(tradeNo)}/cancel`, session, { method: "POST" });
  const order = normalizeOrder(data);
  if (!order) throw new Error("取消订单响应不完整");
  return order;
}

export async function getSottoModels(session: SottoSession, signal?: AbortSignal): Promise<SottoModel[]> {
  const response = await fetchNexApi("/v1/sotto/creative-models", {
    headers: { Authorization: `Bearer ${session.apiKey}` }, signal: billingSignal(signal), cache: "no-store",
  });
  if (response.status === 426 && window.sottoDesktopTarget && !signal?.aborted) {
    const { refreshDesktopPolicy } = await import("@/stores/desktopPolicy");
    await refreshDesktopPolicy();
    throw new Error("当前版本已停止支持，请更新秀影客户端。");
  }
  if (!response.ok) throw new Error(`读取授权模型失败（${response.status}）`);
  const payload = await response.json();
  if (payload?.object !== "creative_catalog" || !Array.isArray(payload.data)) throw new Error("服务端未提供创作模型目录，请更新 new-api 后重试");
  return payload.data.filter((item: SottoModel) => item && typeof item.id === "string" && typeof item.label === "string" && ["text", "image", "video"].includes(item.type));
}

export async function getModelsByApiKey(apiUrl: string, apiKey: string) {
  const base = apiUrl.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
  if (!/^https?:\/\//i.test(base) || !apiKey.trim()) throw new Error("请输入有效的 API 地址和 Key");
  const headers = { Authorization: `Bearer ${apiKey.trim()}`, ...(base === configuredApiOrigin ? clientHeaders() : {}) };
  const response = await fetch(`${base}/v1/models`, { headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || !Array.isArray(payload.data)) throw new Error(typeof payload.error === "string" ? payload.error : "无法读取模型列表");
  return payload.data.flatMap((item): CustomProviderModel[] => isRecord(item) && typeof item.id === "string" ? [{ id: item.id, label: typeof item.name === "string" ? item.name : item.id }] : []);
}

export function buildSottoProvider(session: SottoSession, models: SottoModel[]) {
  return { id: xiuyingProviderId, label: "秀影", apiUrl: session.baseUrl, apiKey: session.apiKey, protocol: "openai-completions", expiresAt: Math.min(session.expiresAt, session.apiKeyExpiresAt > 0 ? session.apiKeyExpiresAt : Infinity), models: models.filter(item => item.type === "text").map(({ id, label }) => ({ id, label })) };
}

export function submitSottoPaymentForm(payment: SottoPayment) {
  if (!payment.paymentUrl || !payment.paymentParams) throw new Error(payment.paymentMode === "wechat_jsapi" ? "微信 JSAPI 支付需要在微信内完成" : "支付页面数据不完整");
  const url = new URL(payment.paymentUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("支付地址无效");
  const form = document.createElement("form");
  form.action = url.toString(); form.method = "POST";
  if (!(navigator.userAgent.includes("Safari") && !navigator.userAgent.includes("Chrome"))) form.target = "_blank";
  Object.entries(payment.paymentParams).forEach(([key, value]) => { const input = document.createElement("input"); input.type = "hidden"; input.name = key; input.value = value; form.appendChild(input); });
  document.body.appendChild(form); form.submit(); form.remove();
}
