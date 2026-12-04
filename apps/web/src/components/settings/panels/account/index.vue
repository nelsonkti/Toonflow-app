<template>
  <sottoBillingPanel v-if="props.visible" @loggedIn="emit('loggedIn')" />
</template>

<script setup lang="ts">
import { defineAsyncComponent } from "vue";

const props = withDefaults(defineProps<{ visible?: boolean }>(), { visible: true });
const emit = defineEmits<{ loggedIn: [] }>();
const sottoBillingPanel = defineAsyncComponent(() => import("./sottoBillingPanel.vue"));
</script>
