<template>
  <section class="sottoBilling" aria-label="秀影账户与月度套餐" :aria-busy="loading">
    <div class="billingHeader">
      <div>
        <span class="billingKicker">秀影 / MONTHLY ACCESS</span>
        <h3>秀影创作通行证</h3>
        <p>微信扫码即可进入秀影账户，登录后直接使用授权模型；月度套餐只负责额度、权益与订单。</p>
      </div>
      <el-button text :icon="IconRefresh" :loading="loading" @click="refresh">刷新</el-button>
    </div>

    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" showIcon>
      <el-button size="small" @click="session ? refresh() : startLogin()">重试</el-button>
    </el-alert>

    <template v-if="!session">
      <div class="loginCard">
        <div class="loginIntro">
          <span class="connectIcon"><icon-qrcode :size="22" /></span>
          <div>
            <strong>微信扫码登录秀影</strong>
            <p>登录成功后会自动拿到 API Key、同步模型，并继续完成套餐或支付操作。</p>
          </div>
        </div>
        <div class="qrStage">
          <img v-if="qrCodeUrl" :src="qrCodeUrl" alt="微信登录二维码" />
          <span v-else class="qrLoading" aria-label="正在生成二维码" />
        </div>
        <div class="qrStatus">
          <strong>{{ qrStatusText }}</strong>
          <span>请使用微信扫描二维码，扫码后停留在当前页面等待确认。</span>
          <small v-if="qrSecondsLeft > 0">二维码将在 {{ qrSecondsLeft }} 秒后失效</small>
        </div>
        <div class="qrActions">
          <el-button type="primary" :loading="qrLoading" @click="startLogin">{{ qrCodeUrl ? "刷新二维码" : "生成二维码" }}</el-button>
          <span>二维码有效期约 2 分钟，过期后可重新生成</span>
        </div>
      </div>
    </template>

    <template v-else>
      <div class="accountStrip">
        <div class="accountIdentity"><span class="avatar">{{ session.user.displayName.slice(0, 1) || "S" }}</span><span><strong>{{ session.user.displayName || session.user.username }}</strong><small>{{ session.user.username }}</small></span></div>
        <div class="accountActions"><el-tag type="success" effect="light">已连接</el-tag><el-button text type="danger" size="small" @click="disconnect">断开</el-button></div>
      </div>

      <div class="keySummary">
        <div><span>API Key 状态</span><strong>已连接</strong></div>
        <div><span>账户可用创作点</span><strong>{{ formatCreativePoints(Math.max(0, session.account.quota - session.account.usedQuota)) }}</strong></div>
        <div><span>累计请求</span><strong>{{ formatNumber(session.account.requestCount) }}</strong></div>
      </div>

      <section v-if="(props.section === 'usage' || !props.section)" class="usageSection">
        <div class="sectionHeading"><div><h4>消费明细</h4><p>仅展示秀影应用的模型调用记录，数据来自 new-api 服务端。</p></div><el-button size="small" :loading="usageLoading" @click="refreshUsage">刷新</el-button></div>
        <el-alert v-if="usageError" :title="usageError" type="info" :closable="false" showIcon />
        <template v-else>
          <div class="usageSummary">
            <div><span>累计消耗创作点</span><strong>{{ formatCreativePoints(usageSummary.quota) }}</strong></div>
            <div><span>累计请求次数</span><strong>{{ formatNumber(usageSummary.requestCount) }}</strong></div>
            <div><span>输入 / 输出 Token</span><strong>{{ formatNumber(usageSummary.promptTokens) }} / {{ formatNumber(usageSummary.completionTokens) }}</strong></div>
          </div>
          <el-table v-if="usageItems.length" :data="usageItems" size="small" stripe>
            <el-table-column label="时间" min-width="148"><template #default="scope">{{ formatDateTime(scope.row.createdAt) }}</template></el-table-column>
            <el-table-column prop="modelName" label="模型" min-width="150" showOverflowTooltip />
            <el-table-column label="消耗创作点" width="110"><template #default="scope">{{ formatCreativePoints(scope.row.quota) }}</template></el-table-column>
            <el-table-column label="Token" width="120"><template #default="scope">{{ formatNumber(scope.row.promptTokens + scope.row.completionTokens) }}</template></el-table-column>
          </el-table>
          <el-empty v-else description="暂无模型调用记录" :image-size="58" />
          <el-pagination v-if="usageTotal > usagePageSize" v-model:currentPage="usagePage" class="usagePagination" layout="prev, pager, next" :page-size="usagePageSize" :total="usageTotal" @update:currentPage="loadUsagePage" />
        </template>
      </section>

      <div v-if="props.section !== 'usage' && subscription" class="subscriptionSummary">
        <div><span>当前套餐</span><strong>{{ currentPlanTitle }}</strong></div>
        <div><span>套餐剩余创作点</span><strong>{{ formatCreativePoints(remainingQuota) }}</strong></div>
        <div><span>有效期至</span><strong>{{ formatTime(subscription.endTime) }}</strong></div>
        <el-button size="small" @click="() => installModels()">同步模型</el-button>
      </div>
      <el-alert v-else-if="props.section !== 'usage'" title="当前没有有效月度套餐，但登录返回的 API Key 仍可直接调用已授权模型；购买套餐后会获得对应额度和权益。" type="info" :closable="false" showIcon />

      <div v-if="(props.section === 'wallet' || !props.section) && plans.length" class="planGrid">
        <article v-for="plan in plans" :key="plan.id" class="planCard" :class="{ recommended: plan.recommended }">
          <span v-if="plan.badgeText || plan.recommended" class="planBadge">{{ plan.badgeText || "推荐方案" }}</span>
          <div class="planTitle"><h4>{{ plan.title }}</h4><span>{{ plan.subtitle || `${plan.durationMonths} 个月有效` }}</span></div>
          <div class="planPrice"><small>{{ plan.currency === "CNY" ? "¥" : plan.currency }}</small><strong>{{ (plan.priceCents / 100).toFixed(2) }}</strong><span>/月</span></div>
          <div v-if="plan.originalPriceCents > plan.priceCents" class="planOriginal">原价 {{ plan.currency === "CNY" ? "¥" : plan.currency }}{{ (plan.originalPriceCents / 100).toFixed(2) }}</div>
          <div class="planQuota">{{ formatCreativePoints(plan.quotaTotal) }} <span>月度创作点</span></div>
          <ul><li v-for="point in plan.sellingPoints" :key="point">{{ point }}</li><li v-if="!plan.sellingPoints.length">支持套餐内模型直接创作</li></ul>
          <el-button class="planButton" type="primary" :loading="processingPlan === plan.id" :disabled="Boolean(processingPlan) || Boolean(pendingOrder)" @click="purchase(plan)">{{ pendingOrder ? "已有待支付订单" : processingPlan === plan.id ? "创建订单中" : "购买月度套餐" }}</el-button>
        </article>
      </div>
      <el-empty v-else-if="props.section === 'wallet' || !props.section" description="暂未配置可购买的月度套餐，请稍后刷新" :image-size="70" />

      <div v-if="(props.section === 'wallet' || !props.section) && pendingOrder" class="pendingOrder">
        <div><strong>待支付订单</strong><span>{{ pendingOrder.planTitle }} · {{ pendingOrder.tradeNo }}</span></div>
        <div class="pendingActions"><el-tag type="warning">{{ orderStatusLabel(pendingOrder.status) }}</el-tag><el-button v-if="pendingPayment" size="small" type="primary" @click="openPayment">继续支付</el-button><el-button size="small" @click="cancelPendingOrder">取消订单</el-button><el-button size="small" @click="refreshOrders">刷新状态</el-button></div>
      </div>

      <div v-if="(props.section === 'wallet' || !props.section) && paymentFeedback" class="paymentFeedback" :class="paymentFeedback.type">
        <strong>{{ paymentFeedback.title }}</strong><span>{{ paymentFeedback.message }}</span>
      </div>

      <section v-if="(props.section === 'overview' || !props.section)" class="modelSection">
        <div class="sectionHeading"><div><h4>可用模型</h4><p>登录返回的 API Key 会直接用于模型请求，订阅接口只负责权益和订单状态。</p></div><el-button size="small" :loading="modelsLoading" @click="refreshModels">刷新</el-button></div>
        <div v-if="models.length" class="modelList"><el-tag v-for="model in models" :key="model.id" effect="plain">{{ model.name }}<small>API Key</small></el-tag></div>
        <el-empty v-else description="暂无可用模型，购买套餐或检查 Key 权限后重试" :image-size="64" />
        <el-button v-if="models.length" class="installButton" type="success" plain :loading="installing" @click="() => installModels()">同步到秀影模型供应商</el-button>
      </section>

      <section v-if="(props.section === 'wallet' || !props.section)" class="ordersSection"><div class="sectionHeading"><div><h4>月付订单</h4><p>支付结果以服务端订单查询和回调为准。</p></div><el-button size="small" @click="refreshOrders">刷新</el-button></div><el-table v-if="orders.length" :data="orders" size="small" stripe><el-table-column prop="planTitle" label="套餐" min-width="130" /><el-table-column label="金额" width="100"><template #default="scope">{{ scope.row.currency === "CNY" ? "¥" : scope.row.currency }}{{ scope.row.money.toFixed(2) }}</template></el-table-column><el-table-column label="状态" width="90"><template #default="scope"><el-tag :type="orderTagType(scope.row.status)" size="small">{{ orderStatusLabel(scope.row.status) }}</el-tag></template></el-table-column><el-table-column label="时间" min-width="150"><template #default="scope">{{ formatTime(scope.row.createTime) }}</template></el-table-column></el-table><el-empty v-else description="暂无月付订单" :image-size="58" /></section>
    </template>

    <el-dialog v-model="paymentQrVisible" title="完成支付" width="min(380px, calc(100vw - 32px))" alignCenter appendToBody destroyOnClose>
      <div class="paymentQrDialog">
        <p>支付页面已打开，请在支付页面扫码完成支付。返回秀影后，系统会以 new-api 服务端订单状态为准同步套餐权益。</p>
        <el-button v-if="pendingPayment?.paymentUrl" type="primary" @click="openPayment">重新打开支付页面</el-button>
        <el-button type="primary" :loading="loading" @click="refreshOrders">我已完成支付，刷新状态</el-button>
      </div>
    </el-dialog>

  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { IconRefresh, IconQrcode } from "@tabler/icons-vue";
import { invalidateNodeModels } from "@toonflow/nodes-scaffold/nodeAi";
import { saveSettings } from "@/stores/settings";
import { buildSottoProvider, cancelSottoOrder, createSottoOrder, getSottoAccount, getSottoModels, getSottoOrder, getSottoPlans, getSottoSelf, getSottoSession, getSottoUsage, getSottoUsageSummary, listSottoOrders, logoutSottoSession, pollSottoQrLogin, saveSottoSession, startSottoQrLogin, submitSottoPaymentForm, sottoQuotaPerCreativePoint, sottoSessionEvent, xiuyingProviderId, type SottoMonthlyPlan, type SottoModel, type SottoOrder, type SottoSession, type SottoSubscription, type SottoUsageItem, type SottoUsageSummary } from "@/lib/sottoBilling";

const props = defineProps<{ visible?: boolean; section?: "overview" | "wallet" | "usage" }>();
const emit = defineEmits<{ loggedIn: [] }>();
const loading = defineModel<boolean>("loading", { default: false });
const session = ref<SottoSession | null>(getSottoSession());
const plans = ref<SottoMonthlyPlan[]>([]);
const subscription = ref<SottoSubscription | null>(null);
const orders = ref<SottoOrder[]>([]);
const models = ref<SottoModel[]>([]);
const errorMessage = ref("");
const qrCodeUrl = ref("");
const qrLoading = ref(false);
const qrStatus = ref("waiting");
const processingPlan = ref<number | null>(null);
const pendingOrder = ref<SottoOrder | null>(null);
const pendingPayment = ref<Awaited<ReturnType<typeof createSottoOrder>> | null>(null);
const paymentQrVisible = ref(false);
const paymentFeedback = ref<{ type: "success" | "warning" | "error"; title: string; message: string } | null>(null);
const modelsLoading = ref(false);
const installing = ref(false);
const syncedApiKey = ref("");
const usageSummary = ref<SottoUsageSummary>({ requestCount: 0, quota: 0, promptTokens: 0, completionTokens: 0 });
const usageItems = ref<SottoUsageItem[]>([]);
const usageTotal = ref(0);
const usagePage = ref(1);
const usagePageSize = 20;
const usageLoading = ref(false);
const usageError = ref("");
  let qrTimer: number | undefined;
  let orderTimer: number | undefined;
  let qrController: AbortController | undefined;
  let qrCountdownTimer: number | undefined;

const remainingQuota = computed(() => Math.max(0, (subscription.value?.quotaTotal ?? 0) - (subscription.value?.quotaUsed ?? 0)));
const currentPlanTitle = computed(() => plans.value.find(plan => plan.id === subscription.value?.planId)?.title || "月度创作套餐");
  const qrStatusText = computed(() => ({ waiting: "等待扫码", scanned: "已扫码，请在微信中确认", expired: "二维码已过期", confirmed: "登录成功" })[qrStatus.value] || "等待扫码");
  const qrSecondsLeft = ref(0);

function formatNumber(value: number) { return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 }).format(Math.max(0, value)); }
function formatCreativePoints(value: number) {
  const points = Math.max(0, value) / sottoQuotaPerCreativePoint;
  return points > 0 && points < 0.01 ? "<0.01" : new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(points);
}
function formatTime(value: number) { return value > 0 ? new Date(value * 1000).toLocaleDateString("zh-CN") : "—"; }
function formatDateTime(value: number) { return value > 0 ? new Date(value * 1000).toLocaleString("zh-CN", { hour12: false }) : "—"; }
function orderStatusLabel(status: string) { return ({ pending: "待支付", success: "已完成", failed: "失败", expired: "已过期", cancelled: "已取消" }[status] || status); }
function orderTagType(status: string) { return status === "success" ? "success" : status === "pending" ? "warning" : "info"; }
  function clearTimers() {
    if (qrTimer) window.clearTimeout(qrTimer);
    if (orderTimer) window.clearInterval(orderTimer);
    if (qrCountdownTimer) window.clearInterval(qrCountdownTimer);
    qrController?.abort();
    qrTimer = undefined;
    orderTimer = undefined;
    qrCountdownTimer = undefined;
    qrSecondsLeft.value = 0;
  }

async function startLogin() {
  if (qrTimer) window.clearTimeout(qrTimer);
  if (qrCountdownTimer) window.clearInterval(qrCountdownTimer);
  qrController?.abort();
  const controller = new AbortController();
  qrController = controller;
  qrLoading.value = true;
  errorMessage.value = "";
  try {
    const flow = await startSottoQrLogin(controller.signal);
    if (controller.signal.aborted || qrController !== controller) return;
    qrCodeUrl.value = flow.qrCodeUrl;
    qrStatus.value = "waiting";
    qrSecondsLeft.value = Math.max(0, Math.ceil((flow.expiresAt - Date.now()) / 1000));
    qrCountdownTimer = window.setInterval(() => {
      qrSecondsLeft.value = Math.max(0, Math.ceil((flow.expiresAt - Date.now()) / 1000));
      if (qrSecondsLeft.value === 0) {
        if (qrCountdownTimer) window.clearInterval(qrCountdownTimer);
        qrCountdownTimer = undefined;
        qrStatus.value = "expired";
      }
    }, 1000);
    pollLogin(flow.flowId, flow.expiresAt, controller);
  } catch (error) {
    if (!controller.signal.aborted && qrController === controller) errorMessage.value = error instanceof Error ? error.message : "登录二维码加载失败";
  } finally {
    if (qrController === controller) qrLoading.value = false;
  }
}
function pollLogin(flowId: string, expiresAt: number, controller: AbortController) {
  if (qrTimer) window.clearTimeout(qrTimer);
  const run = async () => {
    if (controller.signal.aborted || qrController !== controller) return;
    if (Date.now() >= expiresAt) { qrStatus.value = "expired"; return; }
    try {
      const result = await pollSottoQrLogin(flowId, controller.signal);
      if (controller.signal.aborted || qrController !== controller) return;
      errorMessage.value = "";
      qrStatus.value = result.status;
      if (result.session) {
        if (qrTimer) window.clearTimeout(qrTimer);
        if (qrCountdownTimer) window.clearInterval(qrCountdownTimer);
        qrTimer = undefined;
        qrCountdownTimer = undefined;
        qrSecondsLeft.value = 0;
        session.value = result.session;
        emit("loggedIn");
        return;
      }
      if (result.status === "expired") {
        if (qrCountdownTimer) window.clearInterval(qrCountdownTimer);
        qrCountdownTimer = undefined;
        qrSecondsLeft.value = 0;
        qrStatus.value = "expired";
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (qrController !== controller) return;
      if (error instanceof Error && "status" in error && error.status === 429) {
        errorMessage.value = "请求较频繁，已自动降低轮询频率后重试";
        qrTimer = window.setTimeout(run, 5000);
        return;
      }
      errorMessage.value = error instanceof Error ? error.message : "登录状态查询失败";
      return;
    }
    qrTimer = window.setTimeout(run, 1800);
  };
  qrTimer = window.setTimeout(run, 1000);
}
async function disconnect() {
  clearTimers();
  const current = session.value;
  session.value = null;
  plans.value = [];
  subscription.value = null;
  orders.value = [];
  models.value = [];
  qrCodeUrl.value = "";
  syncedApiKey.value = "";
  paymentQrVisible.value = false;
  paymentFeedback.value = null;
  await logoutSottoSession(current).catch(() => saveSottoSession(null));
  try {
  await clearXiuyingProvider();
  } catch {
    // Disconnecting the Sotto session should still succeed when the local server is unavailable.
  }
}
async function refresh() {
  const current = session.value; if (!current) return;
  loading.value = true; errorMessage.value = "";
  try {
    const accountResult = await getSottoAccount(current).catch(() => null);
    if (accountResult && session.value === current) {
      current.account = accountResult;
      saveSottoSession(current);
    }
    await refreshModels();
    if (models.value.length && syncedApiKey.value !== current.apiKey) {
      await installModels(false);
      syncedApiKey.value = current.apiKey;
    }
    const [planResult, subscriptionResult, orderResult] = await Promise.allSettled([getSottoPlans(current), getSottoSelf(current), listSottoOrders(current)]);
    if (planResult.status === "fulfilled") plans.value = planResult.value;
    if (subscriptionResult.status === "fulfilled") subscription.value = subscriptionResult.value;
    if (orderResult.status === "fulfilled") {
      orders.value = orderResult.value;
      pendingOrder.value = orders.value.find(order => order.status === "pending") ?? null;
      if (pendingOrder.value) startOrderPolling(pendingOrder.value.tradeNo);
    }
    const rejected = [planResult, subscriptionResult, orderResult].find(result => result.status === "rejected");
    if (rejected?.status === "rejected" && !models.value.length) throw rejected.reason;
    await refreshUsage();
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : "账户数据加载失败"; }
  finally { loading.value = false; }
}
async function loadUsagePage(page: number) {
  if (!session.value) return;
  usageLoading.value = true;
  try {
    const result = await getSottoUsage(session.value, page, usagePageSize);
    usageItems.value = result.items;
    usageTotal.value = result.total;
    usagePage.value = result.page;
    usageError.value = "";
  } catch (error) {
    usageItems.value = [];
    usageTotal.value = 0;
    usageError.value = error instanceof Error ? error.message : "用量明细暂时不可用";
  } finally { usageLoading.value = false; }
}
async function refreshUsage() {
  if (!session.value) return;
  usageLoading.value = true;
  try {
    const [summary, page] = await Promise.all([getSottoUsageSummary(session.value), getSottoUsage(session.value, 1, usagePageSize)]);
    usageSummary.value = summary;
    usageItems.value = page.items;
    usageTotal.value = page.total;
    usagePage.value = page.page;
    usageError.value = "";
  } catch (error) {
    usageItems.value = [];
    usageTotal.value = 0;
    usageError.value = error instanceof Error ? error.message : "用量明细暂时不可用";
  } finally { usageLoading.value = false; }
}
async function refreshOrders() {
  if (!session.value) return;
  try {
    const previousTradeNo = pendingOrder.value?.tradeNo;
    orders.value = await listSottoOrders(session.value);
    const latestOrder = previousTradeNo ? orders.value.find(order => order.tradeNo === previousTradeNo) : undefined;
    pendingOrder.value = orders.value.find(order => order.status === "pending") ?? null;
    if (!pendingOrder.value && orderTimer) {
      window.clearInterval(orderTimer);
      orderTimer = undefined;
    }
    if (latestOrder && latestOrder.status !== "pending") {
      pendingPayment.value = null;
      paymentQrVisible.value = false;
      await refresh();
      if (latestOrder.status === "success") await installModels(false);
      if (latestOrder.status === "success") {
        paymentFeedback.value = { type: "success", title: "支付已确认，套餐已生效", message: "额度、有效期和可用模型已刷新，可以直接开始创作。" };
      } else {
        paymentFeedback.value = { type: latestOrder.status === "failed" ? "error" : "warning", title: `订单${orderStatusLabel(latestOrder.status)}`, message: "如需继续使用，请重新选择套餐并发起支付。" };
      }
    }
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : "订单加载失败"; }
}
async function cancelPendingOrder() {
  if (!session.value || !pendingOrder.value) return;
  try {
    await ElMessageBox.confirm("取消后可以重新选择其他月度套餐，已打开的支付页面将失效。", "取消待支付订单", { type: "warning", confirmButtonText: "确认取消", cancelButtonText: "保留订单" });
    await cancelSottoOrder(session.value, pendingOrder.value.tradeNo);
    if (orderTimer) {
      window.clearInterval(orderTimer);
      orderTimer = undefined;
    }
    pendingOrder.value = null;
    pendingPayment.value = null;
    await refreshOrders();
    paymentFeedback.value = { type: "warning", title: "订单已取消", message: "你可以重新选择月度套餐。" };
    ElMessage.success("订单已取消");
  } catch (error) {
    if (error !== "cancel") errorMessage.value = error instanceof Error ? error.message : "取消订单失败";
  }
}
function startOrderPolling(tradeNo: string) {
  if (orderTimer) window.clearInterval(orderTimer);
  let inFlight = false;
  const poll = async () => {
    if (!session.value || inFlight) return;
    inFlight = true;
    try {
      const order = await getSottoOrder(session.value, tradeNo);
      pendingOrder.value = order.status === "pending" ? order : null;
      if (order.status === "pending") return;
      window.clearInterval(orderTimer);
      orderTimer = undefined;
      pendingPayment.value = null;
      paymentQrVisible.value = false;
      await refresh();
      if (order.status === "success") {
        await installModels(false);
        paymentFeedback.value = { type: "success", title: "支付已确认，套餐已生效", message: "额度、有效期和可用模型已刷新，可以直接开始创作。" };
        ElMessage.success("月度套餐已生效，可直接调用可用模型");
      } else {
        paymentFeedback.value = { type: order.status === "failed" ? "error" : "warning", title: `订单${orderStatusLabel(order.status)}`, message: "如需继续使用，请重新选择套餐并发起支付。" };
      }
    } catch {
      // 单次轮询失败不打断用户，下一轮继续。
    } finally {
      inFlight = false;
    }
  };
  void poll();
  orderTimer = window.setInterval(() => void poll(), 4000);
}
async function purchase(plan: SottoMonthlyPlan) {
  if (!session.value) return;
  const provider = plan.paymentProviders.find(item => /^epay:wxpay$/i.test(item))
    ?? plan.paymentProviders.find(item => /^epay:alipay$/i.test(item))
    ?? plan.paymentProviders.find(item => item.toLowerCase().startsWith("epay:"))
    ?? plan.paymentProviders[0];
  if (!provider) { errorMessage.value = "该套餐暂未配置可用支付方式"; return; }
  try { await ElMessageBox.confirm(`确认购买「${plan.title}」？支付成功后将立即开通月度模型额度。`, "确认购买", { type: "info", confirmButtonText: "继续支付", cancelButtonText: "再想想" }); } catch { return; }
  processingPlan.value = plan.id; errorMessage.value = "";
  try { pendingPayment.value = await createSottoOrder(session.value, plan.id, provider); pendingOrder.value = { id: 0, tradeNo: pendingPayment.value.tradeNo, planTitle: plan.title, money: plan.priceCents / 100, currency: plan.currency, paymentMethod: provider, status: "pending", quotaTotal: plan.quotaTotal, createTime: Math.floor(Date.now() / 1000), completeTime: 0, subscriptionStartTime: 0, subscriptionEndTime: 0 }; paymentFeedback.value = { type: "warning", title: "等待支付", message: "完成支付后不要关闭页面，秀影会以服务端订单状态为准自动同步权益。" }; openPayment(); startOrderPolling(pendingPayment.value.tradeNo); }
  catch (error) { errorMessage.value = error instanceof Error ? error.message : "创建月付订单失败"; }
  finally { processingPlan.value = null; }
}
function openPayment() {
  if (!pendingPayment.value) return;
  if (pendingPayment.value.paymentMode === "wechat_jsapi") {
    paymentFeedback.value = { type: "warning", title: "请在微信内完成支付", message: "当前订单返回的是微信 JSAPI 支付参数，请在微信内打开秀影并继续支付。" };
    ElMessage.info("请在微信内打开秀影完成微信支付");
    return;
  }
  try { submitSottoPaymentForm(pendingPayment.value); paymentQrVisible.value = true; } catch (error) { errorMessage.value = error instanceof Error ? error.message : "无法打开支付页面"; }
}
function handleVisibilityChange() { if (!document.hidden && session.value) void refreshOrders(); }
async function refreshModels() { if (!session.value) return; modelsLoading.value = true; try { models.value = await getSottoModels(session.value); } catch (error) { errorMessage.value = error instanceof Error ? error.message : "模型列表加载失败"; } finally { modelsLoading.value = false; } }
function isXiuyingProvider(item: unknown): item is { id: string } {
  return Boolean(item && typeof item === "object" && "id" in item && typeof item.id === "string"
    && [xiuyingProviderId.toLowerCase(), "sottosubscription"].includes(item.id.toLowerCase()));
}
async function clearXiuyingProvider() {
  await saveSettings(settings => ({ customProviders: (Array.isArray(settings.customProviders) ? settings.customProviders : []).filter(item => !isXiuyingProvider(item)) }));
}
async function installModels(showMessage = true) {
  if (!session.value || !models.value.length) return;
  installing.value = true;
  try {
    const provider = buildSottoProvider(session.value, models.value);
    await saveSettings(settings => {
      const existing = Array.isArray(settings.customProviders) ? settings.customProviders : [];
      return { customProviders: [...existing.filter(item => !isXiuyingProvider(item)), provider] };
    });
    invalidateNodeModels("language");
    if (showMessage) ElMessage.success("已使用登录返回的 API Key 同步模型");
  } catch (error) {
    if (showMessage) ElMessage.error(error instanceof Error ? error.message : "模型同步失败");
    else throw error;
  } finally {
    installing.value = false;
  }
}

function syncSession() {
  const next = getSottoSession();
  if (!next) {
    clearTimers();
    session.value = null;
    plans.value = [];
    subscription.value = null;
    orders.value = [];
    models.value = [];
    pendingOrder.value = null;
    pendingPayment.value = null;
    paymentQrVisible.value = false;
    void clearXiuyingProvider().catch(() => {});
    return;
  }
  const current = session.value;
  if (current
    && current.appAccessToken === next.appAccessToken
    && current.apiKey === next.apiKey
    && current.expiresAt === next.expiresAt
    && current.apiKeyExpiresAt === next.apiKeyExpiresAt
    && JSON.stringify(current.account) === JSON.stringify(next.account)
    && JSON.stringify(current.models) === JSON.stringify(next.models)) return;
  session.value = next;
}

watch(session, value => { if (value) void refresh(); });
  void refresh();
onMounted(() => {
  if (!session.value) {
    void clearXiuyingProvider().catch(() => {});
    void startLogin();
  }
  document.addEventListener("visibilitychange", handleVisibilityChange);
});
window.addEventListener(sottoSessionEvent, syncSession);
onBeforeUnmount(() => { clearTimers(); document.removeEventListener("visibilitychange", handleVisibilityChange); window.removeEventListener(sottoSessionEvent, syncSession); });
defineExpose({ refresh });
</script>

<style lang="scss" scoped>
.sottoBilling { display: grid; gap: 18px; min-width: 0; }
.billingHeader, .sectionHeading, .accountStrip, .subscriptionSummary, .pendingOrder { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.billingKicker { color: var(--el-color-primary); font-size: 10px; font-weight: 800; letter-spacing: .16em; }.billingHeader h3 { margin: 7px 0 5px; font-size: 22px; }.billingHeader p, .sectionHeading p { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
.loginCard, .accountStrip, .subscriptionSummary, .pendingOrder { padding: 16px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-fill-color-extra-light); }.loginCard { display: grid; gap: 14px; justify-items: center; padding: clamp(18px, 4vw, 30px); background: linear-gradient(145deg, color-mix(in srgb, var(--el-color-primary) 8%, var(--el-bg-color)), var(--el-bg-color)); }.loginIntro { display: flex; align-items: center; align-self: stretch; gap: 12px; }.connectCopy, .accountIdentity, .accountActions, .pendingActions { display: flex; align-items: center; gap: 10px; }.connectIcon, .avatar { display: grid; place-items: center; flex: 0 0 auto; width: 42px; height: 42px; border-radius: 13px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 12%, transparent); }.loginIntro strong, .accountIdentity strong { display: block; color: var(--el-text-color-primary); font-size: 14px; }.loginIntro p, .accountIdentity small { display: block; margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.5; }.qrStage { display: grid; place-items: center; width: min(248px, 78vw); aspect-ratio: 1; padding: 10px; border: 1px solid var(--el-border-color-light); border-radius: 22px; background: #fff; box-shadow: 0 14px 38px color-mix(in srgb, var(--el-color-primary) 14%, transparent); }.qrStage img { width: 100%; height: 100%; object-fit: contain; border-radius: 12px; }.qrLoading { width: 34px; height: 34px; border: 3px solid color-mix(in srgb, var(--el-color-primary) 18%, transparent); border-top-color: var(--el-color-primary); border-radius: 50%; animation: qrSpin 1s linear infinite; }.qrStatus { display: grid; gap: 5px; text-align: center; }.qrStatus strong { color: var(--el-text-color-primary); font-size: 14px; }.qrStatus span, .qrActions span { color: var(--el-text-color-secondary); font-size: 11px; }.qrActions { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 10px; }.subscriptionSummary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; }.subscriptionSummary div { display: grid; gap: 5px; min-width: 0; }.subscriptionSummary span { color: var(--el-text-color-secondary); font-size: 11px; }.subscriptionSummary strong { color: var(--el-text-color-primary); font-size: 15px; overflow-wrap: anywhere; }.planGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }.planCard { position: relative; display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 18px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-bg-color); }.planCard.recommended { border-color: color-mix(in srgb, var(--el-color-primary) 55%, var(--el-border-color-light)); box-shadow: 0 8px 24px color-mix(in srgb, var(--el-color-primary) 12%, transparent); }.planBadge { position: absolute; top: 12px; right: 12px; padding: 4px 7px; border-radius: 999px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 10%, transparent); font-size: 10px; }.planTitle h4, .modelSection h4, .ordersSection h4 { margin: 0; color: var(--el-text-color-primary); font-size: 15px; }.planTitle span { display: block; margin-top: 4px; color: var(--el-text-color-secondary); font-size: 11px; }.planPrice { display: flex; align-items: baseline; gap: 3px; color: var(--el-text-color-primary); }.planPrice small { font-size: 14px; }.planPrice strong { font-size: 30px; letter-spacing: -.04em; }.planPrice span, .planOriginal { color: var(--el-text-color-secondary); font-size: 11px; }.planOriginal { margin-top: -8px; text-decoration: line-through; }.planQuota { padding: 10px; border-radius: 10px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 9%, transparent); font-weight: 700; }.planQuota span { margin-left: 4px; color: var(--el-text-color-secondary); font-size: 11px; font-weight: 400; }.planCard ul { display: grid; gap: 6px; min-height: 42px; margin: 0; padding-left: 16px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.45; }.planButton { width: 100%; margin-top: auto; }.pendingOrder { font-size: 12px; }.pendingOrder strong, .pendingOrder span { display: block; }.pendingOrder span { margin-top: 4px; color: var(--el-text-color-secondary); font-family: ui-monospace, monospace; font-size: 10px; overflow-wrap: anywhere; }.modelSection, .ordersSection { display: grid; gap: 12px; padding-top: 4px; }.modelList { display: flex; flex-wrap: wrap; gap: 8px; }.modelList small { margin-left: 5px; opacity: .65; }.installButton { justify-self: start; }.ordersSection :deep(.el-table) { width: 100%; }.sectionHeading { align-items: flex-start; }
.keyConnect { border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); padding: 12px 16px; color: var(--el-text-color-secondary); font-size: 12px; }.keyConnect summary { cursor: pointer; color: var(--el-text-color-primary); font-weight: 600; }.keyForm { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; margin-top: 12px; }.keyConnect p { margin: 8px 0 0; font-size: 11px; }
@media (max-width: 700px) { .loginIntro, .billingHeader, .accountStrip, .pendingOrder { align-items: flex-start; flex-direction: column; }.subscriptionSummary { grid-template-columns: repeat(2, minmax(0, 1fr)); }.subscriptionSummary .el-button { grid-column: 1 / -1; justify-self: start; }.pendingActions { flex-wrap: wrap; }.planGrid { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .keyForm { grid-template-columns: 1fr; } }
.keySummary, .paymentFeedback { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; padding: 14px 16px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-bg-color); }.keySummary div { display: grid; gap: 4px; }.keySummary span, .paymentFeedback span { color: var(--el-text-color-secondary); font-size: 11px; }.keySummary strong { color: var(--el-text-color-primary); font-size: 14px; }.paymentFeedback { grid-template-columns: 1fr; }.paymentFeedback.success { border-color: color-mix(in srgb, var(--el-color-success) 45%, var(--el-border-color-light)); background: color-mix(in srgb, var(--el-color-success) 7%, var(--el-bg-color)); }.paymentFeedback.error { border-color: color-mix(in srgb, var(--el-color-danger) 45%, var(--el-border-color-light)); background: color-mix(in srgb, var(--el-color-danger) 7%, var(--el-bg-color)); }.paymentQrDialog { display: grid; justify-items: center; gap: 14px; text-align: center; }.paymentQrDialog p { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
@media (max-width: 700px) { .keySummary { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.usageSection { display: grid; gap: 12px; padding-top: 4px; }
.usageSection :deep(.el-table) { width: 100%; }
.usageSummary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.usageSummary div { display: grid; gap: 4px; padding: 12px; border: 1px solid var(--el-border-color-light); border-radius: 12px; background: var(--el-bg-color); }
.usageSummary span { color: var(--el-text-color-secondary); font-size: 11px; }
.usageSummary strong { color: var(--el-text-color-primary); font-size: 14px; overflow-wrap: anywhere; }
.usagePagination { justify-self: end; }
@media (max-width: 700px) { .usageSummary { grid-template-columns: 1fr; }.usagePagination { justify-self: stretch; justify-content: center; } }
.qrStatus small { color: var(--el-color-primary); font-variant-numeric: tabular-nums; }
</style>
