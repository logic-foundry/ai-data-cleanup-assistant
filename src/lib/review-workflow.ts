import type { CsvData } from "./csv-data";
import { profileCsv } from "./profile.ts";
import { applyCapitalizationDecisions, type CapitalizationSuggestion, type CapitalizationDecisions } from "./capitalization.ts";
import { eligibleContext, type CandidateIndex, type SemanticResult, type Candidates } from "./semantic.ts";

export type SemanticReviewState = { candidates: Candidates; result: SemanticResult; accepted: number[] };
export type CsvAnalysis = ReturnType<typeof analyzeCsv>;

/** Build local checks and the semantic index in one profiling pass. */
export function analyzeCsv(data: CsvData) {
  const index: CandidateIndex = [];
  const profile = profileCsv(data, index, column => eligibleContext(data.headers[column]));
  return { profile, index };
}

export function localReview(original: CsvData, analysis: CsvAnalysis, suggestions: CapitalizationSuggestion[], decisions: CapitalizationDecisions) {
  if (!suggestions.some(suggestion => decisions[suggestion.id]?.status === "accepted")) {
    return { data: original, analysis };
  }
  const data = applyCapitalizationDecisions(original, suggestions, decisions);
  return { data, analysis: data === original ? analysis : analyzeCsv(data) };
}

/** Structural sharing lets sparse edits skip untouched rows without scanning cells. */
export function countChangedCells(original: CsvData, working: CsvData) {
  if (original === working) return 0;
  let count = 0;
  for (let row = 0; row < working.rows.length; row++) {
    if (working.rows[row] === original.rows[row]) continue;
    for (let column = 0; column < working.rows[row].length; column++) {
      if (working.rows[row][column] !== original.rows[row][column]) count++;
    }
  }
  return count;
}
