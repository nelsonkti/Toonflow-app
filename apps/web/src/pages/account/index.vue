<template>
  <main class="accountPage">
    <header class="accountHeader">
      <button class="brandButton" type="button" aria-label="返回首页" @click="goHome">
        <span class="brandMark"><img :src="logoUrl" alt="" /></span>
        <span class="brandCopy">
          <strong>秀影</strong>
          <small>AI 创作工作台 · XiuYing</small>
        </span>
      </button>
      <div class="headerActions">
        <span class="secureLabel"><icon-shield-check :size="16" aria-hidden="true" /> 安全账户中心</span>
        <el-button type="primary" plain @click="goHome">返回工作台</el-button>
      </div>
    </header>

    <section class="accountHero">
      <div class="heroCopy">
        <span class="eyebrow">秀影 / ACCOUNT</span>
        <h1>把创作资源，留给真正重要的镜头。</h1>
        <p>在一个清晰的空间里管理账号、月度套餐、支付和每一次 AI 创作消耗。</p>
        <div class="heroMeta">
          <span><icon-sparkles :size="15" aria-hidden="true" /> 生成任务实时同步</span>
          <span><icon-lock :size="15" aria-hidden="true" /> 支付结果以服务端为准</span>
        </div>
      </div>
      <div class="heroOrb" aria-hidden="true">
        <span class="orbRing ringOne" />
        <span class="orbRing ringTwo" />
        <span class="orbCore"><img :src="logoUrl" alt="" /></span>
        <span class="orbLabel labelTop">CREATE</span>
        <span class="orbLabel labelBottom">CREDITS</span>
      </div>
    </section>

    <section class="accountLayout">
      <aside class="accountNav" aria-label="账户中心导航">
        <div class="navIntro">
          <span class="navKicker">管理中心</span>
          <strong>账户与商业化</strong>
          <p>从月度额度到消费明细，随时掌握创作预算。</p>
        </div>
        <button v-for="item in accountSections" :key="item.value" class="navItem" :class="{ active: activeSection === item.value }" type="button" @click="selectSection(item.value)">
          <component :is="item.icon" :size="18" aria-hidden="true" />
          <span><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span>
          <icon-chevron-right :size="16" aria-hidden="true" />
        </button>
        <div class="navNote">
          <icon-info-circle :size="17" aria-hidden="true" />
          <span>套餐开通后直接获得模型调用权限，支付结果以服务端订单为准。</span>
        </div>
      </aside>

      <section class="accountContent" aria-label="账户详情">
        <div class="contentHeading">
          <div>
            <span class="sectionKicker">{{ activeSectionMeta.kicker }}</span>
            <h2>{{ activeSectionMeta.title }}</h2>
            <p>{{ activeSectionMeta.detail }}</p>
          </div>
          <span class="statusPill"><span class="statusDot" /> 数据实时同步</span>
        </div>
        <div ref="accountPanelShell" class="accountPanelShell">
          <sottoBillingPanel :visible="true" />
        </div>
      </section>
    </section>

    <footer class="accountFooter">
      <span>© {{ new Date().getFullYear() }} 秀影</span>
      <span>创作、预算与结果，都应该清清楚楚。</span>
    </footer>
  </main>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref } from "vue";
import { useRouter } from "vue-router";
import { IconChartBar, IconChevronRight, IconCreditCard, IconFileInvoice, IconInfoCircle, IconLock, IconShieldCheck, IconSparkles } from "@tabler/icons-vue";
import logoUrl from "@toonflow/assets/logo.svg";

const sottoBillingPanel = defineAsyncComponent(() => import("@/components/settings/panels/account/sottoBillingPanel.vue"));
const router = useRouter();
const activeSection = ref("overview");
const accountPanelShell = ref<HTMLElement>();
const accountSections = [
  { value: "overview", label: "账户总览", description: "连接状态与用量概览", kicker: "OVERVIEW", title: "你的创作预算，总有迹可循", detail: "查看扫码登录状态、Key 额度、请求次数与可用模型。", icon: IconChartBar },
  { value: "wallet", label: "月度套餐", description: "套餐、支付与订单", kicker: "MONTHLY ACCESS", title: "为下一段故事开通模型额度", detail: "购买月度套餐后直接调用可用模型，支付状态会自动同步。", icon: IconCreditCard },
  { value: "usage", label: "消费明细", description: "查看模型调用记录", kicker: "USAGE", title: "每一次调用都清清楚楚", detail: "按时间查看模型、创作点和 Token 消耗，数据来自 new-api 服务端。", icon: IconFileInvoice },
];
const activeSectionMeta = computed(() => accountSections.find(item => item.value === activeSection.value) ?? accountSections[0]!);

function selectSection(value: string) {
  activeSection.value = value;
  void nextTick(() => accountPanelShell.value?.querySelector(value === "wallet" ? ".planGrid" : value === "usage" ? ".usageSection" : ".keySummary")?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

function goHome() {
  void router.push("/home");
}
</script>
<style lang="scss" scoped>
.accountPage {
  color-scheme: light;
  --el-bg-color: #ffffff;
  --el-bg-color-page: #f6f7fb;
  --el-bg-color-overlay: #ffffff;
  --el-fill-color: #f1f3f8;
  --el-fill-color-light: #f5f6fb;
  --el-fill-color-lighter: #f8f9fc;
  --el-fill-color-extra-light: #fbfcfe;
  --el-fill-color-dark: #e8ebf3;
  --el-fill-color-darker: #dfe3ed;
  --el-text-color-primary: #172033;
  --el-text-color-regular: #3e4a63;
  --el-text-color-secondary: #74809a;
  --el-text-color-placeholder: #9ba4b5;
  --el-border-color: #e3e7f0;
  --el-border-color-light: #e9ecf3;
  --el-border-color-lighter: #f0f2f7;
  --el-table-tr-bg-color: #ffffff;
  --el-table-header-bg-color: #f7f8fc;
  --el-table-row-hover-bg-color: #f3f5ff;
  --el-table-current-row-bg-color: #f0f2ff;
  --el-table-text-color: #3e4a63;
  --el-table-header-text-color: #5d6880;
  --el-table-border-color: #e8ebf2;
  --el-color-primary: #5a61d8;
  --el-color-primary-light-3: #858be6;
  --el-color-primary-light-5: #aeb2ef;
  --el-color-primary-light-7: #d1d3f7;
  --el-color-primary-light-9: #f0f1fd;
  --el-color-primary-dark-2: #474db5;
  --accountInk: #172033;
  --accountMuted: #6f7890;
  --accountLine: rgba(23, 32, 51, 0.11);
  --accountAccent: #5b5ce2;
  --accountAccentDark: #3c3ea7;
  min-height: 100dvh;
  padding: 0 clamp(18px, 4vw, 64px) 32px;
  color: var(--accountInk);
  background: #f6f7fb;
  background-image: radial-gradient(circle at 82% 5%, rgba(112, 118, 226, 0.12), transparent 28rem), linear-gradient(135deg, #ffffff 0%, #f3f5fa 100%);
}

.accountHeader, .accountFooter { display: flex; align-items: center; justify-content: space-between; gap: 20px; max-width: 1280px; margin: 0 auto; }
.accountHeader { min-height: 82px; }
.brandButton { display: inline-flex; align-items: center; gap: 12px; padding: 0; border: 0; color: inherit; background: none; cursor: pointer; text-align: left; }
.brandMark { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; background: var(--accountInk); box-shadow: 0 8px 20px rgba(23, 32, 51, .14); }
.brandMark img { width: 25px; height: 25px; filter: invert(1); }
.brandCopy { display: grid; gap: 2px; }
.brandCopy strong { font-size: 17px; letter-spacing: -.03em; }
.brandCopy small { color: var(--accountMuted); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; }
.headerActions { display: flex; align-items: center; gap: 18px; }
.secureLabel { display: inline-flex; align-items: center; gap: 6px; color: var(--accountMuted); font-size: 12px; }

.accountHero { display: flex; justify-content: space-between; align-items: center; gap: 48px; max-width: 1280px; min-height: 280px; margin: 0 auto; padding: 44px 0 34px; }
.heroCopy { max-width: 640px; }
.eyebrow, .sectionKicker, .navKicker { color: var(--accountAccent); font-size: 11px; font-weight: 800; letter-spacing: .16em; }
.heroCopy h1 { max-width: 650px; margin: 14px 0 14px; font-size: clamp(32px, 4.2vw, 60px); line-height: 1.03; letter-spacing: -.055em; }
.heroCopy p { max-width: 560px; margin: 0; color: var(--accountMuted); font-size: 16px; line-height: 1.7; }
.heroMeta { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 24px; color: var(--accountMuted); font-size: 12px; }
.heroMeta span { display: inline-flex; align-items: center; gap: 6px; }
.heroOrb { position: relative; width: 210px; height: 210px; flex: 0 0 auto; }
.orbRing { position: absolute; inset: 11%; border: 1px solid rgba(91, 92, 226, .25); border-radius: 50%; transform: rotate(-25deg); }
.ringOne { transform: rotate(25deg) scaleX(.55); }
.ringTwo { inset: 2%; border-color: rgba(91, 92, 226, .13); transform: rotate(-25deg) scaleX(.55); }
.orbCore { position: absolute; inset: 28%; display: grid; place-items: center; border-radius: 50%; background: linear-gradient(145deg, var(--accountAccent), #a79aff); box-shadow: 0 20px 48px rgba(91, 92, 226, .3); }
.orbCore img { width: 52px; height: 52px; filter: invert(1); }
.orbLabel { position: absolute; color: var(--accountAccentDark); font-size: 10px; font-weight: 800; letter-spacing: .16em; }
.labelTop { top: 10px; right: 18px; }.labelBottom { bottom: 18px; left: 10px; }

.accountLayout { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 28px; max-width: 1280px; margin: 0 auto; }
.accountNav, .accountContent { min-width: 0; border: 1px solid var(--accountLine); border-radius: 22px; background: rgba(255, 255, 255, .9); box-shadow: 0 14px 50px rgba(41, 50, 89, .06); backdrop-filter: blur(14px); }
.accountNav { display: flex; flex-direction: column; gap: 8px; padding: 18px; }
.navIntro { padding: 12px 10px 18px; border-bottom: 1px solid var(--accountLine); }.navIntro strong { display: block; margin-top: 7px; font-size: 16px; }.navIntro p { margin: 8px 0 0; color: var(--accountMuted); font-size: 12px; line-height: 1.6; }
.navItem { display: grid; grid-template-columns: 24px minmax(0, 1fr) 16px; align-items: center; gap: 10px; width: 100%; padding: 12px 10px; border: 1px solid transparent; border-radius: 14px; color: var(--accountMuted); background: transparent; text-align: left; cursor: pointer; transition: .18s ease; }.navItem:hover { color: var(--accountInk); background: rgba(91, 92, 226, .06); }.navItem.active { color: var(--accountAccentDark); border-color: rgba(91, 92, 226, .2); background: rgba(91, 92, 226, .1); }.navItem span { display: grid; gap: 3px; min-width: 0; }.navItem strong { color: inherit; font-size: 13px; }.navItem small { overflow: hidden; color: var(--accountMuted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }.navItem > svg:last-child { opacity: .55; }
.navNote { display: flex; gap: 8px; margin-top: auto; padding: 12px 10px 4px; color: var(--accountMuted); font-size: 11px; line-height: 1.55; }
.accountContent { padding: clamp(18px, 3vw, 34px); }.contentHeading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 24px; }.contentHeading h2 { margin: 8px 0 7px; font-size: clamp(22px, 3vw, 32px); letter-spacing: -.04em; }.contentHeading p { margin: 0; color: var(--accountMuted); font-size: 13px; line-height: 1.6; }.statusPill { display: inline-flex; align-items: center; gap: 7px; flex: 0 0 auto; padding: 7px 10px; border-radius: 999px; color: #3b8062; background: #eaf8f1; font-size: 11px; }.statusDot { width: 6px; height: 6px; border-radius: 50%; background: #36aa76; }
.accountPanelShell { min-width: 0; padding: 6px; border: 1px solid var(--accountLine); border-radius: 18px; background: rgba(255,255,255,.78); }.accountPanelShell :deep(.accountPanel) { padding: 4px; }.accountPanelShell :deep(.profileCard), .accountPanelShell :deep(.summaryCard), .accountPanelShell :deep(.usageCard), .accountPanelShell :deep(.trendCard), .accountPanelShell :deep(.balanceCard), .accountPanelShell :deep(.rechargeSection) { border-color: var(--accountLine); }.accountPanelShell :deep(.accountTabs) { gap: 18px; }.accountPanelShell :deep(.tabSwitch) { max-width: 100%; }.accountPanelShell :deep(.planCard.selected) { border-color: var(--accountAccent); box-shadow: 0 0 0 2px rgba(91, 92, 226, .12); }
.accountPanelShell :deep(.el-table) { --el-table-tr-bg-color: #ffffff; --el-table-header-bg-color: #f7f8fc; --el-table-row-hover-bg-color: #f3f5ff; --el-table-current-row-bg-color: #f0f2ff; --el-table-text-color: #3e4a63; --el-table-header-text-color: #5d6880; --el-table-border-color: #e8ebf2; }
.accountFooter { padding-top: 22px; color: var(--accountMuted); font-size: 11px; }

@media (max-width: 840px) { .accountHero { min-height: 0; padding-top: 30px; }.heroOrb { width: 150px; height: 150px; }.orbCore img { width: 38px; height: 38px; }.accountLayout { grid-template-columns: 1fr; }.accountNav { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }.navIntro, .navNote { grid-column: 1 / -1; }.navNote { margin-top: 4px; } }
@media (max-width: 600px) { .accountPage { padding-inline: 14px; }.accountHeader { min-height: 70px; }.secureLabel { display: none; }.headerActions .el-button { padding-inline: 12px; }.accountHero { display: block; padding: 30px 0 22px; }.heroCopy h1 { font-size: 36px; }.heroCopy p { font-size: 14px; }.heroMeta { gap: 9px; }.heroOrb { display: none; }.accountNav { grid-template-columns: 1fr; padding: 12px; border-radius: 18px; }.accountContent { padding: 16px 12px; border-radius: 18px; }.contentHeading { display: block; }.statusPill { margin-top: 14px; }.accountFooter { display: grid; gap: 6px; } }
</style>
