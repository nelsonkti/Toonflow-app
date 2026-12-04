import { z } from "zod";

export const mediaOutputSchema = z.strictObject({
  type: z.enum(["image", "video"]),
  modelId: z.string().trim().min(1).max(256),
  params: z.strictObject({
    ratio: z.string().max(32), size: z.string().max(32), duration: z.number().int().nonnegative(),
    audio: z.boolean(), count: z.number().int().min(1).max(5),
    other: z.strictObject({ quality: z.enum(["auto", "low", "medium", "high"]).optional(), output_format: z.enum(["png", "jpeg", "webp"]).optional() }),
  }),
});

export type AgentMediaOutput = z.infer<typeof mediaOutputSchema>;

export function mediaInstruction({ type, modelId, params }: AgentMediaOutput) {
  const model = { providerId: "xiuyingMedia", modelId, ratio: params.ratio || undefined };
  const config = type === "image" ? { ...model, size: params.size || undefined, other: params.other }
    : { ...model, mode: "text", resolution: params.size || undefined, duration: params.duration || undefined, generateAudio: params.audio };
  const nodes = type === "image" ? `${params.count} 个图片生成节点，每个生成一张图` : "一个视频生成节点";
  return `用户已选择画布创作：创建${nodes}。通过节点工具按以下配置生成，不要替换模型；若不可用，说明原因。回复中无需复述内部调用参数。\n${JSON.stringify(config)}`;
}
