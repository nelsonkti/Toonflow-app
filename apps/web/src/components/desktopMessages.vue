<template>
  <div v-if="banner && !panel" class="desktopBanner" role="status">
    <strong>{{ banner.title }}</strong><el-button link @click="policySection='inbox'">查看详情</el-button>
    <el-button v-if="banner.closable" link @click="dismissNotice(banner)">关闭</el-button>
  </div>
  <el-dialog v-if="panel" :key="panel + (notice?.id ?? '')" :modelValue="true" :title="title" width="min(620px, 92vw)" alignCenter appendToBody
    :showClose="closable" :closeOnClickModal="false" :closeOnPressEscape="closable" :beforeClose="dismiss">
    <div class="desktopMessages">
      <div v-if="(panel === 'update' || panel === 'installer') && (releaseDate || installerSize || recommendedUpdate)" class="releaseMeta">
        <el-tag v-if="recommendedUpdate" type="warning" size="small">推荐更新</el-tag>
        <span v-if="releaseDate">发布于 {{ releaseDate }}</span>
        <span v-if="installerSize">完整安装包 {{ installerSize }}</span>
      </div>
      <template v-if="panel === 'update' && policy">
        <p>当前版本 v{{ desktopVersion }} → 新版本 v{{ policy.latestVersion }}</p>
        <el-alert v-if="forcedUpdate" type="warning" :closable="false" :title="policy.forceUpdateMessage || '当前版本已停止支持，请升级后继续使用。'" />
        <div v-html="renderContent(policy.description)" />
        <p v-if="manualOnly && !policy.downloadUrl">当前无法获取安装包，请联网后重新检测。</p>
        <p v-else-if="manualOnly">请下载安装包，确认任务已结束并退出秀影后安装。安装完成后重新打开秀影。</p>
        <template v-else>
          <el-progress v-if="progress?.total" :percentage="Math.min(100,Math.round(progress.received / progress.total * 100))" />
          <p v-if="ready">请先保存项目并完成正在运行的任务，再确认安装。</p>
          <p v-if="updateError || error" role="alert">{{ error || updateError }}</p>
        </template>
      </template>
      <template v-else-if="panel === 'installer' && officialInstaller">
        <p>当前版本 v{{ desktopVersion }} → 新版本 v{{ officialInstaller.version }}</p>
        <div v-html="renderContent(officialInstaller.description)" />
        <p>此版本仅提供官网安装包。请手动下载，保存项目并退出秀影后再安装。</p>
      </template>
      <template v-else-if="panel === 'manifest'">
        <p>当前版本 v{{ snapshot?.version }} → 新版本 v{{ snapshot?.latestVersion }}</p>
        <p v-if="snapshot?.updateReady">更新包已准备完成，请保存项目并等待任务结束后再安装。</p>
        <el-progress v-else-if="progress?.total" :percentage="Math.min(100, Math.round(progress.received / progress.total * 100))" />
        <p v-if="updateError" role="alert">{{ updateError }}</p>
      </template>
      <div v-else-if="panel === 'notice'" v-html="renderContent(notice?.body)" />
      <div v-else-if="panel === 'notes'" v-html="renderContent(currentNotes?.notes)" />
      <template v-else>
        <el-empty v-if="!entries.length" :description="policyLoading ? '正在加载…' : panel === 'inbox' ? '暂无适用于当前客户端的公告' : '暂无更新日志'" />
        <article v-for="entry in entries" :key="entry.key"><h3>{{ entry.title }}</h3><div v-html="renderContent(entry.body)" /></article>
      </template>
      <p v-if="policyError && (forcedUpdate || policySection || rechecking)" role="status">{{ policyError }}</p>
    </div>
    <template #footer>
      <div class="messageActions">
        <template v-if="!forcedUpdate && ['installer', 'manifest', 'update'].includes(panel)">
          <el-button v-if="!recommendedUpdate" link @click="rememberPolicy(updateKey)">忽略此版本</el-button>
          <el-button v-if="desktopUpdateAction === 'download'" @click="backgroundDownload = true">后台下载</el-button>
          <el-button v-else @click="dismiss">{{ ready || (panel === 'manifest' && snapshot?.updateReady) ? '稍后安装' : '稍后提醒' }}</el-button>
        </template>
        <template v-if="panel === 'installer' || panel === 'manifest'">
          <el-button v-if="panel === 'installer' && officialInstaller" type="primary" tag="a" :href="officialInstaller.url" target="_blank" rel="noopener noreferrer" @click="dismiss">下载安装包</el-button>
          <el-button v-else-if="snapshot?.canUpdate" type="primary" :loading="busy" @click="update">{{ snapshot.updateReady ? (snapshot.usesSystemInstaller ? '打开系统安装器' : '重启并更新') : '下载更新' }}</el-button>
        </template>
        <template v-else-if="panel === 'update'">
          <el-button v-if="forcedUpdate" @click="quit">退出应用</el-button>
          <el-button v-if="policyError || error || updateError" :loading="policyLoading" @click="rechecking = true; refreshDesktopPolicy()">重新检测</el-button>
          <el-button v-if="policy?.downloadUrl && (manualOnly || !forcedUpdate || error || updateError)" :type="manualOnly ? 'primary' : 'default'" tag="a" :href="policy.downloadUrl" target="_blank" rel="noopener noreferrer" @click="dismiss">{{ manualOnly ? '下载安装包' : '手动下载' }}</el-button>
          <el-button v-if="!manualOnly" type="primary" :loading="busy" @click="update">{{ ready ? (snapshot?.usesSystemInstaller ? '打开系统安装器' : '重启并更新') : '下载更新' }}</el-button>
        </template>
        <template v-else><el-button v-if="policySection" :loading="policyLoading" @click="refreshDesktopPolicy">刷新</el-button><el-button type="primary" @click="dismiss">我知道了</el-button></template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from "vue";
import { Marked } from "marked";
import DOMPurify from "dompurify";
import { desktopPolicyInfo as policy, forcedUpdate, policyLoading, policyError, policySection, refreshDesktopPolicy,
  desktopVersion, rememberPolicy, policyWasSeen, type desktopNotice } from "@/stores/desktopPolicy";
import { desktopUpdateSnapshot as snapshot, desktopUpdateAction, desktopUpdatePrompt, optionalUpdate, updateKey, desktopUpdateError as updateError, runDesktopUpdate, desktopUpdateSource,
  desktopUpdateKey, manualUpdateVisible, officialInstaller, recommendedUpdate, confirmDesktopInstall } from "@/stores/desktopUpdate";
import { getSottoSession } from "@/lib/sottoBilling";
import { creativeLoginRequired } from "@/stores/sottoCatalog";

const props = defineProps<{ blocked: boolean }>();
const markdown = new Marked({ renderer: { html: () => "" } });
function renderContent(text = "") {
  const fragment = DOMPurify.sanitize(markdown.parse(text, { async: false }), {
    RETURN_DOM_FRAGMENT: true, ALLOWED_TAGS: ["h1", "h2", "h3", "p", "br", "ul", "ol", "li", "strong", "em", "code", "pre", "blockquote", "a", "img"],
    ALLOWED_ATTR: ["href", "src", "alt", "title"], ALLOWED_URI_REGEXP: /^https:\/\//i,
  });
  fragment.querySelectorAll("a").forEach(link => { link.target = "_blank"; link.rel = "noopener noreferrer"; });
  const container = document.createElement("div");
  container.append(fragment);
  return container.innerHTML;
}
const now = ref(Date.now());
const timer = window.setInterval(() => { now.value = Date.now(); }, 15000);
onBeforeUnmount(() => window.clearInterval(timer));
const rank = { urgent: 0, important: 1, normal: 2 };
const notices = computed(() => (policy.value?.announcements ?? []).filter(item => item.start * 1000 <= now.value && (!item.end || item.end * 1000 > now.value)
  && (item.audience === "all" || (!creativeLoginRequired.value && !!getSottoSession()))).sort((left,right) => rank[left.level] - rank[right.level]));
function noticeKey(item: desktopNotice) {
  return "notice:" + item.id + (item.frequency === "daily" ? ":" + new Date(now.value).toDateString() : "");
}
function dismissNotice(item: desktopNotice) { rememberPolicy(noticeKey(item), item.frequency !== "startup"); }
const unread = computed(() => notices.value.filter(item => !policyWasSeen(noticeKey(item))));
const banner = computed(() => !props.blocked && unread.value.find(item => item.mode === "banner"));
const notice = computed(() => unread.value.find(item => item.mode === "dialog"));
const currentNotes = computed(() => policy.value?.changelog.find(item => item.version === desktopVersion.value));
const notesKey = computed(() => "notes:" + desktopVersion.value);
watch([manualUpdateVisible, updateKey], () => {
  if (manualUpdateVisible.value && optionalUpdate.value && !forcedUpdate.value) rememberPolicy(updateKey.value, false);
});
watch(forcedUpdate, forced => { if (forced) manualUpdateVisible.value = false; });
watch(policySection, section => { if (section) void refreshDesktopPolicy(); });
const backgroundDownload = ref(false);
const rechecking = ref(false);
watch(desktopUpdateAction, action => { if (action !== "download") backgroundDownload.value = false; });
const panel = computed(() => {
  if (forcedUpdate.value) return "update";
  if (props.blocked) return "";
  if (policySection.value) return policySection.value;
  if (backgroundDownload.value) return "";
  if (desktopUpdatePrompt.value) return desktopUpdatePrompt.value;
  if (notice.value) return "notice";
  if (currentNotes.value && !policyWasSeen(notesKey.value)) return "notes";
  return "";
});
const releaseDate = computed(() => {
  const published = panel.value === "installer" ? officialInstaller.value?.publishAt : panel.value === "update" ? policy.value?.publishAt : undefined;
  return published && published > 0 ? new Date(published * 1000).toLocaleDateString() : "";
});
const installerSize = computed(() => {
  const size = panel.value === "installer" ? officialInstaller.value?.fileSize : panel.value === "update" ? policy.value?.installerSize : undefined;
  return size && size > 0 ? `${(size / 1024 / 1024).toFixed(1)} MB` : "";
});
const title = computed(() => {
  if (panel.value === "installer") return "发现新版本";
  if (panel.value === "manifest") return snapshot.value?.updateReady ? "更新已准备完成" : "发现新版本";
  if (panel.value === "update") return ready.value ? "更新已准备完成" : policy.value?.title || (forcedUpdate.value ? "需要更新秀影" : "发现新版本");
  if (panel.value === "notice") return notice.value?.title;
  if (panel.value === "notes") return "更新说明 · 秀影 v" + desktopVersion.value;
  return panel.value === "inbox" ? "系统公告" : "更新日志";
});
const entries = computed(() => panel.value === "inbox" ? notices.value.map(item => ({ key: item.id, title: item.title, body: item.body }))
  : (policy.value?.changelog ?? []).map(item => ({ key: item.version, title: "v" + item.version + " " + item.title, body: item.notes })));
const closable = computed(() => !forcedUpdate.value && (panel.value !== "notice" || notice.value?.closable));
function dismiss() {
  if (forcedUpdate.value) return;
  if (policySection.value) policySection.value = undefined;
  else if (panel.value === "notice" && notice.value) dismissNotice(notice.value);
  else if (panel.value === "notes") rememberPolicy(notesKey.value);
  else rememberPolicy(updateKey.value, false);
}
function quit() {
  (window as Window & { __electrobunSendToHost?: (message: { type: string }) => void }).__electrobunSendToHost?.({ type: "requestQuit" });
}
const error = ref("");
const manualOnly = computed(() => policy.value?.delivery === "installer" || desktopUpdateSource.value !== "official" || !!snapshot.value?.installFailure);
watch(() => policy.value?.hash, () => { error.value = ""; });
const busy = computed(() => !!desktopUpdateAction.value || snapshot.value?.updating);
const progress = computed(() => snapshot.value?.updateProgress);
const ready = computed(() => snapshot.value?.updateReady && desktopUpdateSource.value === "official" && snapshot.value.latestVersion === policy.value?.latestVersion && snapshot.value.latestHash === policy.value?.hash);
async function update() {
  if (busy.value || policyLoading.value || (panel.value === "update" && manualOnly.value)) return;
  error.value = "";
  if (panel.value === "manifest" && !snapshot.value?.updateReady) {
    await runDesktopUpdate("download").catch(() => {});
    return;
  }
  const prepared = panel.value === "manifest" ? snapshot.value : undefined;
  const source = desktopUpdateKey.value;
  const install = ready.value || !!prepared;
  const target = policy.value?.hash;
  const version = policy.value?.latestVersion;
  if (install) {
    if (!await confirmDesktopInstall()) return;
    if (prepared) {
      if (panel.value !== "manifest" || source !== desktopUpdateKey.value || !snapshot.value?.updateReady || busy.value
        || prepared.latestHash !== snapshot.value.latestHash || prepared.latestVersion !== snapshot.value.latestVersion) return;
      await runDesktopUpdate("apply").catch(() => {});
      return;
    }
  }
  await refreshDesktopPolicy();
  if (policyError.value || !target || busy.value) return;
  if (target !== policy.value?.hash || version !== policy.value?.latestVersion) {
    error.value = "更新目标已变更，请重新确认版本。";
    return;
  }
  if (manualOnly.value) {
    error.value = "当前更新源或上次安装状态不支持自动更新，请手动下载安装包。";
    return;
  }
  try {
    if (install && ready.value) { await runDesktopUpdate("apply"); return; }
    const latest = await runDesktopUpdate("check");
    if (latest.error || latest.latestHash !== target || latest.latestVersion !== version || target !== policy.value?.hash || desktopUpdateSource.value !== "official") {
      error.value = latest.error || "更新清单已变化，请重新检测或手动下载。";
      return;
    }
    if (!latest.updateReady) await runDesktopUpdate("download");
  } catch (reason) { error.value = reason instanceof Error ? reason.message : "更新失败，请重试。"; }
}
</script>

<style scoped lang="scss">
.desktopBanner { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 1900; padding: 8px 18px; border-radius: 10px; box-shadow: var(--el-box-shadow); background: var(--el-bg-color); }
.desktopMessages { max-height: 54vh; overflow: auto; overflow-wrap: anywhere; line-height: 1.7;
  .releaseMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13px; color: var(--el-text-color-secondary); }
  :deep(img) { max-width: 100%; }
  :deep(pre) { white-space: pre-wrap; }
  article + article { border-top: 1px solid var(--el-border-color); }
}
.messageActions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end;
  .el-button { margin: 0; }
}
</style>
