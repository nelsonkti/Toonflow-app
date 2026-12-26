<template>
  <section class="sottoBilling" aria-label="秀影账户" :aria-busy="loading">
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

    <el-tabs v-else :modelValue="activeSection" @update:modelValue="selectSection">
      <el-tab-pane label="账户总览" name="overview" lazy>
        <div v-if="activeSection === 'overview'" class="tabContent">
          <div class="accountStrip">
            <div class="accountIdentity"><span class="avatar" aria-hidden="true">{{ (session.user.displayName || session.user.username).slice(0, 1) || "S" }}</span><span><strong>{{ session.user.displayName || session.user.username }}</strong><small v-if="session.user.displayName && session.user.username !== session.user.displayName">{{ session.user.username }}</small></span></div>
            <div class="accountActions"><el-tag type="success" effect="light">已连接</el-tag><el-button text type="danger" size="small" @click="disconnect">断开</el-button></div>
          </div>

          <div class="keySummary">
            <div>
              <span class="balanceHeading">账户可用创作点<el-button text circle size="small" :icon="IconRefresh" :loading="loading" title="刷新账户余额" aria-label="刷新账户余额" @click="refresh()" /></span>
              <strong>{{ formatCreativePoints(session.account.quota) }}</strong>
            </div>
            <div><span>累计请求</span><strong>{{ formatNumber(session.account.requestCount) }}</strong></div>
            <div><span>可用模型</span><strong aria-live="polite">{{ catalogLoading ? '读取中' : catalogError ? '暂不可得' : catalogReady ? formatNumber(creativeModels.length) : '未读取' }}</strong></div>
          </div>
          <div class="sectionHeading catalogHeading">
            <h4>创作模型</h4>
            <el-button v-if="!catalogError" text :icon="IconRefresh" :loading="catalogLoading" @click="refreshCreativeCatalog">刷新目录</el-button>
            <p>参考价格以创作点显示，实际消耗以调用记录为准。</p>
          </div>
          <el-alert v-if="catalogError" class="catalogWarning" title="暂时无法读取模型目录" type="warning" :closable="false" showIcon>
            <el-button size="small" @click="refreshCreativeCatalog">重试</el-button>
            <details><summary>查看详情</summary>{{ catalogError }}</details>
          </el-alert>
          <el-skeleton v-if="catalogLoading && !creativeModels.length" :rows="3" animated />
          <section v-for="group in catalogReady ? modelGroups : []" :key="group.title" class="catalogGroup">
            <h4>{{ group.title }} <small>{{ group.items.length }}</small></h4>
            <div v-for="model in group.items" :key="model.id" class="catalogRow"><div><strong>{{ model.label }}</strong><small v-if="model.label !== model.id">{{ model.id }}</small></div><span>{{ modelPriceLabel(model) }}</span></div>
          </section>
          <el-empty v-if="catalogReady && !creativeModels.length" description="当前账户暂无可用创作模型" :imageSize="58" />
        </div>
      </el-tab-pane>
      <el-tab-pane v-for="shop in shops" :key="shop.name" :label="shop.label" :name="shop.name" lazy>
        <section v-if="activeSection === shop.name" class="tabContent">
          <div class="sectionHeading">
            <div><h4>{{ shop.label }}</h4><p>{{ shop.name === "addon" ? "在月付额度之外补充创作点，按包购买。" : "选择适合你的月度创作额度。" }}</p></div>
            <el-button text @click="selectSection('orders')">查看订单</el-button>
          </div>
          <el-skeleton v-if="loading && !loadedAt[shop.name]" :rows="3" animated />
          <template v-if="loadedAt[shop.name]">
            <div v-if="pendingOrder && canResume(pendingOrder)" class="pendingOrder">
              <strong>{{ pendingOrder.planTitle }} · 待支付</strong>
              <el-button type="primary" plain @click="openPayment(pendingOrder)">继续支付</el-button>
            </div>
            <div v-if="subscription" class="subscriptionSummary">
              <div v-if="shop.name === 'wallet'"><span>当前套餐</span><strong>{{ catalogs.wallet.find(plan => plan.id === subscription?.planId)?.title || "月付套餐" }}</strong></div>
              <div><span>{{ shop.name === "addon" ? "加量包剩余创作点" : "月付剩余创作点" }}</span><strong>{{ formatCreativePoints(shop.name === "addon" ? addonQuota : remainingQuota) }}</strong></div>
              <div><span>月付有效期至</span><strong>{{ formatTime(subscription.endTime) }}</strong></div>
            </div>
            <el-alert v-else-if="shop.name === 'addon'" type="info" :closable="false" title="需要有效的月付订阅才能购买加量包。"><el-button text @click="selectSection('wallet')">去选月付套餐</el-button></el-alert>
            <div v-if="catalogs[shop.name].length" class="planGrid">
              <article v-for="plan in catalogs[shop.name]" :key="plan.id" class="planCard" :class="{ recommended: plan.recommended }">
                <span v-if="plan.badgeText || plan.recommended" class="planBadge">{{ plan.badgeText || "推荐方案" }}</span>
                <div class="planTitle"><h4>{{ plan.title }}</h4><span>{{ plan.subtitle || plan.validity }}</span></div>
                <div class="planPrice"><small>{{ plan.currency === "CNY" ? "¥" : plan.currency }}</small><strong>{{ (plan.priceCents / 100).toFixed(2) }}</strong><span>{{ shop.name === "addon" ? "/包" : "/月" }}</span></div>
                <div v-if="plan.originalPriceCents > plan.priceCents" class="planOriginal">原价 {{ plan.currency === "CNY" ? "¥" : plan.currency }}{{ (plan.originalPriceCents / 100).toFixed(2) }}</div>
                <div class="planQuota">{{ formatCreativePoints(plan.quotaTotal) }} <span>{{ shop.name === "addon" ? "加量创作点" : "月度创作点" }}</span></div>
                <ul><li v-for="point in plan.sellingPoints" :key="point">{{ point }}</li><li v-if="plan.subtitle || !plan.sellingPoints.length">{{ plan.validity }}</li></ul>
                <el-button class="planButton" type="primary" :loading="processingPlan === plan.id" :disabled="loading || Boolean(processingPlan) || !plan.paymentProviders.length || !canPurchase(plan) || hasPendingPayment" @click="purchase(plan)">{{ !canPurchase(plan) ? (shop.name === "addon" ? "开通月付后可购" : "月付已生效") : !plan.paymentProviders.length ? "暂无支付方式" : hasPendingPayment ? "已有待支付订单" : `购买${shop.label}` }}</el-button>
              </article>
            </div>
            <el-empty v-else :description="`暂无可购买的${shop.label}`" :imageSize="70" />

          </template>
        </section>
      </el-tab-pane>
      <el-tab-pane label="订单记录" name="orders" lazy>
        <section v-if="activeSection === 'orders'" class="ordersSection">
          <div class="sectionHeading"><div><h4>订单记录</h4><p>查看月付套餐和加量包的支付结果。</p></div><el-button size="small" :loading="loading" @click="refresh()">刷新订单</el-button></div>
          <el-alert v-if="paymentFeedback" :type="paymentFeedback.type" :title="paymentFeedback.title" :description="paymentFeedback.message" :closable="false" />
          <el-skeleton v-if="loading && !loadedAt.orders" :rows="3" animated />
          <template v-if="loadedAt.orders">
            <div v-if="orders.length" class="orderCards">
              <article v-for="order in orders" :key="order.tradeNo">
                <div class="orderHeading"><strong>{{ order.planTitle }}</strong><b>{{ order.currency === 'CNY' ? '¥' : order.currency }}{{ order.money.toFixed(2) }}</b></div>
                <el-tag :type="orderTagType(order.status)" size="small">{{ orderStatusLabel(order.status) }}</el-tag>
                <orderActions v-if="order.status === 'pending'" :canResume="canResume(order)" :busy="loading || !!cancellingOrder" @resume="openPayment(order)" @query="refreshOrders(order.tradeNo)" @cancel="cancelPendingOrder(order.tradeNo)" />
                <details><summary>订单详情</summary><div>订单号：{{ order.tradeNo }}</div><div>下单时间：{{ formatDateTime(order.createTime) }}</div></details>
              </article>
            </div>
            <el-table v-if="orders.length" class="orderTable" :data="orders" rowKey="tradeNo" size="small" stripe>
              <el-table-column label="商品" minWidth="140"><template #default="{ row }">{{ row.planTitle }}<small class="orderKind">{{ row.product === "addon" ? "加量包" : "月付套餐" }}</small></template></el-table-column>
              <el-table-column prop="tradeNo" label="订单号" minWidth="160" showOverflowTooltip />
              <el-table-column label="金额" width="100"><template #default="{ row }">{{ row.currency === "CNY" ? "¥" : row.currency }}{{ row.money.toFixed(2) }}</template></el-table-column>
              <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag :type="orderTagType(row.status)" size="small">{{ orderStatusLabel(row.status) }}</el-tag></template></el-table-column>
              <el-table-column label="下单时间" minWidth="145"><template #default="{ row }">{{ formatDateTime(row.createTime) }}</template></el-table-column>
              <el-table-column label="操作" minWidth="170"><template #default="{ row }"><orderActions v-if="row.status === 'pending'" :canResume="canResume(row)" :busy="loading || !!cancellingOrder" @resume="openPayment(row)" @query="refreshOrders(row.tradeNo)" @cancel="cancelPendingOrder(row.tradeNo)" /><span v-else>—</span></template></el-table-column>
            </el-table>
            <el-empty v-else description="暂无订单记录" :imageSize="58" />
            <el-pagination v-if="orderTotal > orderPageSize" :currentPage="orderPage" :disabled="loading" class="usagePagination" layout="prev, pager, next" :pageSize="orderPageSize" :total="orderTotal" @update:currentPage="refresh" />
          </template>
        </section>
      </el-tab-pane>
      <el-tab-pane label="模型调用记录" name="usage" lazy>
        <section v-if="activeSection === 'usage'" class="usageSection">
          <div class="sectionHeading"><div><h4>模型调用记录</h4><p>按时间核对每次调用的模型、创作点与 Token 消耗。</p></div><el-button size="small" :loading="loading" @click="refresh()">刷新</el-button></div>
          <el-skeleton v-if="loading && !loadedAt.usage" :rows="4" animated />
          <template v-if="loadedAt.usage">
            <div v-if="usageSummary" class="usageSummary">
              <div><span>累计消耗创作点</span><strong>{{ formatCreativePoints(usageSummary.quota) }}</strong></div>
              <div><span>累计请求次数</span><strong>{{ formatNumber(usageSummary.requestCount) }}</strong></div>
              <div><span>输入 / 输出 Token</span><strong>{{ formatNumber(usageSummary.promptTokens) }} / {{ formatNumber(usageSummary.completionTokens) }}</strong></div>
            </div>
            <el-table v-if="usageItems.length" :data="usageItems" size="small" stripe>
              <el-table-column label="时间" minWidth="148"><template #default="scope">{{ formatDateTime(scope.row.createdAt) }}</template></el-table-column>
              <el-table-column prop="modelName" label="模型" minWidth="150" showOverflowTooltip />
              <el-table-column label="消耗创作点" width="110"><template #default="scope">{{ formatCreativePoints(scope.row.quota) }}</template></el-table-column>
              <el-table-column label="Token" width="120"><template #default="scope">{{ formatNumber(scope.row.promptTokens + scope.row.completionTokens) }}</template></el-table-column>
            </el-table>
            <el-empty v-else description="暂无模型调用记录" :imageSize="58" />
            <el-pagination v-if="usageTotal > usagePageSize" :currentPage="usagePage" :disabled="loading" class="usagePagination" layout="prev, pager, next" :pageSize="usagePageSize" :total="usageTotal" @update:currentPage="refresh" />
          </template>
        </section>
      </el-tab-pane>
    </el-tabs>
    <paymentCashier v-if="cashierOrder && session" :key="cashierOrder.tradeNo" :session="session" :order="cashierOrder"
      :points="formatCreativePoints(cashierOrder.quotaTotal)" :grant="grantState" :checking="checkingOrder" :queryError="queryError"
      :legacyPayment="cashierOrder.tradeNo === legacyPayment?.tradeNo ? legacyPayment : undefined"
      @close="closeCashier" @orders="viewOrders" @continueCreation="continueCreation" @query="refreshOrders()" />

  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessageBox } from "element-plus";
import { IconRefresh, IconQrcode } from "@tabler/icons-vue";
import { catalogError, catalogLoading, catalogReady, creativeModels, modelPriceLabel, refreshCreativeCatalog } from "@/stores/sottoCatalog";
import orderActions from "./orderActions.vue";
import paymentCashier from "./paymentCashier.vue";
import { cancelSottoOrder, createSottoOrder, getSottoAccount, getSottoOrder, getSottoPlans, getSottoBillingSummary, getSottoSession, getSottoUsage, getSottoUsageSummary, listSottoOrders, logoutSottoSession, pollSottoQrLogin, saveSottoSession, startSottoQrLogin, sottoQuotaPerCreativePoint, sottoSessionEvent, orderPageSize, usagePageSize, type AccountSection, type SottoPlan, type SottoPayment, type SottoOrder, type SottoSession, type SottoSubscription, type SottoUsageItem, type SottoUsageSummary } from "@/lib/sottoBilling";

const shops = [{ name: "wallet", label: "月付套餐" }, { name: "addon", label: "加量包" }] as const;
const props = defineProps<{ section?: AccountSection }>();
const router = useRouter();
const emit = defineEmits<{ loggedIn: []; selectSection: [section: AccountSection] }>();
const localSection = ref<AccountSection>("overview");
const activeSection = computed(() => props.section ?? localSection.value);
const loading = ref(false);
const loadedAt = ref({ overview: 0, wallet: 0, addon: 0, orders: 0, usage: 0 });
let sectionController = new AbortController();
let disposed = false;
const session = ref<SottoSession | null>(getSottoSession());
const catalogs = ref<{ wallet: SottoPlan[]; addon: SottoPlan[] }>({ wallet: [], addon: [] });
const addonQuota = ref(0);
const orderPage = ref(1);
const orderTotal = ref(0);
const cancellingOrder = ref("");
const subscription = ref<SottoSubscription | null>(null);
const orders = ref<SottoOrder[]>([]);
const modelGroups = computed(() => Object.entries({ text: "文生文 · 对话", image: "生图 · 画布", video: "生视频 · 画布" }).map(([type, title]) => ({ title, items: creativeModels.value.filter(model => model.type === type) })).filter(group => group.items.length));
const errorMessage = ref("");
const qrCodeUrl = ref("");
const qrLoading = ref(false);
const qrStatus = ref("waiting");
const processingPlan = ref<number | null>(null);
const pendingOrder = ref<SottoOrder | null>(null);
const cashierOrder = ref<SottoOrder | null>(null);
const legacyPayment = ref<SottoPayment>();
const hasPendingPayment = computed(() => !!pendingOrder.value && canResume(pendingOrder.value));
const grantState = ref<"syncing" | "confirmed" | "unavailable">("syncing");
const checkingOrder = ref(false);
const queryError = ref("");
const paymentFeedback = ref<{ type: "success" | "warning" | "error"; title: string; message: string } | null>(null);
const usageSummary = ref<SottoUsageSummary | null>(null);
const usageItems = ref<SottoUsageItem[]>([]);
const usageTotal = ref(0);
const usagePage = ref(1);
function selectSection(value: string | number) {
  if (value !== "overview" && value !== "wallet" && value !== "addon" && value !== "orders" && value !== "usage") return;
  if (props.section) emit("selectSection", value);
  else localSection.value = value;
}
let qrTimer: number | undefined;
let orderTimer: number | undefined;
let qrController: AbortController | undefined;
let qrCountdownTimer: number | undefined;

const remainingQuota = computed(() => Math.max(0, (subscription.value?.quotaTotal ?? 0) - (subscription.value?.quotaUsed ?? 0)));
function canPurchase(plan: SottoPlan) {
  const active = Boolean(subscription.value && subscription.value.endTime > Date.now() / 1000);
  return plan.product === "addon" ? active : !active;
}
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
function orderTagType(status: string) { return status === "success" ? "success" : status === "pending" ? "warning" : status === "failed" ? "danger" : "info"; }

function stopQrLogin() {
  window.clearTimeout(qrTimer);
  window.clearInterval(qrCountdownTimer);
  qrController?.abort();
  qrController = undefined;
  qrTimer = undefined;
  qrCountdownTimer = undefined;
  qrSecondsLeft.value = 0;
  qrLoading.value = false;
}

async function startLogin() {
  stopQrLogin();
  qrCodeUrl.value = "";
  qrStatus.value = "waiting";
  const controller = new AbortController();
  qrController = controller;
  qrLoading.value = true;
  errorMessage.value = "";
  try {
    const flow = await startSottoQrLogin(controller.signal);
    if (controller.signal.aborted || qrController !== controller) return;
    qrCodeUrl.value = flow.qrCodeUrl;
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
        await saveSottoSession(result.session);
        stopQrLogin();
        if (!session.value) session.value = result.session;
        if (disposed || session.value?.appAccessToken !== result.session.appAccessToken) return;
        emit("loggedIn");
        return;
      }
      if (result.status === "expired") {
        stopQrLogin();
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
  await logoutSottoSession(session.value);
}

async function refresh(page?: number) {
  const current = session.value;
  if (!current || loading.value) return;
  const section = activeSection.value;
  const { signal } = sectionController;
  loading.value = true;
  errorMessage.value = "";
  try {
    if (section === "overview") {
      const account = await getSottoAccount(current, signal);
      if (signal.aborted) return;
      if (JSON.stringify(current.account) !== JSON.stringify(account)) {
        current.account = account;
      }
    } else if (section === "usage") {
      const [summary, records] = await Promise.all([
        page === undefined ? getSottoUsageSummary(current, undefined, undefined, signal) : undefined,
        getSottoUsage(current, page ?? usagePage.value, signal),
      ]);
      if (signal.aborted) return;
      if (summary) usageSummary.value = summary;
      usageItems.value = records.items;
      usagePage.value = records.page;
      usageTotal.value = records.total;
    } else if (section === "orders") {
      const nextPage = page ?? orderPage.value;
      const result = await listSottoOrders(current, nextPage, signal);
      if (signal.aborted) return;
      orderPage.value = nextPage;
      orders.value = result.items;
      orderTotal.value = result.total;
      const tracked = result.items.find(order => order.tradeNo === pendingOrder.value?.tradeNo);
      if (tracked && tracked.status !== "pending") finishOrder(tracked);
      pendingOrder.value ??= result.items.find(order => order.status === "pending") ?? null;
      scheduleOrderPoll();
    } else {
      const [available, summary, recentOrders] = await Promise.all([
        getSottoPlans(current, section === "addon" ? "addon" : "monthly", signal), getSottoBillingSummary(current, signal), listSottoOrders(current, 1, signal),
      ]);
      if (signal.aborted) return;
      catalogs.value[section] = available;
      subscription.value = summary.subscription;
      addonQuota.value = summary.addonQuota;
      pendingOrder.value = recentOrders.items.find(order => order.status === "pending") ?? null;
    }
    loadedAt.value[section] = Date.now();
  } catch (error) {
    if (!signal.aborted) errorMessage.value = error instanceof Error ? error.message : "数据加载失败，请重试";
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}

function stopOrderPolling() {
  window.clearTimeout(orderTimer);
  orderTimer = undefined;
}
function orderToQuery(tradeNo?: string) {
  if (cashierOrder.value) return cashierOrder.value.status === "pending" ? cashierOrder.value : null;
  if (activeSection.value !== "orders") return null;
  const order = tradeNo ? orders.value.find(item => item.tradeNo === tradeNo) : pendingOrder.value;
  return order?.status === "pending" ? order : null;
}
function scheduleOrderPoll() {
  stopOrderPolling();
  if (disposed || document.hidden || checkingOrder.value || !orderToQuery()) return;
  orderTimer = window.setTimeout(() => void refreshOrders(), 3000);
}
async function syncBenefits(order: SottoOrder) {
  const current = session.value;
  if (!current) return;
  const { signal } = sectionController;
  grantState.value = "syncing";
  const [summary, account] = await Promise.allSettled([getSottoBillingSummary(current, signal), getSottoAccount(current, signal)]);
  if (signal.aborted || session.value !== current) return;
  if (account.status === "fulfilled") current.account = account.value;
  if (summary.status === "fulfilled") {
    subscription.value = summary.value.subscription;
    addonQuota.value = summary.value.addonQuota;
    const granted = order.product === "addon" ? summary.value.addonOrderIds.includes(order.id) : summary.value.subscriptionOrderId === order.id;
    if (cashierOrder.value?.tradeNo === order.tradeNo) grantState.value = granted ? "confirmed" : "unavailable";
  } else if (cashierOrder.value?.tradeNo === order.tradeNo) {
    grantState.value = "unavailable";
  }
}
function finishOrder(order: SottoOrder) {
  if (order.tradeNo === pendingOrder.value?.tradeNo) pendingOrder.value = null;
  if (order.tradeNo === legacyPayment.value?.tradeNo) legacyPayment.value = undefined;
  if (order.tradeNo === cashierOrder.value?.tradeNo) cashierOrder.value = { ...cashierOrder.value, status: order.status };
  if (order.status === "success") {
    for (const section of ["overview", "wallet", "addon"] as const) {
      if (section !== activeSection.value) loadedAt.value[section] = 0;
    }
    void syncBenefits(order);
    paymentFeedback.value = { type: "success", title: "支付已确认", message: order.product === "addon" ? "可在加量包页查看剩余创作点。" : "可在月付套餐页查看订阅权益。" };
    void refreshCreativeCatalog();
  } else {
    paymentFeedback.value = { type: order.status === "failed" ? "error" : "warning", title: `订单${orderStatusLabel(order.status)}`, message: "本次订单未开通新的权益。" };
  }
}
async function refreshOrders(tradeNo?: string) {
  const current = session.value;
  const pending = orderToQuery(tradeNo);
  if (!current || !pending || checkingOrder.value || disposed || document.hidden) return;
  if (loading.value || cancellingOrder.value) { scheduleOrderPoll(); return; }
  stopOrderPolling();
  const { signal } = sectionController;
  const isCurrent = () => !signal.aborted && orderToQuery(tradeNo)?.tradeNo === pending.tradeNo;
  checkingOrder.value = true;
  try {
    const latest = await getSottoOrder(current, pending.product, pending.tradeNo, signal);
    if (!isCurrent()) return;
    queryError.value = "";
    errorMessage.value = "";
    if (latest.status === "pending") {
      if (tradeNo) paymentFeedback.value = { type: "warning", title: "订单仍待支付", message: `订单 ${pending.tradeNo} 尚未收到支付确认，请勿重复付款。` };
      return;
    }
    orders.value = orders.value.map(order => order.tradeNo === latest.tradeNo ? { ...order, status: latest.status } : order);
    finishOrder(latest);
    if (activeSection.value === "orders") pendingOrder.value ??= orders.value.find(order => order.status === "pending") ?? null;
  } catch (error) {
    if (!isCurrent()) return;
    if (cashierOrder.value?.tradeNo === pending.tradeNo) queryError.value = "暂时无法确认付款，请勿重复支付。";
    else errorMessage.value = error instanceof Error ? error.message : "订单状态暂时不可用";
  } finally {
    if (!signal.aborted) { checkingOrder.value = false; scheduleOrderPoll(); }
  }
}
async function cancelPendingOrder(tradeNo: string) {
  const current = session.value;
  const pending = orders.value.find(order => order.tradeNo === tradeNo);
  if (!current || cancellingOrder.value || pending?.status !== "pending") return;
  try {
    await ElMessageBox.confirm(`确认取消「${pending.planTitle}」的待支付订单？`, "取消订单", { type: "warning", confirmButtonText: "确认取消", cancelButtonText: "保留订单" });
  } catch { return; }
  if (disposed || session.value !== current || activeSection.value !== "orders" || cancellingOrder.value) return;
  cancellingOrder.value = pending.tradeNo;
  try {
    const latest = await cancelSottoOrder(current, pending.product, pending.tradeNo);
    if (disposed || session.value !== current) return;
    orders.value = orders.value.map(order => order.tradeNo === latest.tradeNo ? { ...order, status: latest.status } : order);
    if (latest.status !== "pending") finishOrder(latest);
    pendingOrder.value ??= orders.value.find(order => order.status === "pending") ?? null;
    scheduleOrderPoll();
  } catch (error) {
    if (!disposed && session.value === current) errorMessage.value = error instanceof Error ? error.message : "取消订单失败";
  } finally { if (session.value === current) cancellingOrder.value = ""; }
}
async function purchase(plan: SottoPlan) {
  const current = session.value;
  const section = activeSection.value;
  if (!current || processingPlan.value || hasPendingPayment.value || loading.value || !canPurchase(plan)) return;
  const provider = plan.paymentProviders.find(item => /^epay:wxpay$/i.test(item))
    ?? plan.paymentProviders.find(item => /^epay:alipay$/i.test(item))
    ?? plan.paymentProviders.find(item => item.toLowerCase().startsWith("epay:")) ?? plan.paymentProviders[0];
  if (!provider) { errorMessage.value = "该商品暂未配置可用支付方式"; return; }
  processingPlan.value = plan.id;
  errorMessage.value = "";
  try {
    const nativeQr = /^epay:(wxpay|alipay)$/i.test(provider);
    const payment = await createSottoOrder(current, plan, provider, nativeQr ? "native_qr" : undefined);
    if (disposed || session.value !== current) return;
    orderPage.value = 1;
    loadedAt.value.orders = 0;
    const order = payment.order ?? await getSottoOrder(current, plan.product, payment.tradeNo);
    if (disposed || session.value !== current) return;
    if (!payment.order) {
      order.planTitle = plan.title;
      legacyPayment.value = payment;
    }
    paymentFeedback.value = null;
    if (order.status !== "pending") { finishOrder(order); return; }
    pendingOrder.value = order;
    if (activeSection.value === section) openPayment(order);
    else if (activeSection.value === "orders") void refresh();
  } catch (error) {
    if (!disposed && session.value === current) {
      loadedAt.value.orders = 0;
      errorMessage.value = `${error instanceof Error ? error.message : "创建订单失败"}。请先查看订单记录，再决定是否重新购买。`;
    }
  } finally { if (session.value === current) processingPlan.value = null; }
}
function canResume(order: unknown) {
  if (!order || typeof order !== "object") return false;
  const value = order as Partial<SottoOrder>;
  return value.status === "pending" && (value.canResume === true || value.tradeNo === legacyPayment.value?.tradeNo);
}
function openPayment(value: unknown) {
  if (!value || typeof value !== "object") return;
  const order = value as SottoOrder;
  if (!canResume(order) || cancellingOrder.value) return;
  queryError.value = "";
  pendingOrder.value = cashierOrder.value = order;
  void refreshOrders();
}
function closeCashier() {
  cashierOrder.value = null;
  scheduleOrderPoll();
}
function viewOrders() {
  closeCashier();
  selectSection("orders");
}
function continueCreation() {
  closeCashier();
  if (props.section) void router.push("/home");
}
function handleVisibilityChange() {
  if (document.hidden) stopOrderPolling();
  else void refreshOrders();
}
function syncSession() {
  const next = getSottoSession();
  const current = session.value;
  if (current && next && current.appAccessToken === next.appAccessToken && current.apiKey === next.apiKey) {
    current.account = next.account;
    current.user = next.user;
    current.expiresAt = next.expiresAt;
    return;
  }
  if (!current && !next) return;
  if (next && qrController) stopQrLogin();
  session.value = next;
  loadedAt.value = { overview: 0, wallet: 0, addon: 0, orders: 0, usage: 0 };
  catalogs.value = { wallet: [], addon: [] };
  addonQuota.value = 0;
  orderPage.value = 1;
  orderTotal.value = 0;
  cancellingOrder.value = "";
  subscription.value = null;
  orders.value = [];
  pendingOrder.value = null;
  legacyPayment.value = undefined;
  paymentFeedback.value = null;
  cashierOrder.value = null;
  processingPlan.value = null;
  usagePage.value = 1;
  usageSummary.value = null;
  usageItems.value = [];
  usageTotal.value = 0;
  if (!next) {
    qrCodeUrl.value = "";
  }
}
watch([activeSection, () => session.value?.appAccessToken, () => session.value?.apiKey], () => {
  sectionController.abort();
  sectionController = new AbortController();
  stopOrderPolling();
  cashierOrder.value = null;
  checkingOrder.value = false;
  errorMessage.value = "";
  loading.value = false;
  if (!session.value) { void startLogin(); return; }
  if (Date.now() - loadedAt.value[activeSection.value] >= 60000) void refresh();
  else if (activeSection.value === "orders" && pendingOrder.value) void refreshOrders();
}, { immediate: true });
onMounted(() => {
  window.addEventListener(sottoSessionEvent, syncSession);
  window.addEventListener("focus", handleVisibilityChange);
  window.addEventListener("online", handleVisibilityChange);
  document.addEventListener("visibilitychange", handleVisibilityChange);
});
onBeforeUnmount(() => {
  disposed = true;
  sectionController.abort();
  stopOrderPolling();
  stopQrLogin();
  window.removeEventListener("focus", handleVisibilityChange);
  window.removeEventListener("online", handleVisibilityChange);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener(sottoSessionEvent, syncSession);
});
</script>

<style lang="scss" scoped>
.catalogGroup {
  border: 1px solid var(--el-border-color-lighter); border-radius: 12px; overflow: hidden;
  h4 { margin: 0; padding: 10px 14px; background: var(--el-fill-color-light); }
  small { color: var(--el-text-color-secondary); font-weight: normal; }
  .catalogRow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-top: 1px solid var(--el-border-color-lighter); overflow-wrap: anywhere;
    small { display: block; } span { font-size: 12px; color: var(--el-text-color-regular); }
  }
}
.sottoBilling { display: grid; gap: 18px; min-width: 0; }
.tabContent { display: grid; gap: 16px; min-width: 0; }
.orderKind { display: block; color: var(--el-text-color-secondary); }
.balanceHeading { display: inline-flex; align-items: center; gap: 4px; }
.billingHeader, .sectionHeading, .accountStrip, .subscriptionSummary, .pendingOrder { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.billingKicker { color: var(--el-color-primary); font-size: 10px; font-weight: 800; letter-spacing: .16em; }.billingHeader h3 { margin: 7px 0 5px; font-size: 22px; }.billingHeader p, .sectionHeading p { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
.loginCard, .accountStrip, .subscriptionSummary, .pendingOrder { padding: 16px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-fill-color-extra-light); }.loginCard { display: grid; gap: 14px; justify-items: center; padding: clamp(18px, 4vw, 30px); background: linear-gradient(145deg, color-mix(in srgb, var(--el-color-primary) 8%, var(--el-bg-color)), var(--el-bg-color)); }.loginIntro { display: flex; align-items: center; align-self: stretch; gap: 12px; }.connectCopy, .accountIdentity, .accountActions, .pendingActions { display: flex; align-items: center; gap: 10px; }.connectIcon, .avatar { display: grid; place-items: center; flex: 0 0 auto; width: 42px; height: 42px; border-radius: 13px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 12%, transparent); }.loginIntro strong, .accountIdentity strong { display: block; color: var(--el-text-color-primary); font-size: 14px; }.loginIntro p, .accountIdentity small { display: block; margin: 4px 0 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.5; }.qrStage { display: grid; place-items: center; width: min(248px, 78vw); aspect-ratio: 1; padding: 10px; border: 1px solid var(--el-border-color-light); border-radius: 22px; background: #fff; box-shadow: 0 14px 38px color-mix(in srgb, var(--el-color-primary) 14%, transparent); }.qrStage img { width: 100%; height: 100%; object-fit: contain; border-radius: 12px; }.qrLoading { width: 34px; height: 34px; border: 3px solid color-mix(in srgb, var(--el-color-primary) 18%, transparent); border-top-color: var(--el-color-primary); border-radius: 50%; animation: qrSpin 1s linear infinite; }.qrStatus { display: grid; gap: 5px; text-align: center; }.qrStatus strong { color: var(--el-text-color-primary); font-size: 14px; }.qrStatus span, .qrActions span { color: var(--el-text-color-secondary); font-size: 11px; }.qrActions { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 10px; }.subscriptionSummary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto; }.subscriptionSummary div { display: grid; gap: 5px; min-width: 0; }.subscriptionSummary span { color: var(--el-text-color-secondary); font-size: 11px; }.subscriptionSummary strong { color: var(--el-text-color-primary); font-size: 15px; overflow-wrap: anywhere; }.planGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }.planCard { position: relative; display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 18px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-bg-color); }.planCard.recommended { border-color: color-mix(in srgb, var(--el-color-primary) 55%, var(--el-border-color-light)); box-shadow: 0 8px 24px color-mix(in srgb, var(--el-color-primary) 12%, transparent); }.planBadge { position: absolute; top: 12px; right: 12px; padding: 4px 7px; border-radius: 999px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 10%, transparent); font-size: 10px; }.planTitle h4, .modelSection h4, .ordersSection h4 { margin: 0; color: var(--el-text-color-primary); font-size: 15px; }.planTitle span { display: block; margin-top: 4px; color: var(--el-text-color-secondary); font-size: 11px; }.planPrice { display: flex; align-items: baseline; gap: 3px; color: var(--el-text-color-primary); }.planPrice small { font-size: 14px; }.planPrice strong { font-size: 30px; letter-spacing: -.04em; }.planPrice span, .planOriginal { color: var(--el-text-color-secondary); font-size: 11px; }.planOriginal { margin-top: -8px; text-decoration: line-through; }.planQuota { padding: 10px; border-radius: 10px; color: var(--el-color-primary); background: color-mix(in srgb, var(--el-color-primary) 9%, transparent); font-weight: 700; }.planQuota span { margin-left: 4px; color: var(--el-text-color-secondary); font-size: 11px; font-weight: 400; }.planCard ul { display: grid; gap: 6px; min-height: 42px; margin: 0; padding-left: 16px; color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.45; }.planButton { width: 100%; margin-top: auto; }.pendingOrder { font-size: 12px; }.pendingOrder strong, .pendingOrder span { display: block; }.pendingOrder span { margin-top: 4px; color: var(--el-text-color-secondary); font-family: ui-monospace, monospace; font-size: 10px; overflow-wrap: anywhere; }.modelSection, .ordersSection { display: grid; gap: 12px; padding-top: 4px; }.modelList { display: flex; flex-wrap: wrap; gap: 8px; }.modelList small { margin-left: 5px; opacity: .65; }.installButton { justify-self: start; }.ordersSection :deep(.el-table) { width: 100%; }.sectionHeading { align-items: flex-start; }
.keyConnect { border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); padding: 12px 16px; color: var(--el-text-color-secondary); font-size: 12px; }.keyConnect summary { cursor: pointer; color: var(--el-text-color-primary); font-weight: 600; }.keyForm { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; margin-top: 12px; }.keyConnect p { margin: 8px 0 0; font-size: 11px; }
@media (max-width: 700px) { .loginIntro, .billingHeader, .accountStrip, .pendingOrder { align-items: flex-start; flex-direction: column; }.subscriptionSummary { grid-template-columns: repeat(2, minmax(0, 1fr)); }.subscriptionSummary .el-button { grid-column: 1 / -1; justify-self: start; }.pendingActions { flex-wrap: wrap; }.planGrid { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .keyForm { grid-template-columns: 1fr; } }
.keySummary, .paymentFeedback { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; padding: 14px 16px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius-large); background: var(--el-bg-color); }.keySummary div { display: grid; gap: 4px; }.keySummary span, .paymentFeedback span { color: var(--el-text-color-secondary); font-size: 11px; }.keySummary strong { color: var(--el-text-color-primary); font-size: 14px; }.paymentFeedback { grid-template-columns: 1fr; }.paymentFeedback.success { border-color: color-mix(in srgb, var(--el-color-success) 45%, var(--el-border-color-light)); background: color-mix(in srgb, var(--el-color-success) 7%, var(--el-bg-color)); }.paymentFeedback.error { border-color: color-mix(in srgb, var(--el-color-danger) 45%, var(--el-border-color-light)); background: color-mix(in srgb, var(--el-color-danger) 7%, var(--el-bg-color)); }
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
.sottoBilling {
  container-type: inline-size;
  grid-template-columns: minmax(0, 1fr);
  --el-text-color-secondary: var(--el-text-color-regular);
  :deep(.el-tabs), .ordersSection, .usageSection { min-width: 0; }
  .ordersSection, .usageSection { grid-template-columns: minmax(0, 1fr); }
  .keySummary > div:first-child strong { font-size: 22px; }
  .catalogHeading {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    row-gap: 4px;
    h4 { margin: 0; }
    p { grid-column: 1 / -1; }
  }
  :deep(.el-tag) { color: color-mix(in srgb, var(--el-tag-text-color) 25%, var(--el-text-color-primary)); }
  .catalogWarning, .catalogWarning :deep(.el-alert__description) { color: var(--el-text-color-primary); }
  details { margin-top: 6px; overflow-wrap: anywhere; }
  summary { cursor: pointer; }
  .orderCards { display: none; }
  @container (max-width: 805px) {
    .orderTable { display: none; }
    .orderCards {
      display: grid; gap: 12px;
      article { min-width: 0; display: grid; justify-items: start; gap: 8px; padding: 14px; border: 1px solid var(--el-border-color-light); border-radius: var(--ui-radius); overflow-wrap: anywhere; }
      .orderHeading { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; width: 100%; }
      details { font-size: 13px; color: var(--el-text-color-regular); }
    }
  }
}
</style>
