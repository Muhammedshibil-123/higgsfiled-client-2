#!/usr/bin/env node
// MCP server: lets Claude generate with Higgsfield and Vivix.
// Keys come from environment variables only and are sent only to their own API:
//   HF_KEY          Higgsfield key (KEY_ID:KEY_SECRET) -> https://api.higgsfield.ai
//   VIVIX_API_KEY   Vivix key                         -> https://api.vivix.ai
// Every generate_* call spends money on that account.
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const HF_BASE = (process.env.HF_API_BASE_URL || "https://api.higgsfield.ai").replace(/\/$/, "");
const VIVIX_BASE = "https://api.vivix.ai";
const MODEL_ID = /^[a-z0-9][a-z0-9._/-]*$/i;

export const HIGGSFIELD_MODELS = [
  "bytedance/seedance-2.5/{text,image,reference}-to-video, bytedance/seedance-2.5/video-edit, /video-extend",
  "bytedance/seedance-2.0/{text,image,reference}-to-video",
  "kling-video/v4.0/{text,image,reference}-to-video, kling-video/v4.0/video-edit",
  "kling-video/v4.0-flash/{text,image,reference}-to-video, kling-video/v4.0-flash/video-edit",
  "kling-video/v3.0/{std,pro,4k}/{text,image}-to-video, kling-video/v3.0-turbo/{text,image}-to-video",
  "kling-video/o3/*, kling-video/omni/*, kling-video/v2.6/pro/*, kling-video/v2.5-turbo/*",
  "alibaba/wan-3.0/*, alibaba/wan-3.0-prime/*, wan/v2.7/*, wan/v2.6/*",
  "alibaba/happy-horse/v1.1/*, alibaba/happy-horse/*",
  "minimax/h3/*, minimax/h3-lite/*, minimax/h3-highspeed/*, minimax/hailuo-2.3/standard/*",
  "sand/magi-2/{text,image,reference}-to-video",
  "higgsfield/cinema-studio/4.0",
  "higgsfield/genjutsu/{motion-transfer,object-swap}/v1.0, higgsfield/genjutsu-light/...",
  "pixverse/v6/*, lightricks/ltx-2.5/*, xai/grok-imagine-video/v1.5/reference-to-video",
  "IMAGE: higgsfield-ai/soul/v2/standard, higgsfield-ai/soul/standard, kling-image/v4.0/text-to-image, kling-image/v4.0/edit",
  "IMAGE: bytedance/seedream/v5.0/pro/{text-to-image,edit}, marketing-studio/image, higgsfield/ads-studio/v1.0",
  "IMAGE: xai/grok-imagine-image-2.0, ideogram/v4.0, alibaba/qwen-image-3/*, recraft/v4.1/*, z-image/turbo",
];
export const VIVIX_MODELS = ["vivix-w1.2", "vivix-w1.2-auto", "vivix-w1.2-fast", "vivix-w1.2-ultrafast"];

function need(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set in the MCP server's environment.`);
  return value;
}

async function readJson(res) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}

export async function hf(method, path, body, fetchImpl = fetch) {
  const res = await fetchImpl(`${HF_BASE}${path}`, {
    method,
    headers: { Authorization: `Key ${need("HF_KEY")}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(`Higgsfield ${res.status}: ${typeof data === "string" ? data : JSON.stringify(data)}`);
  return data;
}

export async function vivix(method, path, body, fetchImpl = fetch) {
  const isForm = body instanceof FormData;
  const res = await fetchImpl(`${VIVIX_BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${need("VIVIX_API_KEY")}`, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: isForm ? body : JSON.stringify(body) } : {}),
  });
  const data = await readJson(res);
  if (!res.ok || (data && typeof data.code === "number" && data.code !== 0))
    throw new Error(`Vivix ${res.status}: ${data?.message ?? JSON.stringify(data)}`);
  return data?.data ?? data;
}

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg" };
const json = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 2) }] });

export function buildServer() {
  const server = new McpServer({ name: "studio-video", version: "1.0.0" });

  server.registerTool("list_models", {
    title: "List models",
    description: "List the Higgsfield model paths and Vivix model ids this server can call, and which API keys are set.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  }, async () => json({
    higgsfield: HIGGSFIELD_MODELS,
    vivix: VIVIX_MODELS,
    keys: { higgsfield: Boolean(process.env.HF_KEY), vivix: Boolean(process.env.VIVIX_API_KEY) },
    docs: { higgsfield: "https://open.higgsfield.ai/pricing (open a model's API reference for its inputs)", vivix: "https://docs.vivix.ai/video-generation/w-video-generation" },
  }));

  server.registerTool("higgsfield_generate", {
    title: "Generate with Higgsfield",
    description: "Submit a paid Higgsfield generation. `model` is the endpoint path, e.g. bytedance/seedance-2.5/text-to-video. `input` is that endpoint's JSON body, e.g. {prompt, duration, resolution, aspect_ratio, image_url}. Returns request_id; then call check_status. Costs money on the Higgsfield account.",
    inputSchema: { model: z.string(), input: z.record(z.string(), z.any()) },
    annotations: { destructiveHint: false, openWorldHint: true },
  }, async ({ model, input }) => {
    if (!MODEL_ID.test(model) || model.includes("..")) throw new Error("Invalid model path");
    const data = await hf("POST", `/${model}`, input);
    return json({ provider: "higgsfield", request_id: data.request_id, status: data.status });
  });

  server.registerTool("vivix_generate", {
    title: "Generate with Vivix W1.2",
    description: "Submit a paid Vivix W1.2 video job (5–15 s). Use either first/last frame OR reference media, not both. Media must be URLs (use upload_file for local files). Returns request_id; then call check_status. Costs money on the Vivix account.",
    inputSchema: {
      prompt: z.string().min(1),
      duration: z.number().int().min(5).max(15).default(5),
      model: z.enum(VIVIX_MODELS).default("vivix-w1.2"),
      aspect_ratio: z.enum(["16:9", "9:16", "1:1", "4:3", "3:4"]).default("16:9"),
      resolution: z.enum(["720p", "1080p", "1440p"]).default("720p"),
      first_frame_image: z.string().url().optional(),
      last_frame_image: z.string().url().optional(),
      ref_images: z.array(z.string().url()).max(8).optional(),
      ref_videos: z.array(z.string().url()).max(4).optional(),
      ref_audios: z.array(z.string().url()).max(4).optional(),
      pe_mode: z.enum(["standard", "enhanced"]).optional(),
      seed: z.number().int().min(0).max(2147483647).optional(),
    },
    annotations: { destructiveHint: false, openWorldHint: true },
  }, async (a) => {
    const frames = a.first_frame_image || a.last_frame_image;
    const refs = a.ref_images?.length || a.ref_videos?.length || a.ref_audios?.length;
    if (frames && refs) throw new Error("Use either frames or references, not both.");
    const job = {
      prompt: a.prompt, duration: a.duration, aspect_ratio: a.aspect_ratio, resolution: a.resolution, output_format: "mp4",
      ...(a.first_frame_image ? { first_frame_image: a.first_frame_image } : {}),
      ...(a.last_frame_image ? { last_frame_image: a.last_frame_image } : {}),
      ...(a.ref_images?.length ? { ref_images: a.ref_images.map((url) => ({ url })) } : {}),
      ...(a.ref_videos?.length ? { ref_videos: a.ref_videos.map((url) => ({ url })) } : {}),
      ...(a.ref_audios?.length ? { ref_audios: a.ref_audios.map((url) => ({ url })) } : {}),
    };
    const data = await vivix("POST", "/v1/videos/jobs", {
      model: a.model, ...(a.pe_mode ? { pe_mode: a.pe_mode } : {}), ...(a.seed !== undefined ? { seed: a.seed } : {}), jobs: [job],
    });
    const first = data?.results?.[0] ?? {};
    return json({ provider: "vivix", request_id: `vivix:${first.job_id}`, status: first.status ?? "queued" });
  });

  server.registerTool("check_status", {
    title: "Check generation status",
    description: "Check a request from higgsfield_generate or vivix_generate (ids starting with 'vivix:' go to Vivix). When status is 'completed' the result URL is returned. Poll about every 10–30 s.",
    inputSchema: { request_id: z.string().min(1) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ request_id }) => {
    if (request_id.startsWith("vivix:")) {
      const d = await vivix("GET", `/v1/videos/jobs/${encodeURIComponent(request_id.slice(6))}`);
      const status = d.status === "succeeded" ? "completed" : d.status;
      return json({ provider: "vivix", request_id, status, video_url: d.video_url ?? null, error: d.error ?? null });
    }
    const d = await hf("GET", `/requests/${encodeURIComponent(request_id)}/status`);
    return json({ provider: "higgsfield", request_id, status: d.status, video_url: d.video?.url ?? null, image_urls: (d.images ?? []).map((i) => i.url), error: d.error ?? null });
  });

  server.registerTool("upload_file", {
    title: "Upload a local file",
    description: "Upload a local image/video/audio file and get a public URL to use as a frame or reference. provider 'vivix' uses Vivix storage; 'higgsfield' uses Higgsfield storage.",
    inputSchema: { path: z.string().min(1), provider: z.enum(["higgsfield", "vivix"]) },
    annotations: { openWorldHint: true },
  }, async ({ path, provider }) => {
    const type = MIME[extname(path).toLowerCase()];
    if (!type) throw new Error("Unsupported file type. Use jpg, png, webp, gif, mp4, wav or mp3.");
    const bytes = await readFile(path);
    if (provider === "vivix") {
      const kind = type.startsWith("image/") ? "images" : type.startsWith("video/") ? "videos" : "audios";
      const form = new FormData();
      form.append("file", new Blob([bytes], { type }), basename(path));
      const d = await vivix("POST", `/v1/files/${kind}`, form);
      return json({ url: d.url });
    }
    const ticket = await hf("POST", "/files/generate-upload-url", { content_type: type });
    const put = await fetch(ticket.upload_url, { method: "PUT", headers: ticket.upload_headers, body: bytes });
    if (!put.ok) throw new Error(`Upload failed (${put.status})`);
    return json({ url: ticket.public_url });
  });

  return server;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("server.mjs")) {
  await buildServer().connect(new StdioServerTransport());
}
