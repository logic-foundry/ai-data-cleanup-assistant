import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv, validateCsvFile, MAX_FILE_BYTES, MAX_ROWS, MAX_COLUMNS } from "../src/lib/csv.ts";

test("preserves leading zeros, whitespace, empty cells and formula-like text", () => {
  assert.deepEqual(parseCsv("id,name,note\r\n001, Alice ,\r\n002,,=1+1\r\n"), {
    headers: ["id", "name", "note"],
    rows: [["001", " Alice ", ""], ["002", "", "=1+1"]],
  });
});

test("handles a BOM, quoted commas, escaped quotes and embedded newlines", () => {
  assert.deepEqual(parseCsv('\uFEFFid,note\n001,"hello, ""Alice""\nnext line"'), {
    headers: ["id", "note"], rows: [["001", 'hello, "Alice"\nnext line']],
  });
});

test("supports a single column and skips only completely empty lines", () => {
  assert.deepEqual(parseCsv("name\n\nAlice\n \n"), { headers: ["name"], rows: [["Alice"], [" "]] });
  assert.deepEqual(parseCsv("a,b\n,\n"), { headers: ["a", "b"], rows: [["", ""]] });
});

test("rejects malformed quotes, inconsistent widths and unsupported input", () => {
  for (const input of ["", " \n", "a,b", 'a,b\n1,"unclosed', "a,b\n1", "a,b\n1,2,3", "a,a\n1,2", ",b\n1,2", "a,b\n\u0000,2"]) {
    assert.throws(() => parseCsv(input), Error, JSON.stringify(input));
  }
});

test("enforces row and column limits without silently truncating", () => {
  assert.equal(parseCsv(`id\n${Array(MAX_ROWS).fill("1").join("\n")}`).rows.length, MAX_ROWS);
  assert.throws(() => parseCsv(`id\n${Array(MAX_ROWS + 1).fill("1").join("\n")}`), /5,000/);
  const headers = Array.from({ length: MAX_COLUMNS + 1 }, (_, i) => `c${i}`).join(",");
  assert.throws(() => parseCsv(`${headers}\n${headers}`), /100 columns/);
});

test("validates file extension and byte size before reading", () => {
  validateCsvFile({ name: "DATA.CSV", size: MAX_FILE_BYTES });
  assert.throws(() => validateCsvFile({ name: "data.xlsx", size: 10 }), /extension/);
  assert.throws(() => validateCsvFile({ name: "data.csv", size: 0 }), /empty/);
  assert.throws(() => validateCsvFile({ name: "data.csv", size: MAX_FILE_BYTES + 1 }), /too large/);
});
