<template>
  <teleport to="body">
    <div v-if="visible" class="loadingPage" role="status" aria-label="正在加载项目">
      <div class="logoWrap" :class="{ drawn, filling }" aria-hidden="true">
        <img class="logoFill" :src="logoUrl" alt="" @animationend="finishFilling" />
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import logoUrl from "@toonflow/assets/sottoLogo.png";

const props = defineProps<{ active: boolean }>();
const visible = defineModel<boolean>("visible", { default: false });
const drawn = defineModel<boolean>("drawn", { default: false });
const filling = ref(false);
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const reducedMotion = ref(motionPreference.matches);

function updateMotionPreference(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches;
}
motionPreference.addEventListener("change", updateMotionPreference);
onBeforeUnmount(() => motionPreference.removeEventListener("change", updateMotionPreference));

watch([() => props.active, reducedMotion], ([active, reduced]) => {
  if (active) {
    if (!visible.value) visible.value = true;
    drawn.value = true;
    filling.value = false;
    return;
  }
  if (reduced) {
    visible.value = false;
    return;
  }
  if (drawn.value && visible.value) filling.value = true;
}, { immediate: true });

function finishFilling() {
  if (!props.active) visible.value = false;
}
</script>
<style lang="scss" scoped>
.loadingPage {
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: var(--el-bg-color);

  // 网格单独成层，用 transform 从中心缩小入场，不逐帧重绘背景尺寸。
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image: radial-gradient(var(--el-border-color) 1px, transparent 1px);
    background-position: center;
    background-size: 20px 20px;
    animation: gridZoom 1.2s cubic-bezier(0.33, 1, 0.68, 1) both;

    @media (prefers-reduced-motion: reduce) { animation: none; }
  }

  .logoWrap {
    position: absolute;
    top: 50dvh;
    left: 50vw;
    width: 96px;
    aspect-ratio: 1;
    transform: translate(-50%, -50%);

    // 先沿轮廓投出黑色阴影再整体反相，暗色主题下即为亮色边缘辉光；描边与填充共用。
    .dark & { filter: drop-shadow(0 0 8px rgb(22 197 200 / 32%)); }

    .logoFill {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
      opacity: 1;
      transition: opacity 0.25s ease;
    }

    &.filling .logoFill { animation: logoExit 0.25s ease both; }

    @media (prefers-reduced-motion: reduce) {
      .logoFill { opacity: 1; }
    }
  }
}

@keyframes gridZoom {
  from { opacity: 0; transform: scale(1.2); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes logoExit {
  from { opacity: 1; }
  to { opacity: 0; }
}
</style>
