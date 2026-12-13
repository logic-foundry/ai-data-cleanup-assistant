import assert from "node:assert/strict";
import test from "node:test";
import { profileCsv } from "../src/lib/profile.ts";
import { suggestCapitalization, capitalizationEdits, applyCapitalizationDecisions } from "../src/lib/capitalization.ts";

const original = {
  headers: ["id", "name", "country"],
  rows: [["001", "Tom Hardy", "UK"], ["002", "tom hardy", "uk"], ["003", "Tom Hardy", "uk"]],
};
const suggestions = suggestCapitalization(profileCsv(original).capitalization);

test("suggests the most frequent existing value, breaking ties by first occurrence", () => {
  assert.equal(suggestions[0].recommendedValue, "Tom Hardy");
  assert.equal(suggestions[1].recommendedValue, "uk");
  const tie = suggestCapitalization(profileCsv({ headers: ["name"], rows: [["tom"], ["Tom"]] }).capitalization);
  assert.equal(tie[0].recommendedValue, "tom");
});

test("before/after preview lists exactly the cells changed on acceptance", () => {
  assert.deepEqual([...capitalizationEdits(suggestions[0], "Tom Hardy")], [
    { row: 2, column: 1, before: "tom hardy", after: "Tom Hardy" },
  ]);
  const result = applyCapitalizationDecisions(original, suggestions, { [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" } });
  assert.deepEqual(result.rows, [["001", "Tom Hardy", "UK"], ["002", "Tom Hardy", "uk"], ["003", "Tom Hardy", "uk"]]);
});

test("pending and rejected suggestions never change values", () => {
  assert.deepEqual(applyCapitalizationDecisions(original, suggestions, {}), original);
  assert.deepEqual(applyCapitalizationDecisions(original, suggestions, { [suggestions[0].id]: { status: "rejected" } }), original);
});

test("accepts an alternative spelling and composes independent column decisions", () => {
  const result = applyCapitalizationDecisions(original, suggestions, {
    [suggestions[0].id]: { status: "accepted", target: "tom hardy" },
    [suggestions[1].id]: { status: "accepted", target: "UK" },
  });
  assert.deepEqual(result.rows, [["001", "tom hardy", "UK"], ["002", "tom hardy", "UK"], ["003", "tom hardy", "UK"]]);
});

test("rejects invented values and stale source cells", () => {
  assert.throws(() => capitalizationEdits(suggestions[0], "TOM HARDY").next(), /existing spelling/);
  assert.throws(() => applyCapitalizationDecisions({ ...original, rows: [["001", "Tom Hardy", "UK"], ["002", "Different", "uk"]] }, suggestions,
    { [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" } }), /no longer matches/);
});

test("reversing a decision restores its original cells without reversing another group", () => {
  const decisions = { [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" }, [suggestions[1].id]: { status: "accepted", target: "UK" } };
  const accepted = applyCapitalizationDecisions(original, suggestions, decisions);
  const remaining = { [suggestions[1].id]: decisions[suggestions[1].id] };
  const reviewedAgain = applyCapitalizationDecisions(original, suggestions, remaining);
  assert.equal(accepted.rows[1][1], "Tom Hardy");
  assert.equal(reviewedAgain.rows[1][1], "tom hardy");
  assert.equal(reviewedAgain.rows[1][2], "UK");
});

test("does not mutate original data and applies to rows beyond the preview", () => {
  const data = { headers: ["name"], rows: Array.from({ length: 25 }, () => ["Tom"]) };
  data.rows.push(["tom"]);
  const snapshot = structuredClone(data);
  data.rows.forEach(Object.freeze);
  Object.freeze(data.rows);
  const groups = suggestCapitalization(profileCsv(data).capitalization);
  const result = applyCapitalizationDecisions(data, groups, { [groups[0].id]: { status: "accepted", target: "Tom" } });
  assert.equal(result.rows[25][0], "Tom");
  assert.deepEqual(data, snapshot);
});

test("approved capitalization is reflected in recomputed checks", () => {
  const data = { headers: ["name"], rows: [["Tom"], ["tom"]] };
  const groups = suggestCapitalization(profileCsv(data).capitalization);
  const working = applyCapitalizationDecisions(data, groups, { [groups[0].id]: { status: "accepted", target: "Tom" } });
  const profile = profileCsv(working);
  assert.deepEqual(profile.capitalization, []);
  assert.deepEqual(profile.duplicates, [{ rows: [1, 2], match: "exact" }]);
});

test("copy-on-write shares unchanged rows and headers while isolating edited rows", () => {
  const data = structuredClone(original);
  data.rows.forEach(Object.freeze);
  Object.freeze(data.rows);
  Object.freeze(data.headers);
  Object.freeze(data);
  const result = applyCapitalizationDecisions(data, suggestions, {
    [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" },
  });
  assert.notStrictEqual(result.rows, data.rows);
  assert.strictEqual(result.headers, data.headers);
  assert.strictEqual(result.rows[0], data.rows[0]);
  assert.notStrictEqual(result.rows[1], data.rows[1]);
  assert.strictEqual(result.rows[2], data.rows[2]);
  assert.equal(result.rows[1][1], "Tom Hardy");
  assert.deepEqual(data, original);
  // Read-only downstream profiling must also work with shared frozen rows.
  assert.doesNotThrow(() => profileCsv(result));
});

test("pending and rejected decisions share every original row", () => {
  for (const decisions of [{}, { [suggestions[0].id]: { status: "rejected" } }]) {
    const result = applyCapitalizationDecisions(original, suggestions, decisions);
    assert.notStrictEqual(result.rows, original.rows);
    original.rows.forEach((row, index) => assert.strictEqual(result.rows[index], row));
  }
});

test("multiple approved edits to one row preserve all edits without affecting other working views", () => {
  const firstView = applyCapitalizationDecisions(original, suggestions, {
    [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" },
  });
  const result = applyCapitalizationDecisions(original, suggestions, {
    [suggestions[0].id]: { status: "accepted", target: "Tom Hardy" },
    [suggestions[1].id]: { status: "accepted", target: "UK" },
  });
  assert.deepEqual(result.rows[1], ["002", "Tom Hardy", "UK"]);
  assert.notStrictEqual(result.rows[1], original.rows[1]);
  assert.notStrictEqual(result.rows[1], firstView.rows[1]);
  assert.equal(firstView.rows[1][2], "uk");
  assert.deepEqual(original.rows[1], ["002", "tom hardy", "uk"]);
});

test("whitespace-normalized matches keep exact originals for approved edits and reversal", () => {
  const data = { headers: ["value"], rows: [["JOHN.SMITH@EXAMPLE.COM "], ["john.smith@example.com"]] };
  const groups = suggestCapitalization(profileCsv(data).capitalization);
  assert.deepEqual([...capitalizationEdits(groups[0], "john.smith@example.com")], [
    { row: 1, column: 0, before: "JOHN.SMITH@EXAMPLE.COM ", after: "john.smith@example.com" },
  ]);
  const accepted = applyCapitalizationDecisions(data, groups, { [groups[0].id]: { status: "accepted", target: "john.smith@example.com" } });
  assert.equal(accepted.rows[0][0], "john.smith@example.com");
  assert.equal(data.rows[0][0], "JOHN.SMITH@EXAMPLE.COM ");
  assert.deepEqual(applyCapitalizationDecisions(data, groups, {}), data);
});
