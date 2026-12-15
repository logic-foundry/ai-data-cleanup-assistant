import { z } from "zod";
import type { CapitalizationSuggestion, CapitalizationDecisions } from "./capitalization";

export const candidateSchema = z.strictObject({ columns: z.array(z.strictObject({
  columnId: z.string().regex(/^c\d+$/), context: z.string().min(1).max(80),
  values: z.array(z.strictObject({ id: z.string().regex(/^v\d+$/), value: z.string().min(1).max(80), count: z.int().min(1).max(5000) })).min(2).max(20),
})).min(1).max(4) });
export const responseSchema = z.strictObject({ suggestions: z.array(z.strictObject({
  type: z.enum(["semantic_normalization"]), columnId: z.string(), variantIds: z.array(z.string()).min(1).max(19),
  targetId: z.string(), reason: z.string().min(1).max(200),
})).max(12) });
export type Candidates = z.infer<typeof candidateSchema>;
export type SemanticResult = z.infer<typeof responseSchema>;
export type CandidateIndex = Map<string, number[]>[];

// Conservative exclusion, not a guarantee: users must approve public/synthetic values.
export function eligibleContext(name: string) {
  return /^(company|organization|organisation|brand|manufacturer|country|category|status|unit|currency|language)$/i.test(name.trim());
}
export function eligibleValue(value: string) {
  return value.length <= 80 && value.trim().length > 0 && !/[@\d\r\n\t]|https?:|www\.|[=+]/i.test(value);
}
export function extractCandidates(headers: readonly string[], index: CandidateIndex): Candidates {
  const columns: Candidates["columns"] = [];
  headers.forEach((context, column) => {
    const values = index[column];
    if (!eligibleContext(context) || !values || values.size < 2 || values.size > 100) return;
    const selected = Array.from(values).filter(([value]) => eligibleValue(value)).sort((a, b) => b[1].length - a[1].length).slice(0, 20);
    if (selected.length < 2 || new Set(selected.map(([value]) => value.trim().toLowerCase())).size < 2) return;
    columns.push({ columnId: `c${column}`, context, values: selected.map(([value, rows], i) => ({ id: `v${i}`, value, count: rows.length })) });
  });
  return { columns: columns.slice(0, 4) };
}
export function validateCandidates(input: unknown): Candidates {
  const parsed = candidateSchema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid candidate summary.");
  const ids = new Set<string>();
  for (const column of parsed.data.columns) {
    if (!eligibleContext(column.context) || ids.has(column.columnId)) throw new Error("Invalid column context.");
    ids.add(column.columnId);
    if (new Set(column.values.map(v => v.id)).size !== column.values.length || new Set(column.values.map(v => v.value)).size !== column.values.length || column.values.some(v => !eligibleValue(v.value))) throw new Error("Invalid or potentially sensitive values.");
  }
  return parsed.data;
}
export function validateResult(input: unknown, candidates: Candidates): SemanticResult {
  const parsed = responseSchema.safeParse(input);
  if (!parsed.success) throw new Error("Invalid semantic response.");
  const used = new Set<string>();
  for (const rule of parsed.data.suggestions) {
    const column = candidates.columns.find(c => c.columnId === rule.columnId);
    const ids = new Set(column?.values.map(v => v.id));
    if (!column || !ids.has(rule.targetId)) throw new Error("Unknown semantic target.");
    const target = column.values.find(v => v.id === rule.targetId)!.value.trim().toLowerCase();
    for (const id of rule.variantIds) {
      const key = `${rule.columnId}:${id}`;
      if (!ids.has(id) || id === rule.targetId || used.has(key)) throw new Error("Conflicting semantic source.");
      if (column.values.find(v => v.id === id)!.value.trim().toLowerCase() === target) throw new Error("Use deterministic review for capitalization-only edits.");
      used.add(key);
    }
  }
  if (parsed.data.suggestions.some(r => used.has(`${r.columnId}:${r.targetId}`))) throw new Error("Semantic chains/cycles are not supported.");
  return parsed.data;
}
// Adapt indexed semantic rules to the existing streaming, validated correction executor.
export function semanticCorrections(candidates: Candidates, result: SemanticResult, index: CandidateIndex, accepted: number[]) {
  validateResult(result, candidates);
  const suggestions: CapitalizationSuggestion[] = [];
  const decisions: CapitalizationDecisions = {};
  for (const i of accepted) {
    const rule = result.suggestions[i];
    if (!rule) throw new Error("Unknown accepted suggestion.");
    const column = candidates.columns.find(c => c.columnId === rule.columnId)!;
    const columnNumber = Number(column.columnId.slice(1));
    const values = [rule.targetId, ...rule.variantIds].map(id => column.values.find(v => v.id === id)!);
    const target = values[0].value;
    const variants = values.map(v => {
      const rows = index[columnNumber]?.get(v.value);
      if (!rows || rows.length !== v.count) throw new Error("Stale semantic suggestion.");
      return { value: v.value, rows };
    });
    const id = `semantic-${i}`;
    suggestions.push({ id, column: columnNumber, variants, recommendedValue: target });
    decisions[id] = { status: "accepted", target };
  }
  return { suggestions, decisions };
}
