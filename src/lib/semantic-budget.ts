import { validateResult, type Candidates, type SemanticResult } from "./semantic.ts";

export type SemanticConfig = {
  key: string; model: string; input: number; output: number;
  candidates: number; rpm: number; tpm: number; rpd: number;
};
export type SemanticProvider = (candidates: Candidates, config: SemanticConfig) => Promise<SemanticResult>;

export class SemanticError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

// Instance-local bounded cache/budget; all attempts, including retries, consume budget.
export function createSemanticAnalyzer(provider: SemanticProvider, now = Date.now, pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))) {
  const cache = new Map<string, { expires: number; result: SemanticResult }>();
  let active = false;
  let attempts: { time: number; tokens: number }[] = [];
  return async (candidates: Candidates, config: SemanticConfig) => {
    const key = JSON.stringify([config.model, config.output, candidates]);
    const tokens = new TextEncoder().encode(JSON.stringify(candidates)).length + 2000; // conservative byte upper bound including instruction/schema allowance
    if (tokens > config.input || candidates.columns.reduce((n, c) => n + c.values.length, 0) > config.candidates) throw new SemanticError("Selected candidates exceed the configured input limit. Select fewer columns.", 400);
    const cached = cache.get(key);
    if (cached && cached.expires > now()) return validateResult(cached.result, candidates);
    if (active) throw new SemanticError("Another analysis is running. Please wait.", 429);
    active = true;
    try {
      for (let retry = 0; retry < 2; retry++) {
        attempts = attempts.filter(a => a.time > now() - 86400000);
        const minute = attempts.filter(a => a.time > now() - 60000);
        if (attempts.length >= config.rpd || minute.length >= config.rpm || minute.reduce((n, a) => n + a.tokens, 0) + tokens > config.tpm) throw new SemanticError("Local semantic request budget exhausted. Try later; local review still works.", 429);
        attempts.push({ time: now(), tokens });
        try {
          const result = validateResult(await provider(candidates, config), candidates);
          if (cache.size >= 32) cache.delete(cache.keys().next().value!);
          cache.set(key, { expires: now() + 3600000, result });
          return result;
        } catch (error) {
          if (error instanceof SemanticError) throw error;
          const status = Number((error as { status?: number }).status);
          if (status === 429) throw new SemanticError("Gemini quota exhausted. Retry later; no paid fallback is used.", 429);
          if (retry === 0 && [500, 502, 503, 504].includes(status)) { await pause(500); continue; }
          throw new SemanticError("Gemini is unavailable, timed out, or returned invalid output. Existing decisions are preserved.");
        }
      }
      throw new SemanticError("Semantic analysis unavailable.");
    } finally { active = false; }
  };
}
