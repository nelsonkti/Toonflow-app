<template>
  <div class="orderActions">
    <small v-if="!canResume">此处无法恢复付款入口，请先查询支付结果。</small>
    <el-button v-if="canResume" link type="primary" :disabled="busy" @click="emit('resume')">继续支付</el-button>
    <el-button link type="primary" :disabled="busy" @click="emit('query')">查询支付结果</el-button>
    <el-button link :disabled="busy" @click="emit('cancel')">取消订单</el-button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ canResume: boolean; busy: boolean }>();
const emit = defineEmits<{ resume: []; query: []; cancel: [] }>();
</script>

<style lang="scss" scoped>
.orderActions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
  small { flex-basis: 100%; color: var(--el-text-color-regular); }
  .el-button { margin: 0; min-height: 28px; }
}
</style>
