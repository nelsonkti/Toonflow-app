import type { SottoModel } from "./sottoBilling";
import type { AgentMediaOutput } from "@toonflow/server/agent/types";

export function imageParameterRules(model: SottoModel) {
  if (model.type !== "image" || model.protocol !== "images" || !/^gpt-image-/i.test(model.id)) return [];
  return [
    { type: "select", field: "quality" as const, title: "画质", value: "auto", options: [{ value: "auto", label: "自动" }, { value: "low", label: "标准" }, { value: "medium", label: "清晰" }, { value: "high", label: "高清" }] },
    { type: "select", field: "output_format" as const, title: "输出格式", value: "png", options: ["png", "jpeg", "webp"].map(value => ({ value, label: value.toUpperCase() })) },
  ];
}

export function mediaDurations(video: NonNullable<SottoModel["video"]>) {
  return Array.from({ length: Math.min(120, video.max_duration - video.min_duration + 1) }, (_, index) => video.min_duration + index);
}

export function mediaParameters(model?: SottoModel, previous?: MediaParameters): MediaParameters {
  const video = model?.video;
  const sizes = video?.resolutions ?? model?.sizes ?? [];
  const ratios = model?.ratios ?? [];
  const durations = video ? mediaDurations(video) : [];
  const other = Object.fromEntries((model ? imageParameterRules(model) : []).map(rule => {
    const saved = previous?.other[rule.field];
    return [rule.field, rule.options.some(item => item.value === saved) ? saved! : rule.value];
  }));
  return {
    ratio: previous && ratios.includes(previous.ratio) ? previous.ratio : ratios[0] ?? "",
    size: previous && sizes.includes(previous.size) ? previous.size : sizes[0] ?? "",
    duration: previous && durations.includes(previous.duration) ? previous.duration : durations.includes(5) ? 5 : durations[0] ?? 0,
    audio: !!video?.audio_enabled && (previous?.audio ?? true),
    count: model?.type === "image" && previous && [1, 2, 3, 4, 5].includes(previous.count) ? previous.count : 1,
    other,
  };
}

type MediaParameters = AgentMediaOutput["params"];
