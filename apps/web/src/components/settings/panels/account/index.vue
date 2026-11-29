<template>
  <sottoBillingPanel :visible="props.visible" @loggedIn="emit('loggedIn')" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from "vue";

const props = withDefaults(defineProps<{ visible?: boolean; initialTab?: string }>(), { visible: true, initialTab: "overview" });
const emit = defineEmits<{ loggedIn: [] }>();
const sottoBillingPanel = defineAsyncComponent(() => import("./sottoBillingPanel.vue"));
</script>
