import assert from "node:assert/strict";
import test from "node:test";
import Papa from "papaparse";
import { prepareCsvExport } from "../src/lib/csv-export.ts";
import { profileCsv } from "../src/lib/profile.ts";
import { suggestCapitalization, applyCapitalizationDecisions } from "../src/lib/capitalization.ts";

function readExport(exported) {
  return Papa.parse(exported.text, { delimiter: ",", dynamicTyping: false, skipEmptyLines: false }).data;
}

test("round-trips UTF-8 text, leading zeros, whitespace, quotes, newlines and empty cells", () => {
  const data = { headers: ["id", "name", "note"], rows: [["001", "João, Example", 'He said "hello"\nnext line'], ["002", " Alice ", ""], ["", "", ""]] };
  const snapshot = structuredClone(data);
  data.rows.forEach(Object.freeze);
  Object.freeze(data.headers);
  Object.freeze(data.rows);
  const exported = prepareCsvExport(data, "contacts.CSV", false);
  assert.deepEqual(readExport(exported), [data.headers, ...data.rows]);
  assert.ok(exported.text.startsWith('\uFEFF"id","name","note"\r\n'));
  assert.equal(exported.fileName, "contacts-reviewed.csv");
  assert.deepEqual(data, snapshot);
});

test("spreadsheet protection covers headers and formula prefixes without changing working data", () => {
  const values = ["=1+1", "+1", "-42", "@SUM(A1)", " \t=1+1", "\ttext", "\rtext", "\ntext", "ordinary", "001", "'=1+1"];
  const data = { headers: ["=header"], rows: values.map((value) => [value]) };
  const exported = prepareCsvExport(data, "input.csv");
  assert.equal(exported.protectedCells, 9);
  assert.deepEqual(readExport(exported), [["'=header"], ...values.map((value, index) => [index < 8 ? `'${value}` : value])]);
  assert.equal(data.rows[0][0], "=1+1");
  const exact = prepareCsvExport(data, "input.csv", false);
  assert.equal(exact.protectedCells, 0);
  assert.deepEqual(readExport(exact), [data.headers, ...data.rows]);
});

test("exports all rows and only accepted edits, reflecting review-again reversals", () => {
  const data = { headers: ["id", "name", "country", "label"], rows: Array.from({ length: 25 }, (_, i) => [String(i).padStart(3, "0"), "Tom", "UK", "Yes"]) };
  data.rows.push(["025", "tom", "uk", "yes"]);
  const suggestions = suggestCapitalization(profileCsv(data).capitalization);
  const decisions = { [suggestions[0].id]: { status: "accepted", target: "Tom" }, [suggestions[1].id]: { status: "rejected" } };
  const working = applyCapitalizationDecisions(data, suggestions, decisions);
  const records = readExport(prepareCsvExport(working, "input.csv", false));
  assert.equal(records.length, 27);
  assert.deepEqual(records[26], ["025", "Tom", "uk", "yes"]);
  delete decisions[suggestions[0].id];
  const reversed = applyCapitalizationDecisions(data, suggestions, decisions);
  assert.deepEqual(readExport(prepareCsvExport(reversed, "input.csv", false))[26], data.rows[25]);
  assert.equal(data.rows[25][1], "tom");
});

test("export with no accepted changes preserves duplicate records and a blank single-column row", () => {
  const data = { headers: ["name"], rows: [["Tom"], ["Tom"], [""]] };
  assert.deepEqual(readExport(prepareCsvExport(data, "input.csv", false)), [["name"], ["Tom"], ["Tom"], [""]]);
});

test("download filename adds reviewed suffix without removing other dots", () => {
  const data = { headers: ["a"], rows: [["b"]] };
  assert.equal(prepareCsvExport(data, "contacts.v2.csv").fileName, "contacts.v2-reviewed.csv");
});
