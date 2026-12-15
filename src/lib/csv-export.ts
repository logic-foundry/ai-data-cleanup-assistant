import Papa from "papaparse";
import type { CsvData } from "./csv";

// Also catch formula prefixes after whitespace and leading tab/newline controls.
const FORMULA_PREFIX = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/;
const UTF8_BOM = "\uFEFF";

function countFormulaCells(records: readonly (readonly string[])[]): number {
  let count = 0;
  for (const row of records) {
    for (const value of row) {
      if (FORMULA_PREFIX.test(value)) count++;
    }
  }
  return count;
}

export function prepareCsvExport(data: CsvData, sourceName: string, protectFormulae = true, excluded?: ReadonlySet<number>) {
  const records: (readonly string[])[] = [data.headers];
  data.rows.forEach((row, index) => { if (!excluded?.has(index + 1)) records.push(row); });
  const csv = Papa.unparse(records, {
    delimiter: ",",
    newline: "\r\n",
    quotes: true,
    skipEmptyLines: false,
    escapeFormulae: protectFormulae ? FORMULA_PREFIX : false,
  });
  const baseName = sourceName.replace(/\.csv$/i, "") || "data";
  return {
    text: UTF8_BOM + csv,
    fileName: `${baseName}-reviewed.csv`,
    protectedCells: protectFormulae ? countFormulaCells(records) : 0,
  };
}
