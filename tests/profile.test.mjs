import assert from "node:assert/strict";
import test from "node:test";
import { profileCsv } from "../src/lib/profile.ts";

test("groups exact and capitalization-only duplicate rows together, with original row numbers", () => {
  const result = profileCsv({
    headers: ["name", "country"],
    rows: [["Tom Hardy", "UK"], ["tom hardy", "uk"], ["Tom Hardy", "UK"], ["Alice", "BR"], ["Alice", "BR"]],
  });
  assert.deepEqual(result.duplicates, [
    { rows: [1, 2, 3], match: "ignoring-capitalization-and-whitespace" },
    { rows: [4, 5], match: "exact" },
  ]);
  assert.deepEqual(result.capitalization, [
    { column: 0, variants: [{ value: "Tom Hardy", rows: [1, 3] }, { value: "tom hardy", rows: [2] }] },
    { column: 1, variants: [{ value: "UK", rows: [1, 3] }, { value: "uk", rows: [2] }] },
  ]);
});

test("matching names with different IDs flag capitalization but not duplicate records", () => {
  const result = profileCsv({ headers: ["id", "name"], rows: [["001", "Tom Hardy"], ["002", "tom hardy"]] });
  assert.deepEqual(result.duplicates, []);
  assert.equal(result.capitalization.length, 1);
  assert.equal(result.capitalization[0].column, 1);
});

test("preserves internal whitespace, punctuation, accents and leading zeros in comparisons", () => {
  const result = profileCsv({ headers: ["value"], rows: [["Tom"], ["T om"], ["Tóm"], ["Tom!"], ["001"], ["1"]] });
  assert.deepEqual(result, { duplicates: [], capitalization: [], missing: [] });
});

test("ignores entirely blank records, but detects repeated partially empty records", () => {
  const result = profileCsv({ headers: ["a", "b"], rows: [["", " "], ["", " "], ["Tom", ""], ["Tom", ""]] });
  assert.deepEqual(result, { duplicates: [{ rows: [3, 4], match: "exact" }], capitalization: [], missing: [{ column: 0, rows: [1, 2] }, { column: 1, rows: [1, 2, 3, 4] }] });
});

test("never compares values across columns and repeated identical spelling is not a case issue", () => {
  const result = profileCsv({ headers: ["first", "last"], rows: [["Tom", "tom"], ["Tom", "hardy"]] });
  assert.deepEqual(result, { duplicates: [], capitalization: [], missing: [] });
});

test("row keys cannot collide on separators or embedded newlines", () => {
  const result = profileCsv({ headers: ["a", "b"], rows: [["a,b", "c"], ["a", "b,c"], ["a\nb", "c"], ["a", "b\nc"]] });
  assert.deepEqual(result.duplicates, []);
});

test("analyzes rows beyond the preview and leaves source values unchanged", () => {
  const data = { headers: ["name"], rows: Array.from({ length: 25 }, (_, i) => [`Person ${i}`]) };
  data.rows.push(["PERSON 0"]);
  const original = structuredClone(data);
  data.rows.forEach(Object.freeze);
  Object.freeze(data.rows);
  const result = profileCsv(data);
  assert.deepEqual(result.duplicates, [{ rows: [1, 26], match: "ignoring-capitalization-and-whitespace" }]);
  assert.deepEqual(data, original);
});

test("empty input has no issues", () => {
  assert.deepEqual(profileCsv({ headers: ["name"], rows: [] }), { duplicates: [], capitalization: [], missing: [] });
});

test("automatically ignores surrounding whitespace in duplicate comparisons across all columns", () => {
  const data = { headers: ["id", "name", "country"], rows: [[" 001", "Tom Hardy ", "UK"], ["001 ", " tom hardy", "\tuk\n"]] };
  const snapshot = structuredClone(data);
  data.rows.forEach(Object.freeze);
  const result = profileCsv(data);
  assert.deepEqual(result.duplicates, [{ rows: [1, 2], match: "ignoring-capitalization-and-whitespace" }]);
  assert.deepEqual(result.capitalization.map(group => group.column), [1, 2]);
  assert.deepEqual(result.capitalization[0].variants, [{ value: "Tom Hardy ", rows: [1] }, { value: " tom hardy", rows: [2] }]);
  assert.deepEqual(data, snapshot);
});

test("John and Anna use the same generic capitalization rule regardless of header names", () => {
  for (const header of ["email", "value", "anything"]) {
    const result = profileCsv({ headers: ["id", header], rows: [["1", "JOHN.SMITH@EXAMPLE.COM "], ["3", "john.smith@example.com"], ["9", "anna.mueller@example.com"], ["10", "ANNA.MUELLER@example.com"]] });
    assert.equal(result.duplicates.length, 0);
    assert.equal(result.capitalization.length, 2);
    assert.deepEqual(result.capitalization[0].variants.map(variant => variant.rows), [[1], [2]]);
  }
});

test("whitespace differences alone can match duplicate rows without creating capitalization suggestions", () => {
  const result = profileCsv({ headers: ["name"], rows: [["Tom"], [" Tom "], ["\u00a0Tom\t"]] });
  assert.deepEqual(result.duplicates, [{ rows: [1, 2, 3], match: "ignoring-capitalization-and-whitespace" }]);
  assert.deepEqual(result.capitalization, []);
});

test("missing values are grouped by column with one-based data-row numbers", () => {
  const result = profileCsv({ headers: ["name", "email", "note"], rows: [["Tom", "", " "], ["", "a@example.com", "ok"], ["Anna", "\t\r\n", "\u00a0"]] });
  assert.deepEqual(result.missing, [
    { column: 0, rows: [2] },
    { column: 1, rows: [1, 3] },
    { column: 2, rows: [1, 3] },
  ]);
  assert.equal(result.missing.reduce((count, group) => count + group.rows.length, 0), 5);
});

test("nonempty placeholders, numeric zero, false, and text containing spaces are not missing", () => {
  const values = ["0", "false", "N/A", "null", "unknown", " NaN ", "Tom Hardy", "-", "none"];
  assert.deepEqual(profileCsv({ headers: ["value"], rows: values.map(value => [value]) }).missing, []);
});

test("full-file missing detection covers 5,000 rows without mutating frozen input", () => {
  const data = { headers: ["empty", "name", "note"], rows: Array.from({ length: 5_000 }, (_, index) => Object.freeze(["", `Person ${index}`, index === 4_999 ? " " : "ok"])) };
  Object.freeze(data.rows);
  const result = profileCsv(data);
  assert.equal(result.missing.length, 2);
  assert.equal(result.missing[0].rows.length, 5_000);
  assert.equal(result.missing[0].rows[4_999], 5_000);
  assert.deepEqual(result.missing[1], { column: 2, rows: [5_000] });
  assert.equal(data.rows[4_999][2], " ");
});
