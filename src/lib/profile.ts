import type { CsvData } from "./csv-data";

export type DuplicateGroup = {
  rows: number[];
  match: "exact" | "ignoring-capitalization-and-whitespace";
};

export type CapitalizationGroup = {
  column: number;
  variants: { value: string; rows: number[] }[];
};

export type CsvProfile = {
  duplicates: DuplicateGroup[];
  capitalization: CapitalizationGroup[];
  missing: { column: number; rows: number[] }[];
};

/** Row numbers are one-based data rows, excluding the header and skipped empty lines. */
export function profileCsv(data: CsvData, distinct?: Map<string, number[]>[], collectColumn: (column: number) => boolean = () => true): CsvProfile {
  const rowGroups = new Map<string, number[]>();
  const columns = data.headers.map(() => new Map<string, Map<string, number[]>>());
  const missingRows: number[][] = data.headers.map(() => []);

  for (let index = 0; index < data.rows.length; index++) {
    const row = data.rows[index];
    const rowNumber = index + 1;
    const normalized = new Array<string>(row.length);
    let nonempty = false;
    for (let column = 0; column < row.length; column++) {
      const value = row[column];
      const trimmed = value.trim();
      const key = trimmed.toLowerCase();
      normalized[column] = key;
      if (!trimmed) {
        missingRows[column].push(rowNumber);
        continue;
      }
      nonempty = true;
      let variants = columns[column].get(key);
      if (!variants) {
        variants = new Map();
        columns[column].set(key, variants);
      }
      const matches = variants.get(value);
      if (matches) matches.push(rowNumber);
      else variants.set(value, [rowNumber]);
    }
    // Empty records do not provide evidence of duplicate identity.
    if (nonempty) {
      const key = JSON.stringify(normalized);
      const matches = rowGroups.get(key);
      if (matches) matches.push(rowNumber);
      else rowGroups.set(key, [rowNumber]);
    }
  }

  const duplicates: DuplicateGroup[] = [];
  for (const rows of rowGroups.values()) {
    if (rows.length < 2) continue;
    const first = data.rows[rows[0] - 1];
    const exact = rows.every((rowNumber) =>
      data.rows[rowNumber - 1].every((value, column) => value === first[column]),
    );
    duplicates.push({ rows, match: exact ? "exact" : "ignoring-capitalization-and-whitespace" });
  }

  const capitalization: CapitalizationGroup[] = [];
  columns.forEach((groups, column) => {
    if (distinct && collectColumn(column)) {
      const values = new Map<string, number[]>();
      for (const variants of groups.values()) {
        for (const [value, rows] of variants) values.set(value, rows);
      }
      distinct[column] = values;
    }
    for (const variants of groups.values()) {
      // Whitespace alone is ignored, not offered as a capitalization edit.
      let first: string | undefined;
      let different = false;
      for (const value of variants.keys()) {
        const trimmed = value.trim();
        if (first === undefined) first = trimmed;
        else if (trimmed !== first) { different = true; break; }
      }
      if (!different) continue;
      capitalization.push({
        column,
        variants: Array.from(variants, ([value, rows]) => ({ value, rows })),
      });
    }
  });
  const missing = missingRows.flatMap((rows, column) => rows.length ? [{ column, rows }] : []);
  return { duplicates, capitalization, missing };
}
