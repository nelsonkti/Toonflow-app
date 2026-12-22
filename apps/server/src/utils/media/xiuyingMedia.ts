import type { Provider } from "@toonflow/providers";

async function call(context: ProviderContext, path: string, init: RequestInit = {}) {
  const base = String(context.config.apiUrl).replace(/\/+$/, "");
  const url = path.startsWith("/v1beta/") ? base.replace(/\/v1$/, "") + path : base + path;
  const response = await context.tool.fetch(url, { ...init, headers: { Authorization: `Bearer ${context.config.apiKey}`, ...context.config.headers as Record<string, string>, ...init.headers } });
  if (!response.ok) throw new Error(`秀影模型请求失败（HTTP ${response.status}）`);
  return response;
}

function json(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

async function videoResult(context: ProviderContext, id: string): Promise<MediaAsset[]> {
  const path = `/videos/${encodeURIComponent(id)}`;
  for (let attempt = 0; attempt < 600; attempt++) {
    context.signal?.throwIfAborted();
    const record = await (await call(context, path)).json() as { status?: string; data?: { status?: string } };
    const status = String((record.data ?? record).status).toLowerCase();
    if (["completed", "succeeded", "success"].includes(status)) {
      const response = await call(context, `${path}/content`);
      const maxBytes = 100 * 1024 * 1024;
      const reader = response.body?.getReader();
      if (!reader) throw new Error("视频内容为空");
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.length;
          if (size > maxBytes) throw new Error("视频超过 100 MB");
          chunks.push(part.value);
        }
      } finally { await reader.cancel(); }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      return [{ type: "binary", mediaType: "video", mimeType: "video/mp4", data: bytes }];
    }
    if (["failed", "failure", "error", "expired", "canceled", "cancelled", "rejected"].includes(status)) throw new Error("视频任务未成功");
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw new Error("视频任务仍未完成，请恢复原任务查询，不要重复提交");
}

export default {
  id: "xiuyingMedia", label: "秀影", rules: [], models: [],
  async generateImage(input) {
    const images = (input.images ?? []).map(image => {
      if (image.type !== "base64") throw new Error("参考图需要来自当前工作区");
      return image;
    });
    if (this.config.protocol === "gemini-image") {
      const response = await call(this, `/v1beta/models/${encodeURIComponent(input.model)}:generateContent`, json({ contents: [{ role: "user", parts: [{ text: input.prompt }, ...images.map(image => ({ inlineData: { mimeType: image.mimeType, data: image.data } }))] }], generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: input.ratio, imageSize: input.size } } }));
      const data = await response.json() as { candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType: string } }[] } }[] };
      return (data.candidates?.[0]?.content?.parts ?? []).flatMap((part: { inlineData?: { data: string; mimeType: string } }) => part.inlineData?.data ? [{ type: "base64", mediaType: "image", ...part.inlineData }] : []);
    }
    const sizes: Record<string, string> = input.size === "2K" ? { "1:1": "2048x2048", "3:2": "2496x1664", "2:3": "1664x2496" } : { "1:1": "1024x1024", "3:2": "1536x1024", "2:3": "1024x1536" };
    const advanced = /^gpt-image-/i.test(input.model) ? input.other : undefined;
    const quality = advanced?.quality;
    const format = advanced?.output_format;
    const outputFormat = format === "webp" || format === "jpeg" ? format : "png";
    const fields = { model: input.model, prompt: input.prompt, size: sizes[input.ratio ?? "1:1"],
      ...(quality === "high" || quality === "medium" || quality === "low" ? { quality } : {}),
      ...(format === "png" || format === "jpeg" || format === "webp" ? { output_format: format } : {}),
    };
    let request = json(fields);
    if (images.length) {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) if (value) form.append(key, value);
      for (const image of images) form.append("image[]", new Blob([Buffer.from(image.data, "base64")], { type: image.mimeType }), image.name?.split("/").pop() ?? "reference.png");
      request = { method: "POST", body: form };
    }
    const data = await (await call(this, images.length ? "/images/edits" : "/images/generations", request)).json() as { data?: { b64_json?: string; url?: string }[] };
    return (data.data ?? []).flatMap((entry: { b64_json?: string; url?: string }): MediaAsset[] => entry.b64_json ? [{ type: "base64", mediaType: "image", data: entry.b64_json, mimeType: `image/${outputFormat}` }] : entry.url ? [{ type: "url", mediaType: "image", url: entry.url }] : []);
  },
  async generateVideo(input) {
    if (input.images?.length || input.videos?.length || input.audios?.length || input.firstFrame || input.lastFrame) throw new Error("该入口目前支持文生视频");
    const response = await call(this, "/videos", json({ model: input.model, prompt: input.prompt, seconds: input.duration, metadata: { ratio: input.ratio, resolution: input.resolution, generate_audio: input.generateAudio, reference_mode: "all" } }));
    const data = await response.json() as { id?: string; task_id?: string };
    const id = data.id ?? data.task_id;
    if (typeof id !== "string" || !id) throw new Error("视频任务未返回编号");
    await this.saveTaskData?.({ id });
    return videoResult(this, id);
  },
  async resumeTask(task) {
    if (typeof task.id !== "string" || !task.id) throw new Error("视频任务编号无效");
    return videoResult(this, task.id);
  },
} satisfies Provider;
