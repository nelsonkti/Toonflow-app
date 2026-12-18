<template>
  <div class="homeShell">
  <promotionBanner v-if="activeSection === 'home' && !creativeLoginRequired && !settingsVisible" @openAccount="openAccountCenter" />
  <div class="home" :class="{ sidebarCollapsed, mobileNavOpen }" :inert="creativeLoginRequired || preparingProject || creating || opening || workspaceStore.projectLoadingVisible">
    <header class="mobileBar"><strong>秀影</strong><button ref="menuToggle" type="button" aria-controls="homeSidebar" :aria-expanded="mobileNavOpen" @click="mobileNavOpen = !mobileNavOpen">{{ mobileNavOpen ? '收起菜单' : '导航菜单' }}</button></header>
    <aside id="homeSidebar" class="homeSidebar" aria-label="首页侧栏" @keydown.esc="closeMobileNav">
      <div class="sidebarHeader">
        <div class="sidebarBrand">
          <el-image class="sidebarLogo" :src="logoUrl" fit="contain" alt="秀影" />
          <span class="brandName">秀影</span>
        </div>
        <button class="sidebarToggle" type="button" :aria-label="sidebarCollapsed ? '展开侧栏' : '收起侧栏'" :title="sidebarCollapsed ? '展开侧栏' : '收起侧栏'" :aria-expanded="!sidebarCollapsed" aria-controls="homeSidebar" @click="sidebarCollapsed = !sidebarCollapsed">
          <icon-layout-sidebar-left-expand v-if="sidebarCollapsed" :size="18" aria-hidden="true" />
          <icon-layout-sidebar-left-collapse v-else :size="18" aria-hidden="true" />
        </button>
      </div>
      <nav class="sidebarNav" aria-label="首页导航">
        <button v-for="section in homeSections" :key="section.id" class="sidebarItem" :class="{ active: activeSection === section.id }" type="button" :aria-current="activeSection === section.id ? 'page' : undefined" :aria-label="translate(section.label)" :title="translate(section.label)" @click="showSection(section.id)">
          <component :is="section.icon" :size="18" aria-hidden="true" />
          <span class="sidebarText">{{ translate(section.label) }}</span>
        </button>
        <button v-if="currentUser?.role !== 'user'" class="sidebarItem" :class="{ active: activeSection === 'assets' }" type="button" :aria-current="activeSection === 'assets' ? 'page' : undefined" aria-label="素材库" title="素材库" @click="showSection('assets')">
          <icon-library-photo :size="18" aria-hidden="true" />
          <span class="sidebarText">素材库</span>
        </button>
        <button v-if="!publicWeb" class="sidebarItem" :class="{ active: activeSection === 'pluginMarket' }" type="button" :aria-current="activeSection === 'pluginMarket' ? 'page' : undefined" aria-label="插件市场" title="插件市场" @click="showSection('pluginMarket')">
          <icon-building-store :size="18" aria-hidden="true" />
          <span class="sidebarText">插件市场</span>
        </button>
        <hr v-if="currentUser?.role !== 'user'" class="sidebarDivider" />
        <button class="sidebarItem" :class="{ active: activeSection === 'trumanMap' }" type="button" :aria-current="activeSection === 'trumanMap' ? 'page' : undefined" aria-label="白模预演 TrumanMap" title="白模预演 TrumanMap" @click="showSection('trumanMap')">
          <icon-cube :size="18" aria-hidden="true" />
          <span class="sidebarText">白模预演</span>
        </button>
      </nav>
      <div class="sidebarFooter">
        <button class="sidebarItem accountEntry" :class="{ active: activeSection === 'account' }" type="button" :aria-current="activeSection === 'account' ? 'page' : undefined" aria-label="账户中心" title="账户中心" @click="openAccountCenter()">
          <span class="accountIcon" aria-hidden="true"><icon-wallet :size="18" /></span>
          <span class="sidebarText"><strong>账户中心</strong><small>余额 · 订阅 · 请求记录</small></span>
        </button>
        <homeAccount :collapsed="sidebarCollapsed" @openSettings="settingsVisible = true" @openAccount="openAccountCenter" @openUpdate="settingsDialog?.openPanel('about')" @openDeviceLink="mobileConnectVisible = true" />
      </div>
    </aside>
    <div v-if="activeSection === 'account'" class="accountPane"><router-view /></div>
    <el-scrollbar v-show="activeSection !== 'assets' && activeSection !== 'account'" ref="pageScroll" class="pageScroll">
      <div class="pageBody">
        <el-main class="pageContent">
          <homePage v-if="visited.has('home')" v-show="activeSection === 'home'" :disabled="preparingProject || creating || opening" :loading="preparingProject || creating" @create="createProject" @open="openProject" @showSection="showSection" />
          <projectsPage v-if="visited.has('projects')" v-show="activeSection === 'projects'" :disabled="creating || opening" :loading="creating || !!relocationPicker?.selecting" @create="createProject()" @open="openProject" />
          <section v-if="!publicWeb && activeSection === 'pluginMarket'" class="marketPage" aria-labelledby="marketTitle">
            <h2 id="marketTitle">插件市场</h2>
            <pluginMarket />
          </section>
          <trumanMapPage v-if="visited.has('trumanMap')" v-show="activeSection === 'trumanMap'" />
        </el-main>
      </div>
    </el-scrollbar>
    <!-- 素材库自带内部滚动，需要确定高度，所以与滚动区占同一格，而不放进滚动区。 -->
    <assetsPage v-if="visited.has('assets') && currentUser?.role !== 'user'" v-show="activeSection === 'assets'" :active="activeSection === 'assets'" />
    <settings ref="settingsDialog" v-model="settingsVisible" />
    <mobileConnect v-if="showDeviceLink && !publicWeb" v-model="mobileConnectVisible" />
    <workspacePicker ref="relocationPicker" hideTrigger />
  </div>
  </div>
</template>

<script setup lang="ts">
import { translate } from "@toonflow/i18n/vue";
import axios from "axios";
import { computed, defineAsyncComponent, onUnmounted, provide, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox, type ScrollbarInstance } from "element-plus";
import { IconHome, IconFolder, IconWallet } from "@tabler/icons-vue";
import logoUrl from "@toonflow/assets/sottoLogo.png";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import promotionBanner from "./promotionBanner.vue";
import { creativeLoginRequired } from "@/stores/sottoCatalog";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { waitForControlValue } from "@/lib/mcpControl";
import { showDeviceLink } from "@/lib/platform";
import settings from "@/components/settings/index.vue";
import workspacePicker from "./workspacePicker.vue";
import homeAccount from "./homeAccount.vue";
import homePage from "./pages/home/index.vue";
const projectsPage = defineAsyncComponent(() => import("./pages/projects/index.vue"));
const assetsPage = defineAsyncComponent(() => import("./pages/assets/index.vue"));
const trumanMapPage = defineAsyncComponent(() => import("./pages/trumanMap/index.vue"));

const settingsVisible = ref(false);
const settingsDialog = ref<InstanceType<typeof settings>>();
provide("openSettingsPanel", (id: string) => settingsDialog.value?.openPanel(id));
const mobileConnectVisible = ref(false);
const sidebarCollapsed = ref(false);
const mobileNavOpen = ref(false);
const menuToggle = ref<HTMLButtonElement>();
function closeMobileNav() {
  if (!mobileNavOpen.value) return;
  mobileNavOpen.value = false;
  menuToggle.value?.focus();
}
const pageScroll = ref<ScrollbarInstance>();
const route = useRoute();
const homeSection = computed(() => {
  const section = route.query.section;
  if ((section === "assets" && currentUser.value?.role !== "user") || (section === "pluginMarket" && !publicWeb.value)) return section;
  return section === "projects" || section === "trumanMap" ? section : "home";
});
const activeSection = computed(() => route.meta.homeSection === "account" ? "account" : homeSection.value);
const visited = ref(new Set<string>());
watch(activeSection, section => visited.value.add(section), { immediate: true });
const homeSections = [
  { id: "home", label: "首页", icon: IconHome },
  { id: "projects", label: "项目", icon: IconFolder },
];
const mobileConnect = defineAsyncComponent(() => import("@/components/mobileConnect.vue"));
const pluginMarket = defineAsyncComponent(() => import("@/components/settings/panels/pluginMarket/index.vue"));
const router = useRouter();
const pageLifetime = new AbortController();
const creating = ref(false);
const opening = ref(false);
const relocationPicker = ref<InstanceType<typeof workspacePicker>>();
const preparingProject = ref(false);
const workspaceStore = useWorkspaceStore();

onUnmounted(() => {
  pageLifetime.abort();
  if (router.currentRoute.value.path !== "/workspace") workspaceStore.projectLoading = false;
});
watch([creating, opening], ([creating, opening]) => {
  if (creating || opening) {
    workspaceStore.projectLoadingDrawn = false;
    workspaceStore.projectLoading = true;
  } else if (router.currentRoute.value.path !== "/workspace") {
    workspaceStore.projectLoading = false;
  }
}, { flush: "sync" });
watch(activeSection, () => { closeMobileNav(); pageScroll.value?.setScrollTop(0); }, { flush: "post" });

function showSection(section: string) {
  closeMobileNav();
  void router.push({ path: "/home", query: section === "home" ? {} : { section } });
}

function openAccountCenter() {
  closeMobileNav();
  void router.push("/account");
}

async function enterWorkspace() {
  await waitForControlValue(() => workspaceStore.projectLoadingDrawn || undefined, pageLifetime.signal).catch(error => {
    if (!pageLifetime.signal.aborted) throw error;
  });
  if (pageLifetime.signal.aborted) return;
  if (!document.hidden) await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  if (pageLifetime.signal.aborted) return;
  await router.push("/workspace");
}

async function openProject(project: Pick<Project, "directory" | "name">) {
  if (preparingProject.value || creating.value || opening.value) return;
  opening.value = true;
  try {
    const directory = project.directory;
    try { await workspaceStore.openProject(directory); }
    catch (err) {
      if (!axios.isAxiosError(err) || err.response?.status !== 404) throw err;
      const reselect = await ElMessageBox.confirm(`项目“${project.name}”的文件夹不存在，是否重新选择文件夹？`, "工作目录不存在", {
        confirmButtonText: "重新选择", cancelButtonText: "取消", type: "warning",
      }).then(() => true, () => false);
      if (!reselect) return;
      const directory = await relocationPicker.value?.chooseDirectory();
      if (!directory) return;
      await workspaceStore.openProject(directory, project.directory);
    }
    await enterWorkspace();
  } catch (err) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(err)
      ? err.response?.data.message || "无法打开项目，请重试"
      : err instanceof Error ? err.message : "无法打开项目，请重试");
  } finally { opening.value = false; }
}

// 首页面板传入创作请求；项目面板不传，改为选择文件夹新建或打开。
async function createProject(request?: NonNullable<typeof workspaceStore.pendingAgentMessage>) {
  if (preparingProject.value || creating.value || opening.value) return;
  const path = request ? request.directory : await relocationPicker.value?.chooseDirectory();
  if (!path || preparingProject.value || creating.value || opening.value || pageLifetime.signal.aborted) return;
  preparingProject.value = true;
  try {
    const { directory, empty } = await useWorkspaceFiles(path).list("", pageLifetime.signal);
    if (request && !empty && workspaceStore.project?.directory !== directory && !workspaceStore.projectList.some(project => project.directory === directory)) {
      const confirmed = await ElMessageBox.confirm(`“${directory}”中已有文件。要将它用作工作目录并发送这条消息吗？`, "使用已有目录", {
        confirmButtonText: "使用并发送", cancelButtonText: "取消", type: "warning",
      }).then(() => true, () => false);
      if (!confirmed) return;
    }
    if (pageLifetime.signal.aborted) return;
    creating.value = true;
    if (empty) await useWorkspaceFiles(directory).writeJson("画布1.json", { toonflowCanvas: true, nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }, true);
    await workspaceStore.openProject(directory);
    if (request) {
      workspaceStore.pendingAgentMessage = { ...request, directory: workspaceStore.project!.directory };
    }
    await enterWorkspace();
  } catch (err) {
    if (pageLifetime.signal.aborted) return;
    ElMessage.error(axios.isAxiosError<{ message?: string }>(err)
      ? err.response?.data.message || "无法打开或创建项目，请重试"
      : err instanceof Error ? err.message : "无法打开或创建项目，请重试");
  } finally {
    preparingProject.value = false;
    creating.value = false;
  }
}
</script>

<style lang="scss" scoped>
.homeShell { display: flex; flex-direction: column; height: 100dvh; }
.home {
  --sidebarWidth: 240px;
  --sidebarMotion: 220ms;
  --sidebarFade: 140ms;
  position: relative;
  display: grid;
  grid-template-columns: var(--sidebarWidth) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  overflow: hidden;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);
  transition: grid-template-columns var(--sidebarMotion) ease;
  .mobileBar { display: none; }

  @media (prefers-reduced-motion: reduce) { transition: none; }

  &.sidebarCollapsed {
    --sidebarWidth: 72px;

    .homeSidebar {
      .sidebarHeader {
        .sidebarBrand {
          gap: 0;

          .brandName { max-width: 0; opacity: 0; }
        }

        .sidebarToggle { inset-inline-start: 9px; opacity: 0; }

        @media (min-width: 901px) {
          &:hover, &:has(.sidebarToggle:focus-visible) {
            .sidebarLogo { opacity: 0; }
            .sidebarToggle { opacity: 1; }
          }
        }

        // 触屏没有悬停，收起后直接显示展开按钮。
        @media (min-width: 901px) and (any-pointer: coarse) {
          .sidebarLogo { opacity: 0; }
          .sidebarToggle { opacity: 1; }
        }
      }

      .sidebarItem {
        gap: 0;
        padding-inline: 14px;

        .sidebarText { max-width: 0; opacity: 0; }
      }
    }
  }

  .homeSidebar {
    position: relative;
    grid-column: 1;
    grid-row: 1;
    min-height: 0;
    display: flex;
    flex: 0 0 var(--sidebarWidth);
    flex-direction: column;
    width: var(--sidebarWidth);
    padding: 20px 12px 16px;
    overflow-x: hidden;
    overflow-y: auto;
    border-inline-end: 1px solid var(--el-border-color-lighter);
    background: inherit;
    transition: flex-basis var(--sidebarMotion) ease, width var(--sidebarMotion) ease;

    .sidebarHeader {
      position: relative;
      display: flex;
      align-items: center;
      flex-shrink: 0;
      height: 30px;
      gap: 8px;
      margin-bottom: 24px;
      padding: 0 8px;

      .sidebarBrand {
        display: flex;
        align-items: center;
        min-width: 0;
        gap: 9px;
        overflow: hidden;
        transition: gap var(--sidebarMotion) ease;

        .sidebarLogo {
          flex-shrink: 0;
          width: 30px;
          height: 30px;
          transition: opacity var(--sidebarFade) ease;

          .dark & { filter: invert(1); }
        }

        .brandName {
          max-width: 150px;
          overflow: hidden;
          font-size: 20px;
          font-weight: 600;
          letter-spacing: -0.5px;
          white-space: nowrap;
          transition: max-width var(--sidebarMotion) ease, opacity var(--sidebarFade) ease;
        }
      }

      .sidebarToggle {
        position: absolute;
        top: 1px;
        inset-inline-start: calc(100% - 32px);
        display: grid;
        flex-shrink: 0;
        place-items: center;
        width: 28px;
        height: 28px;
        padding: 0;
        border: 0;
        border-radius: var(--ui-radius);
        background: transparent;
        color: var(--el-text-color-secondary);
        cursor: pointer;
        transition: inset-inline-start var(--sidebarMotion) ease, opacity var(--sidebarFade) ease;

        &:hover { background: var(--el-fill-color); color: var(--el-text-color-primary); }
        &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
        &:dir(rtl) svg { transform: scaleX(-1); }
      }
    }

    .sidebarItem {
      display: flex;
      align-items: center;
      flex-shrink: 0;
      min-height: 42px;
      width: 100%;
      gap: 10px;
      padding: 10px 12px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 14px;
      line-height: 1.5;
      text-align: start;
      text-decoration: none;
      cursor: pointer;
      transition: gap var(--sidebarMotion) ease, padding var(--sidebarMotion) ease;

      > svg { flex-shrink: 0; }
      .sidebarText {
        min-width: 0;
        max-width: 180px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        transition: max-width var(--sidebarMotion) ease, opacity var(--sidebarFade) ease;
      }

      &:hover:not(:disabled) { background: var(--el-fill-color); color: var(--el-text-color-primary); }
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
      &:disabled { cursor: wait; opacity: 0.6; }
      &.active { background: var(--el-fill-color-darker); color: var(--el-text-color-primary); font-weight: 500; }
    }

    .sidebarNav, .sidebarFooter { display: flex; flex-direction: column; gap: 4px; }
    .sidebarNav {
      min-height: 0;
      overflow-y: auto;
      .sidebarDivider { margin: 12px 8px; border: 0; border-top: 1px solid var(--el-border-color-lighter); }
    }
    .sidebarFooter {
      flex-shrink: 0;
      margin-top: auto;
      padding-top: 24px;

      .accountEntry {
        justify-content: center;
        padding: 8px;
        border: 1px solid var(--el-color-primary-light-7);
        background: var(--el-color-primary-light-9);
        color: var(--el-text-color-primary);

        .accountIcon {
          display: grid;
          flex: 0 0 28px;
          height: 28px;
          place-items: center;
          border-radius: var(--ui-radius);
          background: var(--el-color-primary);
          color: var(--el-color-white);
        }
        .sidebarText {
          flex: 1;
          strong, small { display: block; overflow: hidden; text-overflow: ellipsis; }
          small { color: var(--el-text-color-regular); font-size: 12px; font-weight: 400; }
        }
        &:hover:not(:disabled) { background: var(--el-color-primary-light-8); }
        &.active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-8); }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      --sidebarMotion: 0ms;
      --sidebarFade: 0ms;
    }
  }

  .pageScroll {
    grid-column: 2;
    grid-row: 1;
    position: relative;
    flex: 1;
    min-width: 0;
    height: 100%;

    :deep(.el-scrollbar__view) { min-height: 100%; }

    .pageBody {
      position: relative;
      min-height: 100%;

      .pageContent {
        padding: 24px clamp(20px, 4vw, 56px) 56px;

        .marketPage {
          max-width: 1280px;
          margin-inline: auto;

          h2 { margin: 0 0 16px; font-size: 22px; font-weight: 600; line-height: 1.5; }
          :deep(.marketToolbar) { position: static; background: transparent; }
          :deep(.ffmpegPanel .advancedSettings) {
            --el-collapse-header-bg-color: transparent;
            --el-collapse-content-bg-color: transparent;
          }
        }
      }
    }
  }

  .accountPane {
    position: relative;
    grid-column: 2;
    grid-row: 1;
    min-width: 0;
    overflow: auto;
    container-type: inline-size;
  }

  .assetsPanel {
    position: relative;
    grid-column: 2;
    grid-row: 1;
    padding: 24px clamp(20px, 4vw, 56px);
  }

  @media (max-width: 900px) {
    --sidebarWidth: 72px;

    .homeSidebar {
      .sidebarHeader {
        .sidebarBrand {
          gap: 0;

          .brandName { max-width: 0; opacity: 0; }
        }

        .sidebarToggle { display: none; }
      }

      .sidebarItem {
        gap: 0;
        padding-inline: 14px;

        .sidebarText { max-width: 0; opacity: 0; }
      }
    }
  }

  @media (max-width: 560px) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    .mobileBar {
      display: flex; grid-area: 1 / 1; align-items: center; justify-content: space-between; padding: 0 16px; border-bottom: 1px solid var(--el-border-color-light);
      button { min-height: 44px; border: 0; background: transparent; color: var(--el-color-primary); font: inherit; cursor: pointer; }
    }
    .homeSidebar { display: none; }
    &.mobileNavOpen .homeSidebar {
      display: flex; grid-area: 2 / 1; width: 100%; max-height: 58dvh; padding: 8px 16px; border: 0; border-bottom: 1px solid var(--el-border-color-light);
      .sidebarHeader, .sidebarDivider { display: none; }
      .sidebarNav { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .sidebarFooter { margin: 0; padding-top: 4px; }
      .sidebarItem { gap: 8px; .sidebarText { max-width: none; opacity: 1; } }
    }
    .pageScroll, .assetsPanel, .accountPane { grid-area: 3 / 1; }
    .pageScroll .pageBody .pageContent { padding: 24px 16px 40px; }
    .assetsPanel { padding: 16px; }
    .homeSidebar .sidebarItem { min-height: 44px; }
  }
}
</style>
