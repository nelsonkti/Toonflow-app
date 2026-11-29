<template>
  <sottoBillingPanel :visible="true" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from "vue";

defineProps<{ scope: "text" | "media"; provider?: { models: unknown[]; loadError?: string } }>();
const sottoBillingPanel = defineAsyncComponent(() => import("./panels/account/sottoBillingPanel.vue"));
</script>
