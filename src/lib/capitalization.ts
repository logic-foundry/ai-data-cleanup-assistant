import type { CsvData } from "./csv";
import type { CapitalizationGroup } from "./profile";

export type CapitalizationSuggestion = CapitalizationGroup & {
  id: string;
  recommendedValue: string;
};
export type CapitalizationDecision = { status: "accepted"; target: string } | { status: "rejected" };
export type CapitalizationDecisions = Record<string, CapitalizationDecision>;

export function suggestCapitalization(groups: CapitalizationGroup[]): CapitalizationSuggestion[] {
  return groups.map((group) => {
    const recommended = group.variants.reduce((best, variant) =>
      variant.rows.length > best.rows.length ? variant : best,
    );
    return { ...group, id: JSON.stringify([group.column, recommended.value.trim().toLowerCase()]), recommendedValue: recommended.value };
  });
}

export function capitalizationEdits(suggestion: CapitalizationSuggestion, target: string) {
  if (!suggestion.variants.some((variant) => variant.value === target)) {
    throw new Error("The target must be an existing spelling in this group.");
  }
  return suggestion.variants.flatMap((variant) => variant.value === target ? [] :
    variant.rows.map((row) => ({ row, column: suggestion.column, before: variant.value, after: target })),
  );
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
