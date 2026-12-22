<template>
  <section v-if="item && !closed" ref="region" class="promotionBanner" :aria-label="translate('营销横幅')"
    :style="{ background: `linear-gradient(90deg, ${item.theme.from}, ${item.theme.to})`, color: item.theme.text }"
    @mouseenter="hover = true" @mouseleave="hover = false" @focusin="focused = true" @focusout="focused = false"
    @touchstart.passive="touch = $event.touches[0]" @touchend.passive="swipe" @touchcancel="touch = undefined"
    @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
    <button v-if="multiple" class="arrow" :aria-label="translate('上一条活动')" :disabled="!config?.loop && !index" @click="move(-1)">‹</button>
    <div :key="item.id" class="content">
      <span v-if="item.showCountdown && item.end" class="countdown" :style="accent" dir="ltr">{{ countdown }}</span>
      <span v-if="item.badge" class="badge">{{ item.badge }}</span>
      <strong :title="item.title"><span class="desktopTitle">{{ item.title }}</span><span class="mobileTitle">{{ item.mobileTitle || item.title }}</span></strong>
      <button v-if="item.action === 'account'" class="action" :style="accent" @click="clickAccount">{{ item.label }}</button>
      <a v-else-if="item.action === 'url' && /^https:\/\//i.test(item.url)" class="action" :style="accent" :href="item.url" target="_blank" rel="noopener noreferrer" @click="track('click')">{{ item.label }}</a>
    </div>
    <div v-if="multiple" class="dots">
      <button v-for="(slide, position) in items" :key="slide.id" :aria-label="slide.title" :aria-current="index === position" @click="move(position - index)" />
    </div>
    <button v-if="multiple" class="arrow" :aria-label="translate('下一条活动')" :disabled="!config?.loop && index === items.length - 1" @click="move(1)">›</button>
    <button v-if="multiple && config?.autoplay" :aria-label="translate(paused ? '继续' : '暂停')" @click="paused = !paused">{{ paused ? '▶' : 'Ⅱ' }}</button>
    <button v-if="config?.closable" :aria-label="translate('关闭')" class="close" @click="dismiss">×</button>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { translate } from "@toonflow/i18n/vue";
import { fetchNexApi, getSottoSession, sottoApiUrl } from "@/lib/sottoBilling";

interface promotion {
  id: string; title: string; mobileTitle: string; badge: string; start: number; end: number; enabled: boolean; showCountdown: boolean;
  action: "none" | "account" | "url"; label: string; url: string;
  theme: { from: string; to: string; text: string; button: string; buttonText: string };
}
interface promotionConfig {
  scope: string; revision: number; serverTime: number; nextChangeAt: number; enabled: boolean; autoplay: boolean;
  interval: number; loop: boolean; closable: boolean; items: promotion[];
}
const emit = defineEmits<{ openAccount: [] }>();
const config = ref<promotionConfig>();
const region = ref<HTMLElement>();
const visible = ref(false);
const hover = ref(false);
const focused = ref(false);
const paused = ref(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const touch = ref<Touch>();
const selected = ref("");
const now = ref(0);
const dismissed = ref("");
const seen = new Set<string>();
const items = computed(() => config.value?.enabled ? config.value.items.filter(entry => entry.enabled && entry.start <= now.value && (!entry.end || entry.end > now.value)) : []);
const index = computed(() => Math.max(0, items.value.findIndex(entry => entry.id === selected.value)));
const item = computed(() => items.value[index.value]);
const multiple = computed(() => items.value.length > 1);
const accent = computed(() => ({ background: item.value?.theme.button, color: item.value?.theme.buttonText }));
const day = computed(() => Math.floor((now.value + 28800) / 86400));
const storageKey = computed(() => `xiuying:promotion:${sottoApiUrl}:${config.value?.scope}:${getSottoSession()?.user.id ?? 'guest'}`);
const closed = computed(() => config.value?.closable && dismissed.value === String(day.value));
watch(storageKey, key => {
  try { dismissed.value = localStorage.getItem(key) || ""; } catch { dismissed.value = ""; }
});
const countdown = computed(() => {
  const seconds = Math.max(0, (item.value?.end || 0) - now.value);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
});
let offset = 0;
let refreshAt = 0;
let expires = 0;
let rotateAt = 0;
let timer = 0;
let request: AbortController | undefined;
function track(event: string) {
  window.dispatchEvent(new CustomEvent(`promotion_banner_${event}`, { detail: { bannerId: item.value?.id, revision: config.value?.revision, site: config.value?.scope, index: index.value, position: "homeTop" } }));
}
function clickAccount() {
  track("click");
  emit("openAccount");
}
function dismiss() {
  track("close");
  dismissed.value = String(day.value);
  try { localStorage.setItem(storageKey.value, dismissed.value); } catch { return; }
}
function move(step: number, manual = true) {
  if (!multiple.value) return;
  const next = index.value + step;
  if (!config.value?.loop && (next < 0 || next >= items.value.length)) return;
  selected.value = items.value[(next + items.value.length) % items.value.length].id;
  rotateAt = now.value + (config.value?.interval ?? 6);
  if (manual) track("switch");
}
function swipe(event: TouchEvent) {
  const start = touch.value;
  touch.value = undefined;
  if (!start) return;
  const end = event.changedTouches[0];
  const distance = end.clientX - start.clientX;
  if (Math.abs(distance) > Math.max(40, Math.abs(end.clientY - start.clientY))) move(distance < 0 ? 1 : -1);
}
watch(region, (element, previous, cleanup) => {
  visible.value = false;
  if (!element) return;
  const observer = new IntersectionObserver(entries => { visible.value = entries[0].intersectionRatio >= 0.5; }, { threshold: 0.5 });
  observer.observe(element);
  cleanup(() => observer.disconnect());
});
watch(() => visible.value && item.value ? `${config.value?.revision}:${item.value.id}` : "", (key, previous, cleanup) => {
  if (!key || seen.has(key)) return;
  const exposure = window.setTimeout(() => {
    if (!document.hidden) { seen.add(key); track("impression"); }
  }, 1000);
  cleanup(() => window.clearTimeout(exposure));
});
async function refresh() {
  if (request || document.hidden) return;
  const controller = new AbortController();
  request = controller;
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetchNexApi("/api/xiuying/promotion-banners", { signal: controller.signal, cache: "no-store", credentials: "omit", redirect: "error" });
    if (!response.ok) throw new Error();
    const { data, success }: { data: promotionConfig; success: boolean } = await response.json();
    if (!success || !Number.isInteger(data.serverTime) || !Array.isArray(data.items) || !(data.interval >= 3 && data.interval <= 30)) throw new Error();
    data.items = data.items.filter(entry => entry?.title && entry.theme && [entry.theme.from, entry.theme.to, entry.theme.text, entry.theme.button, entry.theme.buttonText].every(color => /^#[\da-f]{6}$/i.test(color)));
    offset = data.serverTime - Math.floor(Date.now() / 1000);
    now.value = data.serverTime;
    expires = Date.now() + 60000;
    refreshAt = Math.min(Date.now() + 55000, data.nextChangeAt ? Date.now() + Math.max(1, data.nextChangeAt - data.serverTime) * 1000 : Infinity);
    if (config.value?.revision !== data.revision) { selected.value = ""; rotateAt = now.value + data.interval; }
    config.value = data;
  } catch {
    refreshAt = Date.now() + 30000;
    if (Date.now() >= expires) config.value = undefined;
  } finally {
    window.clearTimeout(timeout);
    request = undefined;
  }
}
function tick() {
  if (document.hidden) return;
  now.value = Math.floor(Date.now() / 1000) + offset;
  if (Date.now() >= expires) config.value = undefined;
  if (Date.now() >= refreshAt) void refresh();
  if (!config.value?.autoplay || !multiple.value) return;
  if (!visible.value || paused.value || hover.value || focused.value || touch.value) rotateAt = now.value + config.value.interval;
  else if (now.value >= rotateAt) move(1, false);
}
function resume() {
  refreshAt = 0;
  tick();
}
onMounted(() => {
  resume();
  timer = window.setInterval(tick, 1000);
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("online", resume);
});
onBeforeUnmount(() => {
  request?.abort();
  window.clearInterval(timer);
  document.removeEventListener("visibilitychange", resume);
  window.removeEventListener("online", resume);
});
</script>

<style scoped lang="scss">
:global(body:has(.desktopBanner) .promotionBanner) { display: none; }
.promotionBanner {
  flex: none; display: flex; align-items: center; justify-content: center; gap: 10px; padding: 6px 16px; min-height: 46px; font-size: 14px; touch-action: pan-y;
  button { background: transparent; border: none; padding: 0; color: inherit; cursor: pointer; min-width: 28px; min-height: 32px; font: inherit; }
  button:disabled { opacity: .35; cursor: default; }
  button:focus-visible, a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  .arrow, .close { font-size: 22px; }
  .content {
    display: flex; align-items: center; gap: 12px; min-width: 0; animation: reveal .25s ease;
    strong { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .countdown, .badge, .action { padding: 4px 9px; border-radius: 6px; font-weight: 600; white-space: nowrap; }
    .badge { border: 1px solid currentColor; font-size: 12px; }
    .countdown { font-variant-numeric: tabular-nums; }
    .action { text-decoration: none; max-width: 14em; overflow: hidden; text-overflow: ellipsis; }
    .mobileTitle { display: none; }
  }
  .dots { display: flex; overflow-x: auto; max-width: 100px; flex: none;
    button { min-width: 16px; opacity: .4; }
    button::after { content: ''; display: block; margin: auto; width: 6px; height: 6px; border-radius: 6px; background: currentColor; }
    button[aria-current=true] { opacity: 1; }
    button[aria-current=true]::after { width: 12px; }
  }
  @media (max-width: 900px) { gap: 4px; padding-inline: 8px; .content { gap: 6px; } }
  @media (max-width: 560px) {
    font-size: 12px; flex-wrap: wrap; row-gap: 0;
    .content { flex: 1; .desktopTitle, .badge { display: none; } .mobileTitle { display: inline; } .countdown, .action { padding: 4px; } .action { max-width: 23vw; } }
    .arrow { display: none; }
    .dots { order: 1; flex-basis: 100%; max-width: 100%; justify-content: safe center; button { min-height: 16px; min-width: 24px; } }
  }
  @media (prefers-reduced-motion: reduce) { .content { animation: none; } }
}
@keyframes reveal { from { opacity: .4; } to { opacity: 1; } }
</style>
