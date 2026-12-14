import { AI_COOLDOWN_SECONDS, AI_LIMITS, validateAiSummary } from "../../../lib/ai-suggestions.ts";
import { AiServiceError, requestGeminiSuggestions } from "../../../lib/gemini.ts";

export const runtime = "nodejs";
export const maxDuration = 30;
let active = false;
let lastRequest = 0;

async function readSummary(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > AI_LIMITS.bytes) { await reader.cancel(); throw new Error("AI summary is too large."); }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return validateAiSummary(JSON.parse(body));
  } finally { reader.releaseLock(); }
}

export async function POST(request: Request) {
  const reply = (body: unknown, status = 200, retryAfter?: number) => Response.json(body, {
    status, headers: { "Cache-Control": "no-store", ...(retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) }) },
  });
  const cooldownRemaining = () => Math.max(0, Math.ceil((lastRequest + AI_COOLDOWN_SECONDS * 1_000 - Date.now()) / 1_000));
  const origin = request.headers.get("origin");
  // Next.js can use its internal hostname in request.url. Match the browser's Host.
  const publicUrl = new URL(request.url);
  publicUrl.host = request.headers.get("host") ?? publicUrl.host;
  if (origin && origin !== publicUrl.origin) return reply({ error: "Cross-origin requests are not allowed." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return reply({ error: "Send a JSON summary." }, 415);
  let summary;
  try { summary = await readSummary(request); }
  catch { return reply({ error: "Invalid or oversized AI summary. Choose up to eight columns with at least two eligible values each." }, 400); }
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) return reply({ error: "AI is not configured. Set GEMINI_API_KEY and GEMINI_MODEL on the server. Local checks and export still work." }, 503);
  if (active) return reply({ error: "Another AI analysis is running. Your request was not sent to Gemini.", code: "AI_BUSY" }, 429, Math.max(1, cooldownRemaining()));
  const remaining = cooldownRemaining();
  if (remaining > 0) return reply({ error: `Please wait ${remaining} seconds between AI requests. Your request was not sent to Gemini.`, code: "AI_COOLDOWN" }, 429, remaining);
  active = true;
  lastRequest = Date.now();
  try {
    const suggestions = await requestGeminiSuggestions(summary, { key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL });
    return reply({ suggestions }, 200, cooldownRemaining());
  } catch (cause) {
    const status = cause instanceof AiServiceError ? cause.status : 502;
    return reply({ error: cause instanceof AiServiceError ? cause.message : "AI analysis failed. No changes were applied.", ...(status === 429 ? { code: "AI_QUOTA" } : {}) }, status, cooldownRemaining());
  } finally { active = false; }
}
