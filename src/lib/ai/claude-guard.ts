import "server-only";
import * as kv from "../kv";
import { killSwitchOn } from "../killswitch";

/**
 * Claude API client with the same hard usage-cap pattern as the RentCast guard
 * (LOTLINE_AI_VISION.md "Cost control"): every model call is counted in a
 * persistent monthly counter and HARD-STOPS at CLAUDE_MONTHLY_CAP. No key →
 * the AI features run in honest demo mode (scripted reasoning, real math).
 *
 * The counter lives in the swappable KV store (src/lib/kv.ts): Upstash Redis
 * when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set (a real shared
 * budget on serverless — atomic across instances, so the cap is no longer
 * CAP × instances and survives cold starts), else a local JSON file (single
 * instance only). With no Upstash env, behavior matches the old per-file
 * counter. Until Upstash is configured, run single-instance or use
 * LOTLINE_KILL_SWITCH before a serverless deploy.
 */

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const CAP = Math.max(0, Number(process.env.CLAUDE_MONTHLY_CAP ?? "300"));

export const CLAUDE_MODEL = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5";

/**
 * Provider-agnostic: the AI agent runs on whatever key is present.
 *   - ANTHROPIC_API_KEY → Claude (native Messages API), OR
 *   - NVIDIA_API_KEY / OPENAI_API_KEY / LLM_API_KEY → any OpenAI-compatible
 *     endpoint (NVIDIA NIM, OpenAI, Groq, Together, …). Requests in Anthropic
 *     shape are translated to/from the OpenAI Chat Completions format here, so
 *     the concierge + Inspector never change.
 * No key at all → the honest demo brain.
 */
type Provider = "anthropic" | "openai" | "none";

function activeProvider(): Provider {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.NVIDIA_API_KEY || process.env.OPENAI_API_KEY || process.env.LLM_API_KEY)
    return "openai";
  return "none";
}

/** Resolve the OpenAI-compatible endpoint from whichever key is set. */
function openaiConfig(): { key: string; base: string; model: string; vision: string; label: string } {
  if (process.env.NVIDIA_API_KEY)
    return {
      key: process.env.NVIDIA_API_KEY,
      base: "https://integrate.api.nvidia.com/v1",
      model: process.env.LLM_MODEL || "nvidia/llama-3.1-nemotron-70b-instruct",
      vision: process.env.LLM_VISION_MODEL || "meta/llama-3.2-90b-vision-instruct",
      label: "NVIDIA",
    };
  if (process.env.OPENAI_API_KEY)
    return {
      key: process.env.OPENAI_API_KEY,
      base: "https://api.openai.com/v1",
      model: process.env.LLM_MODEL || "gpt-4o-mini",
      vision: process.env.LLM_VISION_MODEL || "gpt-4o-mini",
      label: "OpenAI",
    };
  // Generic OpenAI-compatible endpoint (Groq, Together, local, …).
  return {
    key: process.env.LLM_API_KEY ?? "",
    base: process.env.LLM_BASE_URL || "https://api.openai.com/v1",
    model: process.env.LLM_MODEL || "gpt-4o-mini",
    vision: process.env.LLM_VISION_MODEL || process.env.LLM_MODEL || "gpt-4o-mini",
    label: "LLM",
  };
}

/** True when ANY LLM provider is configured (drives demo-vs-live everywhere). */
export function hasClaudeKey(): boolean {
  // Emergency brake: force the demo brain, no paid model calls.
  if (killSwitchOn()) return false;
  return activeProvider() !== "none";
}

/** Human label of the active brain, for honest UI ("NVIDIA" / "Claude"). */
export function llmProviderLabel(): string {
  const p = activeProvider();
  if (p === "anthropic") return "Claude";
  if (p === "openai") return openaiConfig().label;
  return "demo";
}

export class ClaudeCapError extends Error {
  constructor(
    public readonly used: number,
    public readonly cap: number,
  ) {
    super(`Claude monthly cap reached (${used}/${cap}). No further calls this month.`);
    this.name = "ClaudeCapError";
  }
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Month-scoped key = automatic monthly rollover (new month → key absent → 0).
function usageKey(): string {
  return `llm:usage:${currentMonth()}`;
}

/**
 * Used count for this month, clamped to >= 0. A KV read error fails SAFE
 * (treated as AT CAP) so a flaky store can never grant fresh spend budget.
 */
async function readUsedCount(): Promise<number> {
  try {
    const raw = await kv.get(usageKey());
    return Math.max(0, Number(raw ?? "0") || 0);
  } catch (err) {
    console.error(
      "[claude-guard] usage store unreadable — treating as AT CAP to protect your budget.",
      err,
    );
    return CAP;
  }
}

export async function getClaudeUsage(): Promise<{
  used: number;
  cap: number;
  remaining: number;
  month: string;
  atCap: boolean;
}> {
  const used = await readUsedCount();
  return {
    used,
    cap: CAP,
    remaining: Math.max(0, CAP - used),
    month: currentMonth(),
    atCap: used >= CAP,
  };
}

/**
 * Atomically reserve a budget slot BEFORE the call; throws ClaudeCapError at
 * the cap. Increment-then-check on the atomic kv.incrBy means concurrent
 * reservations get distinct counts and the cap can't overshoot; an over-cap
 * increment is immediately refunded so an at-cap request costs no budget.
 */
async function reserveSlot(): Promise<void> {
  let reserved: number;
  try {
    reserved = await kv.incrBy(usageKey(), 1);
  } catch (err) {
    console.error("[claude-guard] usage store write failed — refusing the call to protect your budget.", err);
    throw new ClaudeCapError(CAP, CAP);
  }
  if (reserved > CAP) {
    await refundSlot();
    throw new ClaudeCapError(reserved - 1, CAP);
  }
}

async function refundSlot(): Promise<void> {
  try {
    await kv.incrBy(usageKey(), -1);
  } catch (err) {
    console.error("[claude-guard] failed to refund a usage slot:", err);
  }
}

/* ── Messages API types (the subset we use) ── */

export interface ClaudeTextBlock {
  type: "text";
  text: string;
}
export interface ClaudeToolUseBlock {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export type ClaudeContentBlock = ClaudeTextBlock | ClaudeToolUseBlock;

export interface ClaudeImageSource {
  type: "base64";
  media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
  data: string;
}

export type ClaudeUserContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image"; source: ClaudeImageSource }
      | { type: "tool_result"; tool_use_id: string; content: string }
    >;

export interface ClaudeMessage {
  role: "user" | "assistant";
  content: ClaudeUserContent | ClaudeContentBlock[];
}

export interface ClaudeTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface ClaudeRequest {
  system?: string;
  messages: ClaudeMessage[];
  tools?: ClaudeTool[];
  tool_choice?: { type: "auto" } | { type: "any" } | { type: "tool"; name: string };
  max_tokens?: number;
}

export interface ClaudeResponse {
  content: ClaudeContentBlock[];
  stop_reason: "end_turn" | "tool_use" | "max_tokens" | "stop_sequence";
}

/**
 * Cap-guarded call to the Claude Messages API. Reserves a budget slot BEFORE
 * the request; refunds it for auth failures and network errors that never
 * reached (or were rejected by) the API.
 */
export async function claudeMessages(req: ClaudeRequest): Promise<ClaudeResponse> {
  const provider = activeProvider();
  if (provider === "none")
    throw new Error("No LLM key set (ANTHROPIC_API_KEY / NVIDIA_API_KEY / …) — AI runs in demo mode.");
  return provider === "anthropic" ? anthropicMessages(req) : openaiMessages(req);
}

/* ── Anthropic (native Messages API) ── */

async function anthropicMessages(req: ClaudeRequest): Promise<ClaudeResponse> {
  const key = process.env.ANTHROPIC_API_KEY!;
  await reserveSlot(); // throws ClaudeCapError at the cap
  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": API_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL(),
        max_tokens: req.max_tokens ?? 1500,
        system: req.system,
        messages: req.messages,
        tools: req.tools,
        tool_choice: req.tool_choice,
      }),
      cache: "no-store",
    });
  } catch (e) {
    await refundSlot();
    throw e;
  }
  if (res.status === 401 || res.status === 403) {
    await refundSlot();
    throw new Error(`Claude API auth failed (HTTP ${res.status}) — check ANTHROPIC_API_KEY.`);
  }
  if (res.status === 429 || res.status === 529) {
    await refundSlot();
    throw new Error(`Claude API busy (HTTP ${res.status}) — try again shortly.`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Claude API HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as ClaudeResponse;
}

/* ── OpenAI-compatible (NVIDIA NIM / OpenAI / Groq / …) ──
 * Translates the Anthropic request shape ↔ OpenAI Chat Completions so the
 * concierge + Inspector code never changes. Picks the vision model when the
 * request carries an image. */

interface OAMessage {
  role: string;
  content: string | null | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

type AnyBlock = {
  type: string;
  text?: string;
  source?: ClaudeImageSource;
  tool_use_id?: string;
  content?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
};

type OAPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

function toOpenAIMessages(req: ClaudeRequest): { messages: OAMessage[]; hasImage: boolean } {
  const out: OAMessage[] = [];
  let hasImage = false;
  let imageCount = 0;
  if (req.system) out.push({ role: "system", content: req.system });

  for (const m of req.messages) {
    if (typeof m.content === "string") {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks = m.content as AnyBlock[];
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
      const toolUses = blocks.filter((b) => b.type === "tool_use");
      const msg: OAMessage = { role: "assistant", content: text || null };
      if (toolUses.length)
        msg.tool_calls = toolUses.map((tu) => ({
          id: tu.id ?? `call_${Math.abs(hashStr(tu.name ?? ""))}`,
          type: "function",
          function: { name: tu.name ?? "", arguments: JSON.stringify(tu.input ?? {}) },
        }));
      out.push(msg);
      continue;
    }
    // user: tool_result → {role:"tool"}; text/image → a user message
    for (const b of blocks.filter((x) => x.type === "tool_result"))
      out.push({ role: "tool", tool_call_id: b.tool_use_id ?? "", content: b.content ?? "" });
    // NVIDIA vision models accept at most 1 image per request (HTTP 400
    // otherwise). Claude uses the native path, not this one, so capping here
    // only affects OpenAI-compatible providers. Override with LLM_MAX_IMAGES.
    const maxImages = Math.max(1, Number(process.env.LLM_MAX_IMAGES ?? "1") || 1);
    const parts = blocks
      .filter((b) => b.type === "text" || b.type === "image")
      .flatMap((b): OAPart[] => {
        if (b.type === "text") return [{ type: "text", text: b.text ?? "" }];
        if (imageCount >= maxImages) return []; // drop extra images (provider limit)
        imageCount++;
        hasImage = true;
        return [
          {
            type: "image_url",
            image_url: { url: `data:${b.source!.media_type};base64,${b.source!.data}` },
          },
        ];
      });
    const first = parts[0];
    if (parts.length)
      out.push({
        role: "user",
        content: parts.length === 1 && first.type === "text" ? first.text ?? "" : parts,
      });
  }
  return { messages: out, hasImage };
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

function fromOpenAIResponse(data: unknown): ClaudeResponse {
  const d = data as {
    choices?: { finish_reason?: string; message?: { content?: string; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  };
  const choice = d.choices?.[0];
  const msg = choice?.message ?? {};
  const content: ClaudeContentBlock[] = [];
  if (msg.content) content.push({ type: "text", text: String(msg.content) });
  for (const c of msg.tool_calls ?? []) {
    let input: Record<string, unknown> = {};
    try {
      input = JSON.parse(c.function?.arguments || "{}");
    } catch {
      input = {};
    }
    content.push({ type: "tool_use", id: c.id || `call_${content.length}`, name: c.function?.name || "unknown", input });
  }
  const finish = choice?.finish_reason;
  const stop_reason: ClaudeResponse["stop_reason"] =
    finish === "tool_calls" ? "tool_use" : finish === "length" ? "max_tokens" : "end_turn";
  return { content, stop_reason };
}

async function openaiMessages(req: ClaudeRequest): Promise<ClaudeResponse> {
  const cfg = openaiConfig();
  await reserveSlot();
  const { messages, hasImage } = toOpenAIMessages(req);
  const body: Record<string, unknown> = {
    model: hasImage ? cfg.vision : cfg.model,
    max_tokens: req.max_tokens ?? 1500,
    messages,
  };
  if (req.tools?.length)
    body.tools = req.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.input_schema },
    }));
  if (req.tool_choice)
    body.tool_choice =
      req.tool_choice.type === "tool"
        ? { type: "function", function: { name: req.tool_choice.name } }
        : req.tool_choice.type === "any"
          ? "required"
          : "auto";

  let res: Response;
  try {
    res = await fetch(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (e) {
    await refundSlot();
    throw e;
  }
  if (res.status === 401 || res.status === 403) {
    await refundSlot();
    throw new Error(`${cfg.label} auth failed (HTTP ${res.status}) — check the API key.`);
  }
  if (res.status === 429) {
    await refundSlot();
    throw new Error(`${cfg.label} busy (HTTP ${res.status}) — try again shortly.`);
  }
  if (!res.ok) {
    const b = await res.text().catch(() => "");
    throw new Error(`${cfg.label} HTTP ${res.status}: ${b.slice(0, 300)}`);
  }
  return fromOpenAIResponse(await res.json());
}
