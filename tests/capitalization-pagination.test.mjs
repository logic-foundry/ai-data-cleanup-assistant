import assert from "node:assert/strict";
import test from "node:test";
import { capitalizationEdits, capitalizationEditsPage, countCapitalizationEdits, applyCapitalizationDecisions } from "../src/lib/capitalization.ts";

const suggestion = {
  id: "name-tom", column: 1, recommendedValue: "Tom",
  variants: [
    { value: "tom", rows: [1, 2, 3] },
    { value: "Tom", rows: [4, 5] },
    { value: "TOM", rows: [6, 7, 8, 9] },
    { value: "tOm", rows: [] },
  ],
};

test("pages cross spelling variants, skip the target, and preserve full-stream order", () => {
  const expected = [...capitalizationEdits(suggestion, "Tom")];
  assert.equal(countCapitalizationEdits(suggestion, "Tom"), 7);
  const pages = [0, 1, 2, 3].map(page => capitalizationEditsPage(suggestion, "Tom", page, 2));
  assert.deepEqual(pages.flatMap(page => page.edits), expected);
  assert.ok(pages.every(page => page.totalEdits === 7));
  assert.deepEqual(pages[1].edits.map(edit => edit.row), [3, 6]);
  assert.equal(pages[3].edits.length, 1);
});

test("handles first/last pages, exact boundaries, size one, and pages past the end", () => {
  assert.equal(capitalizationEditsPage(suggestion, "Tom", 0, 20).edits.length, 7);
  assert.equal(capitalizationEditsPage(suggestion, "Tom", 6, 1).edits[0].row, 9);
  assert.deepEqual(capitalizationEditsPage(suggestion, "Tom", 7, 1), { edits: [], totalEdits: 7 });
  assert.deepEqual(capitalizationEditsPage(suggestion, "Tom", 1, 7), { edits: [], totalEdits: 7 });
  assert.deepEqual(capitalizationEditsPage(suggestion, "Tom", 100, 10), { edits: [], totalEdits: 7 });
});

test("empty edit results retain zero counts and invalid targets are rejected", () => {
  const unchanged = { ...suggestion, variants: [{ value: "Tom", rows: [1, 2] }] };
  assert.deepEqual(capitalizationEditsPage(unchanged, "Tom", 0, 10), { edits: [], totalEdits: 0 });
  assert.deepEqual([...capitalizationEdits(unchanged, "Tom")], []);
  assert.throws(() => capitalizationEditsPage(suggestion, "invented", 0, 10), /existing spelling/);
  assert.throws(() => countCapitalizationEdits(suggestion, "invented"), /existing spelling/);
  assert.throws(() => capitalizationEdits(suggestion, "invented").next(), /existing spelling/);
  assert.throws(() => capitalizationEditsPage({ ...suggestion, variants: [] }, "Tom", 0, 10), /existing spelling/);
});

test("rejects invalid page numbers, page sizes, and unsafe page offsets", () => {
  for (const page of [-1, 0.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => capitalizationEditsPage(suggestion, "Tom", page, 10), RangeError);
  }
  for (const size of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => capitalizationEditsPage(suggestion, "Tom", 0, size), RangeError);
  }
  assert.throws(() => capitalizationEditsPage(suggestion, "Tom", Number.MAX_SAFE_INTEGER, 2), RangeError);
});

test("late-page preview reads only the requested rows, not the skipped million", () => {
  let reads = 0;
  const virtualRows = new Proxy({ length: 1_000_000 }, {
    get(target, key) {
      if (key === "length") return target.length;
      assert.match(String(key), /^\d+$/);
      reads++;
      return Number(key) + 1;
    },
  });
  const large = { ...suggestion, variants: [{ value: "tom", rows: virtualRows }, { value: "Tom", rows: [] }] };
  const result = capitalizationEditsPage(large, "Tom", 99_999, 10);
  assert.equal(result.totalEdits, 1_000_000);
  assert.deepEqual(result.edits.map(edit => edit.row), Array.from({ length: 10 }, (_, i) => 999_991 + i));
  assert.equal(reads, 10);
  assert.deepEqual(capitalizationEditsPage(large, "Tom", 100_000, 10), { edits: [], totalEdits: 1_000_000 });
  assert.equal(reads, 10);
  reads = 0;
  const stream = capitalizationEdits(large, "Tom");
  assert.equal(reads, 0);
  assert.equal(stream.next().value.row, 1);
  assert.equal(reads, 1);
  stream.return();
});

test("acceptance corrects all 50,000 affected cells after visiting only a late preview page", () => {
  const total = 50_000;
  const data = { headers: ["id", "name"], rows: Array.from({ length: total + 1 }, (_, i) => Object.freeze([String(i), i === total ? "Tom" : i < total / 2 ? "tom" : "TOM"])) };
  Object.freeze(data.rows);
  const full = { ...suggestion, variants: [
    { value: "tom", rows: Array.from({ length: total / 2 }, (_, i) => i + 1) },
    { value: "Tom", rows: [total + 1] },
    { value: "TOM", rows: Array.from({ length: total / 2 }, (_, i) => total / 2 + i + 1) },
  ] };
  assert.equal(capitalizationEditsPage(full, "Tom", 4_999, 10).edits.length, 10);
  for (const decisions of [{}, { [full.id]: { status: "rejected" } }]) {
    const result = applyCapitalizationDecisions(data, [full], decisions);
    assert.ok(result.rows.every((row, index) => row === data.rows[index]));
  }
  const accepted = applyCapitalizationDecisions(data, [full], { [full.id]: { status: "accepted", target: "Tom" } });
  assert.ok(accepted.rows.every(row => row[1] === "Tom"));
  assert.equal(data.rows[0][1], "tom");
  assert.equal(data.rows[total - 1][1], "TOM");
  assert.strictEqual(accepted.rows[total], data.rows[total]);
  assert.notStrictEqual(accepted.rows[0], data.rows[0]);
});

test("a stale edit late in the stream throws without mutating the original", () => {
  const data = { headers: ["id", "name"], rows: [["1", "tom"], ["2", "different"]] };
  const stale = { ...suggestion, variants: [{ value: "Tom", rows: [] }, { value: "tom", rows: [1, 2] }] };
  const snapshot = structuredClone(data);
  assert.throws(() => applyCapitalizationDecisions(data, [stale], { [stale.id]: { status: "accepted", target: "Tom" } }), /no longer matches/);
  assert.deepEqual(data, snapshot);
});
