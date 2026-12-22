<template>
  <el-dialog :modelValue="true" title="秀影收银台" width="min(574px, calc(100vw - 28px))" alignCenter appendToBody :closeOnClickModal="false" @close="emit('close')">
    <template #header><div class="cashierTitle"><icon-scan :size="21" />秀影收银台</div></template>
    <div class="cashier">
      <div class="cashierBody">
        <div class="orderSummary">
          <div class="product">
            <span class="productIcon"><icon-stack-2 :size="24" /></span>
            <div><h3>{{ order.planTitle }}</h3><span>{{ points }} {{ order.product === 'addon' ? '创作点' : '月度创作点' }}</span></div>
          </div>
          <div class="price">
            <span>{{ order.status === 'success' ? '实付金额' : '应付金额' }}</span>
            <strong><small>{{ order.currency === 'CNY' ? '¥' : order.currency }}</small>{{ order.money.toFixed(2) }}</strong>
          </div>
        </div>
        <div class="payStage" aria-live="polite">
          <template v-if="order.status === 'success'">
            <template v-if="grant === 'confirmed'">
              <icon-circle-check class="success" :size="46" />
              <h3>{{ order.product === 'addon' ? `${points} 创作点已到账` : '月付套餐已开通' }}</h3>
              <el-button type="primary" @click="emit('continueCreation')">继续创作</el-button>
            </template>
            <template v-else>
              <h3>支付已确认</h3>
              <p>{{ grant === 'syncing' ? '正在同步权益…' : '暂未查到对应权益，请勿重复付款。' }}</p>
              <el-button v-if="grant !== 'syncing'" @click="emit('orders')">查看订单</el-button>
            </template>
          </template>
          <template v-else-if="order.status !== 'pending'">
            <h3>{{ order.status === 'expired' ? '订单已过期' : order.status === 'cancelled' ? '订单已取消' : '支付未完成' }}</h3>
            <el-button @click="emit('orders')">查看订单</el-button>
          </template>
          <template v-else-if="confirming">
            <h3>正在确认支付结果</h3><p>无需重复付款，可稍后在订单记录中查看。</p>
          </template>
          <template v-else-if="legacyPayment">
            <p>{{ legacyPayment.paymentMode === 'wechat_jsapi' ? '请在微信内打开秀影完成支付。' : '此订单需要在支付页面完成付款。' }}</p>
            <el-button v-if="legacyPayment.paymentMode !== 'wechat_jsapi'" type="primary" @click="openLegacyPayment">打开支付页</el-button>
            <p v-if="codeError">{{ codeError }}</p>
          </template>
          <template v-else-if="codeLoading"><span class="loadingCode" />正在获取付款码…</template>
          <template v-else-if="codeError || !secondsLeft">
            <h3>{{ codeError || '二维码已失效' }}</h3>
            <p>如已扣款，请勿重复支付。</p>
            <el-button type="primary" @click="loadCode">{{ codeError ? '重试' : '刷新二维码' }}</el-button>
          </template>
          <template v-else>
            <strong class="method">
              <icon-brand-wechat v-if="order.paymentMethod === 'wxpay'" class="wechat" :size="22" />
              <icon-scan v-else :size="20" />{{ order.paymentMethod === 'wxpay' ? '微信' : '支付宝' }}扫码支付
            </strong>
            <div class="payCode" :aria-label="`${order.planTitle}付款二维码`" role="img">
              <q-r-code :value="qrCode" :size="164" type="svg" color="#111820" bgColor="#ffffff" />
            </div>
            <small aria-live="off">二维码将在 <b>{{ countdown }}</b> 后失效</small>
          </template>
        </div>
      </div>
      <div v-if="order.status === 'pending'" class="cashierHelp">
        <span role="status">{{ queryError || (showHelp ? '如已扣款，请勿重复付款。' : '付款后自动更新，无需手动确认') }}</span>
        <el-button v-if="showHelp || queryError" link type="primary" :loading="checking" @click="emit('query')">查询支付结果</el-button>
        <el-button v-else link type="primary" @click="showHelp = true">支付遇到问题？</el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { IconBrandWechat, IconCircleCheck, IconScan, IconStack2 } from "@tabler/icons-vue";
import { QRCode } from "tdesign-vue-next";
import { getSottoPaymentQr, submitSottoPaymentForm, type SottoOrder, type SottoPayment, type SottoSession } from "@/lib/sottoBilling";

const props = defineProps<{
  order: SottoOrder;
  session: SottoSession;
  points: string;
  legacyPayment?: SottoPayment;
  grant: "syncing" | "confirmed" | "unavailable";
  checking: boolean;
  queryError: string;
}>();
const emit = defineEmits<{ close: []; query: []; orders: []; continueCreation: [] }>();
const codeLoading = ref(false);
const codeError = ref("");
const confirming = ref(false);
const showHelp = ref(false);
const qrCode = ref("");
const secondsLeft = ref(0);
const countdown = computed(() => [Math.floor(secondsLeft.value / 60), secondsLeft.value % 60].map(value => String(value).padStart(2, "0")).join(":"));
const controller = new AbortController();
let timer: number | undefined;

function stopCode() {
  controller.abort();
  window.clearInterval(timer);
  qrCode.value = "";
}

async function loadCode() {
  if (codeLoading.value || controller.signal.aborted) return;
  codeLoading.value = true;
  codeError.value = "";
  try {
    const result = await getSottoPaymentQr(props.session, props.order.tradeNo, controller.signal);
    if (controller.signal.aborted) return;
    if (!result) {
      confirming.value = true;
      emit("query");
      return;
    }
    qrCode.value = result.code;
    const tick = () => {
      secondsLeft.value = Math.max(0, Math.ceil((result.expiresAt - Date.now()) / 1000));
      if (!secondsLeft.value) {
        window.clearInterval(timer);
        qrCode.value = "";
      }
    };
    timer = window.setInterval(tick, 1000);
    tick();
  } catch (error) {
    if (controller.signal.aborted) return;
    codeError.value = error instanceof Error && "status" in error ? error.message : "暂时无法获取付款码";
    emit("query");
  } finally {
    codeLoading.value = false;
  }
}

function openLegacyPayment() {
  if (!props.legacyPayment) return;
  try {
    submitSottoPaymentForm(props.legacyPayment);
    confirming.value = true;
  } catch {
    codeError.value = "无法打开支付页，请稍后再试";
  }
}

watch(() => props.order.status, status => {
  if (status !== "pending") stopCode();
  else if (!props.legacyPayment) void loadCode();
}, { immediate: true });
onBeforeUnmount(stopCode);
</script>

<style lang="scss" scoped>
.cashierTitle {
  display: flex; align-items: center; gap: 9px; color: var(--el-text-color-primary); font-size: 17px; font-weight: 600;
  svg { color: var(--el-color-primary); }
}
.cashier {
  container-type: inline-size;
  color: var(--el-text-color-primary);
  h3, p { margin: 0; overflow-wrap: anywhere; }
  h3 { font-size: 17px; line-height: 1.5; }
  .cashierBody {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); align-items: center; border-top: 1px solid var(--el-border-color-lighter); padding: 20px 0;
    .orderSummary {
      display: grid; gap: 22px; padding: 14px 12%; border-right: 1px solid var(--el-border-color-lighter);
      .product {
        display: flex; align-items: center; gap: 12px;
        span { font-size: 13px; color: var(--el-color-primary); }
        .productIcon { display: grid; place-items: center; width: 42px; height: 42px; flex: none; border-radius: 12px; background: var(--el-color-primary-light-9); }
      }
      .price {
        border-top: 1px dashed var(--el-border-color); padding-top: 20px;
        span { font-size: 13px; color: var(--el-text-color-regular); }
        strong { display: block; font-size: 38px; font-variant-numeric: tabular-nums; line-height: 1.35; overflow-wrap: anywhere; }
        small { margin-right: 4px; font-size: 22px; }
      }
    }
    .payStage {
      display: grid; justify-items: center; align-content: center; gap: 11px; min-height: 250px; padding: 0 10px; text-align: center;
      p, small { color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; }
      b { font-variant-numeric: tabular-nums; font-weight: 500; color: var(--el-text-color-primary); }
      .method { display: flex; align-items: center; gap: 7px; font-size: 15px; }
      .wechat { color: #09b957; }
      .success { color: var(--el-color-success); }
      .payCode { background: white; padding: 10px; border-radius: 12px; border: 1px solid var(--el-border-color-lighter); line-height: 0; }
      .loadingCode { width: 178px; height: 178px; border-radius: 12px; background: var(--el-fill-color-light); }
    }
  }
  .cashierHelp {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 14px 6px 0; border-top: 1px solid var(--el-border-color-lighter); color: var(--el-text-color-regular); font-size: 13px;
    span::before { display: inline-block; width: 7px; height: 7px; margin-right: 8px; border-radius: 50%; background: var(--el-color-primary); content: ""; }
  }
  @container (max-width: 465px) {
    .cashierBody {
      grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 14px 0;
      .orderSummary {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; border-right: 0; border-bottom: 1px solid var(--el-border-color-lighter); padding: 0 0 14px;
        .product .productIcon { display: none; }
        .price { padding: 0; border: 0; text-align: right; flex: none; strong { font-size: 25px; } small { font-size: 17px; } }
      }
    }
    .cashierHelp { justify-content: center; }
  }
}
</style>
