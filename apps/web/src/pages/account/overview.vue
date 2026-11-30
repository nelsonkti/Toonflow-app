<template><sottoBillingPanel section="overview" /></template>

<script setup lang="ts">
import { defineAsyncComponent } from "vue";

const sottoBillingPanel = defineAsyncComponent(() => import("@/components/settings/panels/account/sottoBillingPanel.vue"));
</script>
