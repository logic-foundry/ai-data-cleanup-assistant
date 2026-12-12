import Papa from "papaparse";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 5_000;
export const MAX_COLUMNS = 100;

export type CsvData = {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
};

export function validateCsvFile(file: { name: string; size: number }) {
  if (!file.name.toLowerCase().endsWith(".csv")) {
    throw new Error("Choose a file with a .csv extension.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is too large. Choose a CSV up to 2 MB.");
  }
  if (file.size === 0) throw new Error("This file is empty.");
}

export function parseCsv(text: string): CsvData {
  if (text.includes("\u0000")) {
    throw new Error("Choose a UTF-8 text CSV. This file contains unsupported binary or UTF-16 data.");
  }
  const result = Papa.parse<string[]>(text, {
    delimiter: ",",
    header: false,
    dynamicTyping: false,
    skipEmptyLines: true,
    preview: MAX_ROWS + 2,
  });
  if (result.errors.length) {
    throw new Error("The CSV has invalid quoting. Check quoted fields and try again.");
  }
  const [headers, ...rows] = result.data;
  if (!headers || headers.every((value) => !value.trim())) {
    throw new Error("The CSV is empty. Include a header row and at least one data row.");
  }
  if (headers.length > MAX_COLUMNS) {
    throw new Error(`Choose a CSV with no more than ${MAX_COLUMNS} columns.`);
  }
  if (headers.some((value) => !value.trim()) || new Set(headers).size !== headers.length) {
    throw new Error("Each column needs a non-empty, unique header.");
  }
  if (!rows.length) throw new Error("The CSV has headers but no data rows.");
  if (rows.length > MAX_ROWS) {
    throw new Error("Choose a CSV with no more than 5,000 data rows.");
  }
  const mismatch = rows.findIndex((row) => row.length !== headers.length);
  if (mismatch !== -1) {
    throw new Error(`Data row ${mismatch + 1} has a different field count (${rows[mismatch].length}) from the header (${headers.length}). Use commas between fields, including empty values.`);
  }
  return { headers, rows };
}
