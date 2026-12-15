import { validateCandidates } from "../../../lib/semantic.ts";
import { createSemanticService, semanticConfig, SemanticError } from "../../../lib/semantic-service.ts";
export const runtime = "nodejs";
export const maxDuration = 60;
const analyze = createSemanticService();
export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const url = new URL(request.url);
  url.host = request.headers.get("host") ?? url.host;
  if (request.headers.get("origin") !== url.origin) return reply({ error: "Same-origin requests required." }, 403);
  if (!request.headers.get("content-type")?.includes("application/json")) return reply({ error: "JSON required." }, 415);
  try {
    const config = semanticConfig();
    // Vercel supplies this geolocation header. Missing/unsupported locations fail closed.
    if (process.env.VERCEL === "1") {
      const country = request.headers.get("x-vercel-ip-country") ?? "";
      const restricted = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH GB".split(" "));
      const allowed = (process.env.SEMANTIC_ALLOWED_COUNTRIES ?? "").split(",").map(c => c.trim().toUpperCase());
      if (!country || restricted.has(country) || !allowed.includes(country)) return reply({ error: "Free-tier semantic analysis is unavailable in this region. Local review remains available." }, 403);
    }
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "Missing request." }, 400);
    let body = "";
    let bytes = 0;
    const decoder = new TextDecoder("utf-8", { fatal: true });
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 24000) { await reader.cancel(); return reply({ error: "Candidate request too large." }, 413); }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally { reader.releaseLock(); }
    let candidates;
    try { candidates = validateCandidates(JSON.parse(body)); }
    catch { return reply({ error: "Invalid candidates; select public categorical values only." }, 400); }
    return reply(await analyze(candidates, config));
  } catch (error) {
    return reply({ error: error instanceof SemanticError ? error.message : "Semantic analysis failed. Local review still works." }, error instanceof SemanticError ? error.status : 502);
  }
}
