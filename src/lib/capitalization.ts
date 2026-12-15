import type { CsvData } from "./csv-data";
import type { CapitalizationGroup } from "./profile";

export type CapitalizationSuggestion = CapitalizationGroup & {
  id: string;
  recommendedValue: string;
};
export type CapitalizationDecision = { status: "accepted"; target: string } | { status: "rejected" };
export type CapitalizationDecisions = Record<string, CapitalizationDecision>;

export function capitalizationReviewCounts(suggestions: CapitalizationSuggestion[], decisions: CapitalizationDecisions) {
  const counts = { pending: 0, accepted: 0, rejected: 0 };
  for (const suggestion of suggestions) counts[decisions[suggestion.id]?.status ?? "pending"]++;
  return counts;
}

export function suggestCapitalization(groups: CapitalizationGroup[]): CapitalizationSuggestion[] {
  return groups.map((group) => {
    const recommended = group.variants.reduce((best, variant) =>
      variant.rows.length > best.rows.length ? variant : best,
    );
    return { ...group, id: JSON.stringify([group.column, recommended.value.trim().toLowerCase()]), recommendedValue: recommended.value };
  });
}

function validateTarget(suggestion: CapitalizationSuggestion, target: string) {
  if (!suggestion.variants.some((variant) => variant.value === target)) {
    throw new Error("The target must be an existing spelling in this group.");
  }
}

type SpellingVariant = CapitalizationSuggestion["variants"][number];
export type CapitalizationEdit = { row: number; column: number; before: string; after: string };

function editAt(suggestion: CapitalizationSuggestion, target: string, variant: SpellingVariant, index: number): CapitalizationEdit {
  return { row: variant.rows[index], column: suggestion.column, before: variant.value, after: target };
}

export function countCapitalizationEdits(suggestion: CapitalizationSuggestion, target: string): number {
  validateTarget(suggestion, target);
  return suggestion.variants.reduce((count, variant) => count + (variant.value === target ? 0 : variant.rows.length), 0);
}

/** Stream every correction independently of the pages visited in the UI. */
export function* capitalizationEdits(suggestion: CapitalizationSuggestion, target: string): Generator<CapitalizationEdit> {
  validateTarget(suggestion, target);
  for (const variant of suggestion.variants) {
    if (variant.value === target) continue;
    for (let index = 0; index < variant.rows.length; index++) {
      yield editAt(suggestion, target, variant, index);
    }
  }
}

/** Zero-based pages. Invalid parameters throw; pages beyond the end return no edits. */
export function capitalizationEditsPage(suggestion: CapitalizationSuggestion, target: string, page: number, pageSize: number): { edits: CapitalizationEdit[]; totalEdits: number } {
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize <= 0 || page > Math.floor(Number.MAX_SAFE_INTEGER / pageSize)) {
    throw new RangeError("Use a non-negative safe integer page and a positive safe integer page size with a safe offset.");
  }
  const totalEdits = countCapitalizationEdits(suggestion, target);
  const edits: CapitalizationEdit[] = [];
  let offset = page * pageSize;
  if (offset >= totalEdits) return { edits, totalEdits };
  for (const variant of suggestion.variants) {
    if (variant.value === target) continue;
    if (offset >= variant.rows.length) {
      offset -= variant.rows.length;
      continue;
    }
    for (let index = offset; index < variant.rows.length && edits.length < pageSize; index++) {
      edits.push(editAt(suggestion, target, variant, index));
    }
    if (edits.length === pageSize) break;
    offset = 0;
  }
  return { edits, totalEdits };
}

/** Copy changed rows on first write; all consumers must treat shared data as read-only. */
export function applyCapitalizationDecisions(original: CsvData, suggestions: CapitalizationSuggestion[], decisions: CapitalizationDecisions): CsvData {
  const rows = [...original.rows];
  const changedRows = new Map<number, string[]>();
  for (const suggestion of suggestions) {
    const decision = decisions[suggestion.id];
    if (decision?.status !== "accepted") continue;
    for (const edit of capitalizationEdits(suggestion, decision.target)) {
      if (original.rows[edit.row - 1]?.[edit.column] !== edit.before) {
        throw new Error("The suggestion no longer matches the original CSV.");
      }
      const rowIndex = edit.row - 1;
      let row = changedRows.get(rowIndex);
      if (!row) {
        row = [...original.rows[rowIndex]];
        changedRows.set(rowIndex, row);
        rows[rowIndex] = row;
      }
      row[edit.column] = edit.after;
    }
  }
  return { headers: original.headers, rows };
}
