<template>
  <div v-if="banner && !panel" class="desktopBanner" role="status">
    <strong>{{ banner.title }}</strong><el-button link @click="policySection='inbox'">查看详情</el-button>
    <el-button v-if="banner.closable" link @click="dismissNotice(banner)">关闭</el-button>
  </div>
  <el-dialog v-if="panel" :key="panel + (notice?.id ?? '')" :modelValue="true" :title="title" width="min(620px, 92vw)" alignCenter appendToBody
    :showClose="closable" :closeOnClickModal="false" :closeOnPressEscape="closable" :beforeClose="dismiss">
    <div class="desktopMessages">
      <template v-if="panel === 'update' && policy">
        <p>当前版本 v{{ desktopVersion }} → 新版本 v{{ policy.latestVersion }}</p>
        <el-alert v-if="forcedUpdate" type="warning" :closable="false" :title="policy.forceUpdateMessage || '当前版本已停止支持，请升级后继续使用。'" />
        <div v-html="renderContent(policy.description)" />
        <el-progress v-if="progress?.total" :percentage="Math.min(100,Math.round(progress.received / progress.total * 100))" />
        <p v-if="ready">请先保存项目并完成正在运行的任务，再确认安装。</p>
        <p v-if="updateError || error" role="alert">{{ error || updateError }}</p>
      </template>
      <div v-else-if="panel === 'notice'" v-html="renderContent(notice?.body)" />
      <div v-else-if="panel === 'notes'" v-html="renderContent(currentNotes?.notes)" />
      <template v-else>
        <el-empty v-if="!entries.length" description="暂无内容" />
        <article v-for="entry in entries" :key="entry.key"><h3>{{ entry.title }}</h3><div v-html="renderContent(entry.body)" /></article>
      </template>
      <p v-if="policyError" role="status">{{ policyError }}</p>
    </div>
    <template #footer>
      <div class="messageActions">
        <template v-if="panel === 'update'">
          <el-button v-if="forcedUpdate" @click="quit">退出应用</el-button>
          <template v-else><el-button @click="rememberPolicy(updateKey)">忽略此版本</el-button><el-button @click="dismiss">稍后提醒</el-button></template>
          <el-button v-if="policy?.downloadUrl" tag="a" :href="policy.downloadUrl" target="_blank" rel="noopener noreferrer">手动下载</el-button>
          <el-button :loading="policyLoading" @click="refreshDesktopPolicy">重新检测</el-button>
          <el-button type="primary" :loading="busy" @click="update">{{ ready ? (snapshot?.usesSystemInstaller ? '打开系统安装器' : '重启并更新') : '下载更新' }}</el-button>
        </template>
        <template v-else><el-button v-if="policySection" :loading="policyLoading" @click="refreshDesktopPolicy">刷新</el-button><el-button type="primary" @click="dismiss">我知道了</el-button></template>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, onBeforeUnmount, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { Marked } from "marked";
import DOMPurify from "dompurify";
import { desktopPolicyInfo as policy, forcedUpdate, policyLoading, policyError, policySection, refreshDesktopPolicy,
  desktopVersion, rememberPolicy, policyWasSeen, type desktopNotice } from "@/stores/desktopPolicy";
import { desktopUpdateSnapshot as snapshot, desktopUpdateAction, desktopAutoUpdate, desktopUpdateError as updateError, runDesktopUpdate, desktopUpdateSource } from "@/stores/desktopUpdate";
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
const updateKey = computed(() => "update:" + policy.value?.latestVersion);
const panel = computed(() => {
  if (forcedUpdate.value) return "update";
  if (props.blocked) return "";
  if (policySection.value) return policySection.value;
  if (notice.value) return "notice";
  if (currentNotes.value && !policyWasSeen(notesKey.value)) return "notes";
  if (desktopAutoUpdate.value && policy.value?.hasUpdate && !policyWasSeen(updateKey.value)) return "update";
  return "";
});
const title = computed(() => {
  if (panel.value === "update") return policy.value?.title || (forcedUpdate.value ? "需要更新秀影" : "发现新版本");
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
watch(() => policy.value?.hash, () => { error.value = ""; });
const busy = computed(() => !!desktopUpdateAction.value || snapshot.value?.updating);
const progress = computed(() => snapshot.value?.updateProgress);
const ready = computed(() => snapshot.value?.updateReady && desktopUpdateSource.value === "official" && snapshot.value.latestVersion === policy.value?.latestVersion && snapshot.value.latestHash === policy.value?.hash);
async function update() {
  if (busy.value || policyLoading.value) return;
  error.value = "";
  const install = ready.value;
  const target = policy.value?.hash;
  const version = policy.value?.latestVersion;
  if (install) {
    const confirmed = await ElMessageBox.confirm("安装可能关闭客户端并中断任务，请先保存项目并等待任务完成。", "确认安装更新", {
      confirmButtonText: "已保存，继续安装", cancelButtonText: "取消", type: "warning",
    }).then(() => true, () => false);
    if (!confirmed) return;
  }
  await refreshDesktopPolicy();
  if (policyError.value || !target || busy.value) return;
  if (target !== policy.value?.hash || version !== policy.value?.latestVersion) {
    error.value = "更新目标已变更，请重新确认版本。";
    return;
  }
  if (desktopUpdateSource.value !== "official" || snapshot.value?.installFailure) {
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
  :deep(img) { max-width: 100%; }
  :deep(pre) { white-space: pre-wrap; }
  article + article { border-top: 1px solid var(--el-border-color); }
}
.messageActions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end;
  .el-button { margin: 0; }
}
</style>
