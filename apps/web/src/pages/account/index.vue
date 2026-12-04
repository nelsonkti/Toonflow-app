<template>
  <main class="accountPage">
    <header>
      <h1>账户中心</h1>
      <p>查看创作点余额，购买月付套餐或加量包，也可以单独核对订单和模型调用记录。</p>
    </header>
    <sottoBillingPanel :section="section" @selectSection="next => router.push(`/account/${next}`)" />
  </main>
</template>

<script setup lang="ts">
import { useRouter } from "vue-router";
import type { AccountSection } from "@/lib/sottoBilling";
import sottoBillingPanel from "@/components/settings/panels/account/sottoBillingPanel.vue";

defineProps<{ section: AccountSection }>();
const router = useRouter();
</script>

<style lang="scss" scoped>
.accountPage {
  width: min(100%, 1120px);
  box-sizing: border-box;
  margin: 0 auto;
  padding: clamp(20px, 4vw, 48px);
  color: var(--el-text-color-primary);

  header {
    margin-bottom: 20px;
    h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); }
    p { margin: 8px 0 0; color: var(--el-text-color-regular); line-height: 1.5; }
  }
}
</style>
