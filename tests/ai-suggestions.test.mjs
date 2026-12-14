import assert from "node:assert/strict";
import test from "node:test";
import Papa from "papaparse";
import { AI_LIMITS, summarizeAiColumn, validateAiSummary, validateAiRules, aiRulePreview, applyAiRules } from "../src/lib/ai-suggestions.ts";
import { requestGeminiSuggestions } from "../src/lib/gemini.ts";
import { prepareCsvExport } from "../src/lib/csv-export.ts";
import { POST } from "../src/app/api/ai-suggestions/route.ts";

const data = { headers: ["country", "email"], rows: [["USA", "person1@example.com"], ["United States", "person2@example.com"], ["USA", "person3@example.com"], ["", ""]] };
const summary = { rowCount: 4, columns: [summarizeAiColumn(data, 0)] };
const rule = { column: 0, sources: ["USA"], target: "United States", reason: "Equivalent country labels", confidence: "high" };

test("summary sends only chosen column distinct values and counts, with explicit omissions", () => {
  assert.deepEqual(validateAiSummary(summary), summary);
  assert.equal(JSON.stringify(summary).includes("person1"), false);
  assert.deepEqual(summary.columns[0].values, [{ value: "USA", count: 2 }, { value: "United States", count: 1 }]);
  assert.equal(summary.columns[0].missing, 1);
  const large = { headers: ["category"], rows: Array.from({ length: 30 }, (_, i) => [`Category ${i}`]) };
  large.rows.push(["x".repeat(81)]);
  const column = summarizeAiColumn(large, 0);
  assert.equal(column.values.length, 20);
  assert.equal(column.omitted, 11);
  assert.throws(() => summarizeAiColumn(data, -1));
});

test("rejects oversized, duplicated, unknown or inconsistent input summaries", () => {
  for (const input of [null, {}, { ...summary, rowCount: 0 }, { ...summary, columns: [] }, { ...summary, columns: Array(9).fill(summary.columns[0]) }, { ...summary, columns: [summary.columns[0], summary.columns[0]] }, { ...summary, columns: [{ ...summary.columns[0], missing: 5 }] }, { ...summary, columns: [{ ...summary.columns[0], values: [{ value: "x", count: 4 }, { value: "y", count: 4 }] }] }]) {
    assert.throws(() => validateAiSummary(input));
  }
});

test("validates safe AI mappings and rejects invented values, blanks, invalid columns and overlap", () => {
  assert.deepEqual(validateAiRules({ suggestions: [rule] }, summary), [rule]);
  assert.deepEqual(validateAiRules({ suggestions: [] }, summary), []);
  for (const changes of [{ target: "US" }, { sources: ["invented"] }, { sources: [""] }, { column: 1 }, { confidence: "100%" }, { reason: "x".repeat(401) }, { sources: ["USA", "USA"] }, { sources: [rule.target] }]) {
    assert.throws(() => validateAiRules({ suggestions: [{ ...rule, ...changes }] }, summary));
  }
  assert.throws(() => validateAiRules({ suggestions: [rule, rule] }, summary));
  assert.throws(() => validateAiRules({ suggestions: Array(13).fill(rule) }, summary));
  assert.throws(() => validateAiRules({ suggestions: [rule, { ...rule, sources: [rule.target], target: "USA" }] }, summary));
});

test("AI acceptance changes all exact matches and export; reject/review-again preserve originals", () => {
  const source = { headers: ["country", "id"], rows: Array.from({ length: 30 }, (_, i) => [i === 29 ? "United States" : "USA", String(i).padStart(3, "0")]) };
  const original = structuredClone(source);
  source.rows.forEach(Object.freeze);
  Object.freeze(source.rows);
  const preview = aiRulePreview(source, rule);
  assert.equal(preview.total, 29);
  assert.equal(preview.sample.length, 10);
  assert.strictEqual(applyAiRules(source, []), source);
  const working = applyAiRules(source, [rule]);
  assert.ok(working.rows.every(row => row[0] === "United States"));
  assert.strictEqual(working.rows[29], source.rows[29]);
  assert.notStrictEqual(working.rows[0], source.rows[0]);
  const exported = Papa.parse(prepareCsvExport(working, "data.csv", false).text).data;
  assert.deepEqual(exported[29], ["United States", "028"]);
  assert.deepEqual(source, original);
  assert.strictEqual(applyAiRules(source, []), source);
  assert.throws(() => applyAiRules(source, [{ ...rule, sources: ["stale"] }]));
  assert.throws(() => applyAiRules(source, [{ ...rule, target: "invented" }]));
});

test("provider boundary uses bounded summaries and validates generated JSON", async () => {
  let called = false;
  const fetcher = async (url, options) => {
    called = true;
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(options.headers["x-goog-api-key"], "test-key");
    assert.equal(JSON.parse(options.body).generationConfig.responseMimeType, "application/json");
    assert.equal(options.body.includes("person1@example.com"), false);
    assert.equal(options.body.includes("untrusted data"), true);
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ suggestions: [rule] }) }] } }] });
  };
  assert.deepEqual(await requestGeminiSuggestions(summary, { key: "test-key", model: "gemini-test" }, fetcher), [rule]);
  assert.equal(called, true);
  await assert.rejects(requestGeminiSuggestions(summary, { key: "", model: "" }, fetcher), /Configure/);
});

test("provider failures never fabricate live suggestions or expose provider diagnostics", async () => {
  const config = { key: "secret-test-key", model: "gemini-test" };
  await assert.rejects(requestGeminiSuggestions(summary, config, async () => new Response("secret diagnostics", { status: 429 })), /quota exhausted/);
  await assert.rejects(requestGeminiSuggestions(summary, config, async () => { throw new Error("secret diagnostics"); }), /timed out or could not connect/);
  for (const response of [{}, { candidates: [{ finishReason: "MAX_TOKENS" }] }, { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "not JSON" }] } }] }, { candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ suggestions: [{ ...rule, target: "invented" }] }) }] } }] }]) {
    await assert.rejects(requestGeminiSuggestions(summary, config, async () => Response.json(response)), /invalid, incomplete or unsafe/);
  }
});

test("HTTP route validates requests, reports missing config, and handles a mocked live response", async () => {
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.GEMINI_MODEL;
  const oldFetch = globalThis.fetch;
  const oldNow = Date.now;
  const request = (body, origin = "http://localhost:3047") => new Request("http://localhost:3047/api/ai-suggestions", { method: "POST", headers: { "Content-Type": "application/json", origin }, body: typeof body === "string" ? body : JSON.stringify(body) });
  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    assert.equal((await POST(request(summary))).status, 503);
    assert.equal((await POST(request(summary, "https://other.example"))).status, 403);
    const loopbackRequest = new Request("http://localhost:3047/api/ai-suggestions", {
      method: "POST", headers: { "Content-Type": "application/json", host: "127.0.0.1:3047", origin: "http://127.0.0.1:3047" }, body: JSON.stringify(summary),
    });
    assert.equal((await POST(loopbackRequest)).status, 503);
    assert.equal((await POST(request("not json"))).status, 400);
    assert.equal((await POST(request("x".repeat(AI_LIMITS.bytes + 1)))).status, 400);
    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-test";
    globalThis.fetch = async () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ suggestions: [rule] }) }] } }] });
    const response = await POST(request(summary));
    assert.equal(response.status, 200);
    assert.ok(Number(response.headers.get("Retry-After")) <= 10);
    assert.deepEqual(await response.json(), { suggestions: [rule] });
    const cooldown = await POST(request(summary));
    assert.equal(cooldown.status, 429);
    assert.ok(Number(cooldown.headers.get("Retry-After")) > 0);
    assert.equal((await cooldown.json()).code, "AI_COOLDOWN");

    let now = oldNow() + 11_000;
    Date.now = () => now;
    globalThis.fetch = async () => new Response("private diagnostics", { status: 429 });
    const quota = await POST(request(summary));
    assert.equal(quota.status, 429);
    assert.equal((await quota.json()).code, "AI_QUOTA");

    now += 11_000;
    let finish;
    let started;
    const enteredProvider = new Promise(resolve => { started = resolve; });
    globalThis.fetch = () => { started(); return new Promise(resolve => { finish = resolve; }); };
    const pending = POST(request(summary));
    await enteredProvider;
    const busy = await POST(request(summary));
    assert.equal(busy.status, 429);
    assert.equal((await busy.json()).code, "AI_BUSY");
    finish(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"suggestions":[]}' }] } }] }));
    assert.equal((await pending).status, 200);
  } finally {
    Date.now = oldNow;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = oldModel;
    globalThis.fetch = oldFetch;
  }
});
