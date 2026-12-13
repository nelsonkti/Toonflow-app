<template>
  <div class="modelPopover">
    <el-popover
      v-model:visible="visible"
      trigger="click"
      placement="top-start"
      :width="340"
      :offset="10"
      :showArrow="false"
      popperClass="hostAgentModelPopover"
      :popperStyle="{ padding: '20px', maxWidth: 'calc(100vw - 24px)' }">
      <template #reference>
        <el-button class="modelButton" text :disabled="disabled" :aria-label="mediaModels ? '创作模型与参数' : '模型与思考强度设置'" :title="current?.label">
          <modelIcon v-if="current" :model="current.icon" :size="16" aria-hidden="true" />
          <span v-if="mediaModels && current" class="outputType">{{ current.kind }} ·</span>
          <modelLabel class="modelName" :label="current?.label ?? (mediaModelId || selectedModel ? '所选模型暂不可用' : '选择模型')" :providerId="current?.providerId" />
          <template v-if="!mediaModels && reasoningLevels.length">
            ·
            <span class="reasoningLabel">{{ reasoningLabel }}</span>
          </template>
          <component :is="visible ? IconChevronUp : IconChevronDown" :size="14" aria-hidden="true" />
        </el-button>
      </template>
      <el-form class="modelOptions" labelPosition="top" :disabled="disabled">
        <el-form-item :label="mediaModels ? '创作模型' : '模型'">
          <el-select :modelValue="current?.value ?? ''" filterable :teleported="false" placeholder="选择模型" aria-label="选择模型" noDataText="请先在设置中添加模型" @update:modelValue="chooseModel">
            <template #prefix><modelIcon v-if="current" :model="current.icon" :size="18" aria-hidden="true" /></template>
            <template #label="{ label }"><modelLabel :label="label" :providerId="current?.providerId" /></template>
            <template v-if="!modelGroups.length && !multiTenantEnabled && !toonflowAccountToken && openSettingsPanel" #empty>
              <modelLoginGuide @login="visible = false" />
            </template>
            <el-option-group v-for="group in modelGroups" :key="group.id" :label="group.label">
              <el-option v-for="model in group.models" :key="model.value" :label="model.label" :value="model.value" :class="{ pricedModelOption: model.priceLabel }" :disabled="!!model.mediaId && !textModels.length">
                <div class="hostModelOption">
                  <modelIcon :model="model.icon" :size="16" aria-hidden="true" />
                  <modelLabel :label="model.label" :providerId="model.providerId" />
                  <small v-if="model.priceLabel" class="modelPrice">
                    <template v-if="model.priceLabel.endsWith('×')">{{ model.priceLabel.slice(0, -1) }}<span class="ratioSign">×</span></template>
                    <template v-else>{{ model.priceLabel }}</template>
                  </small>
                </div>
              </el-option>
            </el-option-group>
          </el-select>
        </el-form-item>
        <small v-if="mediaModels?.length && !textModels.length">请先配置文生文模型，助手才能在画布中生成作品。</small>
        <slot v-if="current?.mediaId" />
        <el-form-item v-else-if="reasoningLevels.length" label="思考强度">
          <div class="reasoningSettings">
            <div class="reasoningGrid" role="radiogroup" aria-label="思考强度" :aria-describedby="`${reasoningId}Hint`" :style="{ gridTemplateColumns: `repeat(${reasoningColumns}, minmax(0, 1fr))` }">
              <label v-for="option in reasoningOptions" :key="option.value" class="reasoningOption">
                <input v-model="reasoningEffort" type="radio" :name="reasoningId" :value="option.value" :disabled="disabled" />
                <span class="reasoningOptionLabel">{{ option.label }}</span>
              </label>
            </div>
            <div :id="`${reasoningId}Hint`" class="reasoningHint">默认由模型决定</div>
          </div>
        </el-form-item>
      </el-form>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref, useId, watch } from "vue";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-vue";
import { modelIcon } from "@toonflow/model-icons";
import { useNodeModelSelection } from "@toonflow/nodes-scaffold/nodeAi";
import modelLabel from "@toonflow/node-shared/modelLabel";
import type { ThinkingLevel } from "@toonflow/server/modelReasoning";
import { xiuyingProviderId, type SottoModel } from "@/lib/sottoBilling";
import { creativeModels, modelPriceLabel } from "@/stores/sottoCatalog";
import { modelChoices, multiTenantEnabled, refreshModelChoices, toonflowAccountToken } from "@/stores/settings";
import modelLoginGuide from "./modelLoginGuide.vue";

const selectedModel = defineModel<string>({ default: "" });
const reasoningEffort = defineModel<string>("reasoningEffort", { default: "" });
const mediaModelId = defineModel<string>("mediaModelId", { default: "" });
const props = withDefaults(defineProps<{ active?: boolean; disabled?: boolean; mediaModels?: SottoModel[] }>(), { active: true, disabled: false });
const visible = ref(false);
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
const reasoningId = useId();
const reasoningLabels: Record<ThinkingLevel, string> = { off: "关闭", minimal: "最小", low: "低", medium: "中", high: "高", xhigh: "极高", max: "最高" };
const textModels = computed(() => {
  if (!props.mediaModels?.length) return modelChoices.value;
  const mediaIds = new Set(props.mediaModels.map(item => item.id));
  return modelChoices.value.filter(item => !mediaIds.has(item.modelId));
});
const selectedModelChoice = useNodeModelSelection(textModels, selectedModel);
type Option = { value: string; label: string; icon: string; kind: string; mediaId?: string; providerId?: string; priceLabel?: string };
const modelGroups = computed(() => {
  const groups = new Map<string, { id: string; label: string; models: Option[] }>();
  function add(id: string, label: string, model: Option) {
    if (!groups.has(id)) groups.set(id, { id, label, models: [] });
    groups.get(id)!.models.push(model);
  }
  for (const model of textModels.value) {
    const entry = props.mediaModels && model.providerId === xiuyingProviderId
      ? creativeModels.value.find(item => item.type === "text" && item.id === model.modelId) : undefined;
    add(`text:${model.providerId}`, props.mediaModels ? `文生文 · ${model.providerLabel}` : model.providerLabel,
      { value: model.value, label: model.label, icon: `${model.providerId}/${model.modelId}`, kind: '文生文', providerId: model.providerId, priceLabel: entry && modelPriceLabel(entry) });
  }
  for (const model of props.mediaModels ?? []) {
    const kind = model.type === 'image' ? '生图' : '生视频';
    add(model.type, kind, { value: `media:${model.id}`, label: model.label, icon: model.id, kind, mediaId: model.id, priceLabel: modelPriceLabel(model) });
  }
  return [...groups.values()];
});
const current = computed(() => {
  const key = mediaModelId.value ? `media:${mediaModelId.value}` : selectedModelChoice.value?.value;
  return modelGroups.value.flatMap(group => group.models).find(item => item.value === key);
});
function chooseModel(value: string) {
  const option = modelGroups.value.flatMap(group => group.models).find(item => item.value === value);
  if (!option) return;
  mediaModelId.value = option.mediaId ?? '';
  if (!option.mediaId && value !== selectedModel.value) {
    selectedModel.value = value;
    reasoningEffort.value = '';
  }
}
const reasoningLevels = computed(() => selectedModelChoice.value?.reasoningLevels ?? []);
const reasoningOptions = computed(() => [{ label: "默认", value: "" }, ...reasoningLevels.value.map(value => ({ label: reasoningLabels[value], value }))]);
const reasoningColumns = computed(() => Math.min(4, reasoningOptions.value.length > 4 ? Math.ceil(reasoningOptions.value.length / 2) : reasoningOptions.value.length));
const reasoningLabel = computed(() => reasoningOptions.value.find(item => item.value === reasoningEffort.value)?.label ?? "默认");

watch(textModels, items => {
  if (!selectedModel.value) selectedModel.value = items[0]?.value ?? "";
}, { immediate: true });
watch([() => selectedModelChoice.value?.reasoningLevels, reasoningEffort], ([levels, effort]) => {
  if (levels && effort && !levels.includes(effort as ThinkingLevel)) reasoningEffort.value = "";
}, { immediate: true, flush: "post" });
watch(() => !props.active || props.disabled, close => { if (close) visible.value = false; });
watch(visible, value => { if (value) void refreshModelChoices().catch(() => {}); });
</script>

<style lang="scss">
.modelPopover {
  display: inline-flex;
  min-width: 0;
  max-width: 100%;

  .modelButton {
    max-width: 100%;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    color: var(--el-text-color-regular);

    > span {
      display: flex;
      gap: 6px;
      min-width: 0;
    }
    svg {
      flex-shrink: 0;
    }

    .outputType, .reasoningLabel {
      flex-shrink: 0;
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    .modelName {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
    }
  }
}

.el-select-dropdown__item.pricedModelOption {
  height: auto;
  padding-block: 7px;
  line-height: 20px;

  .hostModelOption {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr);
    gap: 2px 8px;

    .modelPrice {
      grid-column: 2;
      line-height: 16px;
      white-space: normal;
      overflow-wrap: anywhere;
      font-size: 12px;
      font-weight: 400;
      color: var(--el-text-color-regular);

      .ratioSign {
        font-size: 1.35em;
        line-height: 0;
        vertical-align: -0.04em;
      }
    }
  }
}

.hostModelOption {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.hostAgentModelPopover {
  .modelOptions {
    .el-form-item {
      margin-bottom: 20px;

      &:last-child {
        margin-bottom: 0;
      }
      .el-form-item__label {
        margin-bottom: 8px;
        font-weight: 500;
        color: var(--el-text-color-primary);
      }
      .el-select {
        width: 100%;
      }
      .reasoningSettings {
        width: 100%;

        .reasoningGrid {
          display: grid;
          gap: 6px;

          .reasoningOption {
            position: relative;
            min-width: 0;

            input {
              position: absolute;
              width: 1px;
              height: 1px;
              overflow: hidden;
              clip-path: inset(50%);

              &:checked + .reasoningOptionLabel {
                border-color: var(--el-color-primary-light-5);
                background: var(--el-color-primary-light-9);
                color: var(--el-color-primary);
                font-weight: 600;
              }
              &:focus-visible + .reasoningOptionLabel {
                outline: 2px solid var(--el-color-primary);
                outline-offset: 2px;
              }
              &:disabled + .reasoningOptionLabel {
                opacity: .5;
                cursor: not-allowed;
              }
            }
            .reasoningOptionLabel {
              display: flex;
              align-items: center;
              justify-content: center;
              min-height: 32px;
              padding: 4px 8px;
              border: 1px solid var(--el-border-color-lighter);
              border-radius: var(--el-border-radius-base);
              background: var(--el-fill-color-light);
              color: var(--el-text-color-regular);
              font-size: 12px;
              line-height: 20px;
              cursor: pointer;
              transition: background-color .15s, border-color .15s, color .15s;
            }
            &:hover input:not(:disabled) + .reasoningOptionLabel {
              border-color: var(--el-color-primary-light-5);
              color: var(--el-color-primary);
            }
          }
        }
        .reasoningHint {
          margin-top: 8px;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          line-height: 18px;
        }
      }
    }
  }
}
</style>
