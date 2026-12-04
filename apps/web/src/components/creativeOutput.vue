<template>
  <modelPopover v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" v-model:mediaModelId="mediaModelId" :mediaModels="mediaModels" :disabled="disabled" :active="active">
    <template v-if="selected && params">
      <div class="mediaFields">
        <el-form-item v-if="selected.ratios?.length" label="画面比例">
          <el-select v-model="params.ratio" :teleported="false" aria-label="画面比例"><el-option v-for="ratio in selected.ratios" :key="ratio" :value="ratio" /></el-select>
        </el-form-item>
        <el-form-item v-if="sizes.length" label="分辨率">
          <el-select v-model="params.size" :teleported="false" aria-label="分辨率"><el-option v-for="size in sizes" :key="size" :value="size" /></el-select>
        </el-form-item>
        <template v-if="selected.type === 'image'">
          <el-form-item v-for="rule in imageRules" :key="rule.field" :label="rule.title">
            <el-select v-model="params.other[rule.field]" :teleported="false" :aria-label="rule.title"><el-option v-for="option in rule.options" :key="option.value" :value="option.value" :label="option.label" /></el-select>
          </el-form-item>
          <el-form-item label="生成张数">
            <el-select v-model="params.count" :teleported="false" aria-label="生成张数"><el-option v-for="count in 5" :key="count" :value="count" :label="`${count} 张`" /></el-select>
          </el-form-item>
        </template>
        <template v-if="selected.video">
          <el-form-item label="视频时长">
            <el-select v-model="params.duration" :teleported="false" aria-label="视频时长"><el-option v-for="duration in durations" :key="duration" :value="duration" :label="`${duration} 秒`" /></el-select>
          </el-form-item>
          <el-form-item v-if="selected.video.audio_enabled" label="视频声音">
            <el-switch v-model="params.audio" aria-label="生成声音" activeText="有声" inactiveText="无声" />
          </el-form-item>
        </template>
      </div>
      <div class="mediaHint" role="status">
        <strong>{{ modelPriceLabel(selected, params) }}</strong>
        <span v-if="selected.type === 'image'">由助手在画布生成，每张图片单独计费。</span>
        <span v-else>此入口仅支持文生视频。{{ selected.video?.audio_enabled ? '' : '当前模型输出无声视频。' }}</span>
      </div>
    </template>
  </modelPopover>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { AgentMediaOutput } from "@toonflow/server/agent/types";
import { imageParameterRules, mediaDurations, mediaParameters } from "@/lib/creativeMedia";
import { creativeModels, modelPriceLabel } from "@/stores/sottoCatalog";
import modelPopover from "./modelPopover.vue";

withDefaults(defineProps<{ disabled?: boolean; active?: boolean }>(), { active: true });
const output = defineModel<AgentMediaOutput>();
const selectedModel = defineModel<string>("selectedModel", { required: true });
const reasoningEffort = defineModel<string>("reasoningEffort", { required: true });
const mediaModels = computed(() => creativeModels.value.filter(item => item.type === "image" || (item.type === "video" && item.video)));
const mediaModelId = computed({
  get: () => output.value?.modelId ?? "",
  set(id: string) {
    if (id === mediaModelId.value) return;
    const model = mediaModels.value.find(item => item.id === id);
    output.value = model && model.type !== "text" ? { type: model.type, modelId: model.id, params: mediaParameters(model) } : undefined;
  },
});
const selected = computed(() => mediaModels.value.find(item => item.id === mediaModelId.value));
const sizes = computed(() => selected.value?.video?.resolutions ?? selected.value?.sizes ?? []);
const imageRules = computed(() => selected.value ? imageParameterRules(selected.value) : []);
const durations = computed(() => selected.value?.video ? mediaDurations(selected.value.video) : []);
const params = computed(() => output.value?.params);
</script>

<style lang="scss" scoped>
.mediaFields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;

  :deep(.el-form-item) { margin-bottom: 14px; }
}
.mediaHint {
  display: grid;
  gap: 4px;
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;

  strong { color: var(--el-text-color-regular); }
}
</style>
