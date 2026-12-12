import assert from "node:assert/strict";
import test from "node:test";
import { profileCsv } from "../src/lib/profile.ts";

test("groups exact and capitalization-only duplicate rows together, with original row numbers", () => {
  const result = profileCsv({
    headers: ["name", "country"],
    rows: [["Tom Hardy", "UK"], ["tom hardy", "uk"], ["Tom Hardy", "UK"], ["Alice", "BR"], ["Alice", "BR"]],
  });
  assert.deepEqual(result.duplicates, [
    { rows: [1, 2, 3], match: "ignoring-capitalization" },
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

test("preserves whitespace, punctuation, accents and leading zeros in comparisons", () => {
  const result = profileCsv({ headers: ["value"], rows: [["Tom"], [" Tom"], ["Tóm"], ["Tom!"], ["001"], ["1"]] });
  assert.deepEqual(result, { duplicates: [], capitalization: [] });
});

test("ignores entirely blank records, but detects repeated partially empty records", () => {
  const result = profileCsv({ headers: ["a", "b"], rows: [["", " "], ["", " "], ["Tom", ""], ["Tom", ""]] });
  assert.deepEqual(result, { duplicates: [{ rows: [3, 4], match: "exact" }], capitalization: [] });
});

test("never compares values across columns and repeated identical spelling is not a case issue", () => {
  const result = profileCsv({ headers: ["first", "last"], rows: [["Tom", "tom"], ["Tom", "hardy"]] });
  assert.deepEqual(result, { duplicates: [], capitalization: [] });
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
  assert.deepEqual(result.duplicates, [{ rows: [1, 26], match: "ignoring-capitalization" }]);
  assert.deepEqual(data, original);
});

test("empty input has no issues", () => {
  assert.deepEqual(profileCsv({ headers: ["name"], rows: [] }), { duplicates: [], capitalization: [] });
});
