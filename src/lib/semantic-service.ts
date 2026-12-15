// Server composition boundary: configuration + concrete provider + quota use case.
import { geminiSemantic } from "./gemini-provider.ts";
import { createSemanticAnalyzer, SemanticError, type SemanticProvider } from "./semantic-budget.ts";
export { geminiSemantic } from "./gemini-provider.ts";
export { SemanticError } from "./semantic-budget.ts";

export function semanticConfig(env: NodeJS.ProcessEnv = process.env) {
  const limit = (name: string, fallback: number, max: number) => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new SemanticError(`Invalid ${name} configuration.`, 503);
    return value;
  };
  if (env.SEMANTIC_ENABLED !== "true" || env.SEMANTIC_ELIGIBLE !== "true" || !env.GEMINI_API_KEY) throw new SemanticError("Semantic analysis is disabled or eligibility is not configured. Local review remains available.", 503);
  const model = env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
  if (!/^gemini-[\d.]+-flash-lite$/.test(model)) throw new SemanticError("Configure a supported Flash-Lite model.", 503);
  return { key: env.GEMINI_API_KEY, model, input: limit("SEMANTIC_INPUT_TOKENS", 6000, 16000), output: limit("SEMANTIC_OUTPUT_TOKENS", 2048, 4096), candidates: limit("SEMANTIC_CANDIDATES", 60, 80), rpm: limit("SEMANTIC_RPM", 2, 20), tpm: limit("SEMANTIC_TPM", 12000, 100000), rpd: limit("SEMANTIC_RPD", 20, 1000) };
}
export function createSemanticService(provider: SemanticProvider = geminiSemantic, now = Date.now, pause?: (ms: number) => Promise<unknown>) {
  return createSemanticAnalyzer(provider, now, pause);
}