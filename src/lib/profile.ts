import type { CsvData } from "./csv";

export type DuplicateGroup = {
  rows: number[];
  match: "exact" | "ignoring-capitalization";
};

export type CapitalizationGroup = {
  column: number;
  variants: { value: string; rows: number[] }[];
};

export type CsvProfile = {
  duplicates: DuplicateGroup[];
  capitalization: CapitalizationGroup[];
};

/** Row numbers are one-based data rows, excluding the header and skipped empty lines. */
export function profileCsv(data: CsvData): CsvProfile {
  const rowGroups = new Map<string, number[]>();
  const columns = data.headers.map(() => new Map<string, Map<string, number[]>>());

  data.rows.forEach((row, index) => {
    const rowNumber = index + 1;
    // Empty records do not provide evidence of duplicate identity.
    if (row.some((value) => value.trim() !== "")) {
      const key = JSON.stringify(row.map((value) => value.toLowerCase()));
      const matches = rowGroups.get(key);
      if (matches) matches.push(rowNumber);
      else rowGroups.set(key, [rowNumber]);
    }

    row.forEach((value, column) => {
      if (!value.trim()) return;
      const key = value.toLowerCase();
      let variants = columns[column].get(key);
      if (!variants) {
        variants = new Map();
        columns[column].set(key, variants);
      }
      const matches = variants.get(value);
      if (matches) matches.push(rowNumber);
      else variants.set(value, [rowNumber]);
    });
  });

  const duplicates: DuplicateGroup[] = [];
  for (const rows of rowGroups.values()) {
    if (rows.length < 2) continue;
    const first = data.rows[rows[0] - 1];
    const exact = rows.every((rowNumber) =>
      data.rows[rowNumber - 1].every((value, column) => value === first[column]),
    );
    duplicates.push({ rows, match: exact ? "exact" : "ignoring-capitalization" });
  }

  const capitalization: CapitalizationGroup[] = [];
  columns.forEach((groups, column) => {
    for (const variants of groups.values()) {
      if (variants.size < 2) continue;
      capitalization.push({
        column,
        variants: Array.from(variants, ([value, rows]) => ({ value, rows })),
      });
    }
  });
  return { duplicates, capitalization };
}
