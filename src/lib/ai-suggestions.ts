import type { CsvData } from "./csv";

export const AI_LIMITS = { columns: 8, values: 20, text: 80, rules: 12, bytes: 64_000 };
export const AI_COOLDOWN_SECONDS = 10;
export type AiColumn = { column: number; name: string; missing: number; omitted: number; values: { value: string; count: number }[] };
export type AiSummary = { rowCount: number; columns: AiColumn[] };
export type AiRule = { column: number; sources: string[]; target: string; reason: string; confidence: "low" | "medium" | "high" };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
function text(value: unknown, limit = AI_LIMITS.text): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit;
}

export function summarizeAiColumn(data: CsvData, column: number): AiColumn {
  if (!integer(column, 0, data.headers.length - 1)) throw new Error("Unknown column.");
  const counts = new Map<string, number>();
  let missing = 0;
  for (const row of data.rows) {
    const value = row[column];
    if (!value.trim()) missing++;
    else counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const values = Array.from(counts, ([value, count]) => ({ value, count }))
    .filter(item => item.value.length <= AI_LIMITS.text).slice(0, AI_LIMITS.values);
  return { column, name: data.headers[column], missing, omitted: counts.size - values.length, values };
}

export function validateAiSummary(input: unknown): AiSummary {
  if (!record(input) || !integer(input.rowCount, 1, 5_000) || !Array.isArray(input.columns) || input.columns.length < 1 || input.columns.length > AI_LIMITS.columns) throw new Error("Invalid AI summary.");
  const seen = new Set<number>();
  const columns = input.columns.map((item): AiColumn => {
    if (!record(item) || !integer(item.column, 0, 99) || seen.has(item.column) || !text(item.name) || !integer(item.missing, 0, input.rowCount as number) || !integer(item.omitted, 0, 5_000) || !Array.isArray(item.values) || item.values.length < 2 || item.values.length > AI_LIMITS.values) throw new Error("Invalid column summary.");
    seen.add(item.column);
    const distinct = new Set<string>();
    const values = item.values.map((entry) => {
      if (!record(entry) || !text(entry.value) || distinct.has(entry.value) || !integer(entry.count, 1, input.rowCount as number)) throw new Error("Invalid value summary.");
      distinct.add(entry.value);
      return { value: entry.value, count: entry.count };
    });
    if (values.reduce((sum, entry) => sum + entry.count, item.missing) > (input.rowCount as number)) throw new Error("Invalid value counts.");
    return { column: item.column, name: item.name, missing: item.missing, omitted: item.omitted, values };
  });
  return { rowCount: input.rowCount, columns };
}

export function validateAiRules(input: unknown, summary: AiSummary): AiRule[] {
  if (!record(input) || !Array.isArray(input.suggestions) || input.suggestions.length > AI_LIMITS.rules) throw new Error("Invalid AI suggestions.");
  const used = new Set<string>();
  const rules = input.suggestions.map((item): AiRule => {
    if (!record(item) || !integer(item.column, 0, 99) || !text(item.target) || !text(item.reason, 400) || typeof item.confidence !== "string" || !["low", "medium", "high"].includes(item.confidence) || !Array.isArray(item.sources) || item.sources.length < 1 || item.sources.length > AI_LIMITS.values) throw new Error("Invalid AI rule.");
    const column = summary.columns.find(column => column.column === item.column);
    const allowed = new Set(column?.values.map(entry => entry.value));
    if (!column || !allowed.has(item.target)) throw new Error("AI suggested an unknown target or column.");
    const sources: string[] = item.sources.map((source: unknown) => {
      const key = JSON.stringify([item.column, source]);
      if (!text(source) || source === item.target || !allowed.has(source) || used.has(key)) throw new Error("AI suggested an unknown, repeated or conflicting source.");
      used.add(key);
      return source;
    });
    return { column: item.column, sources, target: item.target, reason: item.reason, confidence: item.confidence as AiRule["confidence"] };
  });
  // Disallow chains/cycles, so decisions cannot depend on application order.
  if (rules.some(rule => used.has(JSON.stringify([rule.column, rule.target])))) throw new Error("AI suggested conflicting mappings.");
  return rules;
}

export function aiRulePreview(data: CsvData, rule: AiRule) {
  const sources = new Set(rule.sources);
  let total = 0;
  const sample: { row: number; before: string; after: string }[] = [];
  data.rows.forEach((row, index) => {
    if (!sources.has(row[rule.column])) return;
    total++;
    if (sample.length < 10) sample.push({ row: index + 1, before: row[rule.column], after: rule.target });
  });
  return { total, sample };
}

export function applyAiRules(data: CsvData, rules: AiRule[]): CsvData {
  if (!rules.length) return data;
  const mappings = new Map<number, Map<string, string>>();
  for (const rule of rules) {
    if (!integer(rule.column, 0, data.headers.length - 1) || !data.rows.some(row => row[rule.column] === rule.target)) throw new Error("AI rule does not match this dataset.");
    const column = mappings.get(rule.column) ?? new Map<string, string>();
    for (const source of rule.sources) {
      if (!source.trim() || source === rule.target || column.has(source) || !data.rows.some(row => row[rule.column] === source)) throw new Error("Invalid or stale AI source.");
      column.set(source, rule.target);
    }
    mappings.set(rule.column, column);
  }
  for (const column of mappings.values()) {
    if (Array.from(column.values()).some(target => column.has(target))) throw new Error("Conflicting AI mappings.");
  }
  return { headers: data.headers, rows: data.rows.map(row => {
    let copy: string[] | undefined;
    for (const [column, mapping] of mappings) {
      const target = mapping.get(row[column]);
      if (target === undefined) continue;
      copy ??= [...row];
      copy[column] = target;
    }
    return copy ?? row;
  }) };
}
