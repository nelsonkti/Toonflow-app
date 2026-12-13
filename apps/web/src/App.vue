<template>
  <el-config-provider :locale="elementLocale">
    <config-provider :globalConfig="tdesignLocale">
      <router-view v-if="creationStarted" v-slot="{ Component: currentComponent }">
        <transition name="el-fade-in" mode="out-in">
          <component :is="currentComponent" :inert="forcedUpdate || undefined" />
        </transition>
      </router-view>
      <loginBackdrop v-else />
      <dialog v-if="creativeLoginRequired && !forcedUpdate" ref="loginDialog" class="creationLoginDialog" :aria-label="sessionError ? '登录验证失败' : '微信扫码登录秀影'" @cancel.prevent @keydown.stop @keyup.stop>
        <el-alert v-if="sessionError" :title="sessionError" type="error" :closable="false" showIcon @vue:mounted="showLoginDialog">
          <el-button :loading="checkingSession" @click="verifyCreativeSession">重试</el-button>
        </el-alert>
        <sottoBillingPanel v-else @vue:mounted="showLoginDialog" />
      </dialog>
      <generationCostDialog v-if="costPrompt" :key="costPrompt.key" :modelValue="true" v-bind="costPrompt.props"
        @update:modelValue="costPrompt.setVisible" @confirm="costPrompt.confirm" />
      <loadingPage v-model:visible="workspaceStore.projectLoadingVisible" v-model:drawn="workspaceStore.projectLoadingDrawn" :active="workspaceStore.projectLoading" />
      <ffmpegRequired v-if="currentUser?.role !== 'user'" />
      <desktopQuit v-if="actualPlatform.isDesktop && (!creativeLoginRequired || forcedUpdate)" />
      <desktopMessages v-if="actualPlatform.isLocalDesktop" :blocked="creativeLoginRequired || installFailureVisible" />
      <el-dialog v-if="installFailure && !forcedUpdate && !creativeLoginRequired" v-model="installFailureVisible" title="更新未成功" width="min(520px, 92vw)" alignCenter appendToBody :closeOnClickModal="false">
        <div v-if="installFailure" class="installFailureContent">
          <p class="failureMessage">{{ installFailure.message }}</p>
          <dl class="failureVersions">
            <div>
              <dt>当前运行版本</dt>
              <dd><strong>{{ installFailure.currentVersion ? `v${installFailure.currentVersion}` : "未知版本" }}</strong><code>{{ installFailure.currentHash || "构建标识未知" }}</code></dd>
            </div>
            <div>
              <dt>本次更新目标</dt>
              <dd><strong>{{ installFailure.targetVersion ? `v${installFailure.targetVersion}` : "未知版本" }}</strong><code>{{ installFailure.targetHash || "构建标识未知" }}</code></dd>
            </div>
          </dl>
          <p class="failureHint">请前往项目主页，选择适合当前系统的完整安装包，关闭客户端后重新安装秀影。</p>
        </div>
        <template #footer>
          <el-button @click="installFailureVisible = false">稍后</el-button>
          <el-button tag="a" href="https://nexapi.ehytech.com" target="_blank" rel="noopener noreferrer">前往秀影服务页</el-button>
          <el-button tag="a" type="primary" :href="installFailure.downloadUrl" target="_blank" rel="noopener noreferrer">前往下载页</el-button>
        </template>
      </el-dialog>
    </config-provider>
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from "vue";
import { useZIndex } from "element-plus";
import { elementLocales } from "@toonflow/i18n/elementPlus";
import { ConfigProvider, type GlobalConfigProvider } from "tdesign-vue-next";
import tdesignZhCn from "tdesign-vue-next/es/locale/zh_CN";
import tdesignZhTw from "tdesign-vue-next/es/locale/zh_TW";
import tdesignEn from "tdesign-vue-next/es/locale/en_US";
import tdesignJa from "tdesign-vue-next/es/locale/ja_JP";
import tdesignRu from "tdesign-vue-next/es/locale/ru_RU";
import tdesignKo from "tdesign-vue-next/es/locale/ko_KR";
import tdesignAr from "tdesign-vue-next/es/locale/ar_KW";
import { locale } from "@toonflow/i18n/vue";
import type { updateSnapshot } from "@toonflow/server/desktop";
import { chatLocale } from "@/lib/i18n";
import { registerAppearance } from "@/lib/appearance";
import { actualPlatform, isMobile } from "@/lib/platform";
import { uiSettings } from "@/stores/settings";
import { checkingSession, creativeLoginRequired, sessionError, verifyCreativeSession } from "@/stores/sottoCatalog";
import { desktopUpdateSnapshot, stopDesktopUpdateObservation } from "@/stores/desktopUpdate";
import { useWorkspaceStore } from "@/stores/workspace";
import { currentUser } from "@/stores/multiTenant";
import loadingPage from "@/components/loadingPage.vue";
import generationCostDialog from "@/components/generationCostDialog.vue";
import { useMediaCostReminder } from "@/lib/mediaCostReminder";
import { useMcpControl } from "@/lib/mcpControl";
import ffmpegRequired from "@/components/settings/ffmpegRequired.vue";
import desktopQuit from "@/components/desktopQuit.vue";
import desktopMessages from "@/components/desktopMessages.vue";
import { forcedUpdate } from "@/stores/desktopPolicy";
import "element-plus/theme-chalk/dark/css-vars.css";

if (currentUser.value?.role !== "user") useMcpControl();
const workspaceStore = useWorkspaceStore();
const loginBackdrop = defineAsyncComponent(() => import("@/pages/hello/bg.vue"));
const sottoBillingPanel = defineAsyncComponent(() => import("@/components/settings/panels/account/sottoBillingPanel.vue"));
const loginDialog = ref<HTMLDialogElement>();
const creationStarted = ref(false);
watch([creativeLoginRequired, forcedUpdate], ([required, blocked]) => {
  if (!required && !blocked) creationStarted.value = true;
}, { immediate: true });
function showLoginDialog() {
  const dialog = loginDialog.value;
  if (!dialog) return;
  const open = () => { if (dialog.isConnected && !dialog.open) dialog.showModal(); };
  if (creationStarted.value) open();
  else requestAnimationFrame(() => requestAnimationFrame(open));
}
watch(loginDialog, dialog => { if (dialog && creationStarted.value) showLoginDialog(); }, { flush: "post" });
const costPrompt = useMediaCostReminder();

// ACT: TDesign 缺少的语言使用英语基底，聊天控件由应用字典补齐。
const tdesignLocales = {
  "zh-CN": tdesignZhCn, "zh-TW": tdesignZhTw, en: tdesignEn, ja: tdesignJa, ru: tdesignRu, vi: tdesignEn, th: tdesignEn, ko: tdesignKo, hi: tdesignEn,
  id: tdesignEn, ms: tdesignEn, fil: tdesignEn, bn: tdesignEn, ur: tdesignEn, ta: tdesignEn, te: tdesignEn, mr: tdesignEn, pa: tdesignEn, ar: tdesignAr, fa: tdesignEn, tr: tdesignEn, pt: tdesignEn,
};
const elementLocale = computed(() => elementLocales[locale.value]);
// ACT: TDesign 自带语言包声明为 readonly，而 ConfigProvider 的只读使用接口声明为可写。
const tdesignLocale = computed(() => ({ ...tdesignLocales[locale.value], chat: chatLocale.value }) as unknown as GlobalConfigProvider);


const installFailureVisible = ref(false);
const installFailure = shallowRef<updateSnapshot["installFailure"]>();
const shownInstallAttempts = new Set<string>();

watch(desktopUpdateSnapshot, snapshot => {
  if (!actualPlatform.isDesktop || !snapshot) return;
  if (snapshot.installFailure) {
    installFailure.value = snapshot.installFailure;

    const attemptId = snapshot.installFailure.attemptId;
    if (shownInstallAttempts.has(attemptId)) return;
    shownInstallAttempts.add(attemptId);
    // ACT: 同一 WebView 刷新后仍不重复提醒；退出客户端后新会话可再次提醒。
    try {
      const key = `desktopUpdateFailure:${attemptId}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* 存储不可用时仍按当前页面去重。 */ }
    installFailureVisible.value = true;
    return;
  }
  if (!snapshot.version || !snapshot.hash || snapshot.channel === "dev") return;
  if (installFailure.value) {
    if (snapshot.error || snapshot.updating || snapshot.version !== installFailure.value.targetVersion || snapshot.hash !== installFailure.value.targetHash) return;
    installFailure.value = undefined;
    installFailureVisible.value = false;
  }

}, { immediate: true });

onBeforeUnmount(() => stopDesktopUpdateObservation());

const { currentZIndex } = useZIndex();
watchEffect(() => document.documentElement.style.setProperty("--markdown-tooltip-z-index", String(currentZIndex.value + 1)));

watchEffect(() => {
  if (!isMobile) return;
  const scale = uiSettings.value.mobileScale / 100;
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", `width=device-width, initial-scale=${scale}`);
});

onBeforeUnmount(registerAppearance());
</script>

<style lang="scss">
.creationLoginDialog {
  width: min(440px, 92vw);
  max-height: 90dvh;
  margin: auto;
  padding: 24px;
  border: 1px solid var(--el-border-color);
  border-radius: 12px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);

  &::backdrop { background: rgb(0 0 0 / 45%); }
}

html {
  --canvasGridBackground: var(--el-bg-color);
  background-color: var(--el-bg-color);
  color: var(--el-text-color-primary);

  &[theme-mode="light"] {
    --canvasGridBackground: var(--el-bg-color-page);
  }
}

.installFailureContent {
  .failureMessage {
    margin: 0;
    max-height: 160px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--el-color-danger);
    line-height: 1.7;
  }

  .failureVersions {
    margin: 20px 0;
    padding: 14px;
    display: grid;
    gap: 16px;
    border-radius: var(--ui-radius);
    background: var(--el-fill-color-light);

    > div {
      dt { margin-bottom: 6px; color: var(--el-text-color-secondary); }
      dd {
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
        code { font-size: 12px; overflow-wrap: anywhere; }
      }
    }
  }

  .failureHint { margin: 0; line-height: 1.7; }
}

// ACT: RTL 只改变界面阅读方向，画布坐标、代码和技术值保留从左到右。
.vue-flow,
pre,
code,
input[type="url"],
input[type="email"],
input[type="password"],
input[type="number"],
input[inputmode="numeric"],
input[inputmode="decimal"],
.projectPath,
.locationPath {
  direction: ltr;
  unicode-bidi: isolate;
}

// 主题切换圆形扩散动效，坐标由触发点写入 --themeX/--themeY/--themeR。
::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}

::view-transition-new(root) {
  animation: themeReveal 0.4s ease-in forwards;
}

@keyframes themeReveal {
  from {
    clip-path: circle(0 at var(--themeX) var(--themeY));
  }
  to {
    clip-path: circle(var(--themeR) at var(--themeX) var(--themeY));
  }
}

.vue-flow {
  --vf-node-bg: var(--el-bg-color-overlay);
  --vf-node-text: var(--el-text-color-primary);
  --vf-node-color: var(--el-border-color-darker);
  --vf-connection-path: var(--el-text-color-secondary);
  --vf-handle: var(--el-text-color-secondary);

  .vue-flow__background { background-color: var(--canvasGridBackground); }

  html[theme-mode="light"] & {
    .vue-flow__node {
      .contentCard,
      .groupNode {
        border-color: color-mix(in srgb, var(--el-text-color-regular) 70%, var(--el-border-color));

        &.selected {
          border-color: color-mix(in srgb, var(--el-color-primary) 40%, var(--el-text-color-primary));
          outline: 1px solid var(--el-color-primary);
        }
      }

      .groupLabel { color: var(--el-text-color-regular); }
    }
  }

  .vue-flow__minimap {
    background-color: var(--el-bg-color);
  }
}
</style>
