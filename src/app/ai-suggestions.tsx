"use client";

import { useEffect, useMemo, useState } from "react";
import type { CsvData } from "@/lib/csv";
import { AI_COOLDOWN_SECONDS, AI_LIMITS, summarizeAiColumn, validateAiSummary, validateAiRules, aiRulePreview, type AiRule } from "@/lib/ai-suggestions";

export default function AiSuggestions({ data, onAcceptedChange, disabled }: { data: CsvData; onAcceptedChange: (rules: AiRule[]) => void; disabled: boolean }) {
  const [selected, setSelected] = useState<number[]>([]);
  const [rules, setRules] = useState<AiRule[] | null>(null);
  const [decisions, setDecisions] = useState<Record<number, "accepted" | "rejected">>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown === 0) return;
    const timer = setTimeout(() => setCooldown(previous => Math.max(0, previous - 1)), 1_000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const columns = useMemo(() => data.headers.map((_, column) => summarizeAiColumn(data, column)), [data]);
  const summary = { rowCount: data.rows.length, columns: columns.filter(column => selected.includes(column.column)) };

  function decide(index: number, status?: "accepted" | "rejected") {
    const next = { ...decisions };
    if (status) next[index] = status;
    else delete next[index];
    setDecisions(next);
    onAcceptedChange((rules ?? []).filter((_, index) => next[index] === "accepted"));
  }

  async function analyze() {
    if (loading || cooldown > 0 || disabled) return;
    setError("");
    setLoading(true);
    try {
      const payload = validateAiSummary(summary);
      const response = await fetch("/api/ai-suggestions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30_000) });
      const retryAfter = response.headers.get("Retry-After");
      const seconds = retryAfter === null ? AI_COOLDOWN_SECONDS : Number(retryAfter);
      setCooldown(Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : AI_COOLDOWN_SECONDS);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "AI analysis failed.");
      const nextRules = validateAiRules(result, payload);
      onAcceptedChange([]);
      setDecisions({});
      setRules(nextRules);
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== "TimeoutError" ? cause.message : "AI request timed out. Local review and export still work.");
    } finally { setLoading(false); }
  }

  return (
    <section aria-label="AI suggestions" className="mt-6 rounded-xl border border-indigo-200 bg-white p-4 sm:p-6">
      <h4 className="text-lg font-semibold">AI suggestions</h4>
      <p className="mt-2 text-sm text-slate-600">Choose categorical columns to analyze with Google Gemini. Only selected column names, row/missing counts, and up to 20 distinct values per column (80 characters each) are sent. No complete rows or file are sent. Prefer synthetic data; Google may use free-tier inputs to improve products.</p>
      <p className="mt-2 text-sm text-slate-600">Suggestions cover supplied values only. They cannot fill missing cells or remove duplicates. Accepted rules apply to all exact source matches in the full file. Changing a local capitalization decision or completing another analysis clears previous AI suggestions and AI edits. Failed requests preserve your review.</p>
      <fieldset disabled={loading || disabled} className="mt-4">
        <legend className="text-sm font-semibold">Columns to send (choose 1–8)</legend>
        <div className="mt-2 flex flex-wrap gap-4">{columns.map(column => {
          const eligible = column.values.length >= 2 && column.name.length <= AI_LIMITS.text;
          return <label key={column.column} className="inline-flex items-start gap-2 text-sm">
            <input type="checkbox" checked={selected.includes(column.column)} disabled={!eligible || (!selected.includes(column.column) && selected.length >= AI_LIMITS.columns)} onChange={event => {
              setSelected(previous => event.target.checked ? [...previous, column.column] : previous.filter(value => value !== column.column));
            }} />
            <span className="break-all">{column.name} ({column.values.length} values shown, {column.omitted} omitted){!eligible && " — not eligible"}</span>
          </label>;
        })}</div>
      </fieldset>
      <details className="mt-4 text-sm"><summary className="cursor-pointer">Preview exactly what will be sent</summary><pre className="mt-2 max-h-72 overflow-auto rounded bg-slate-50 p-3 whitespace-pre-wrap break-all">{JSON.stringify(summary, null, 2)}</pre></details>
      <button type="button" disabled={!selected.length || loading || cooldown > 0 || disabled} onClick={analyze} className="mt-4 rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{loading ? "Analyzing with AI…" : cooldown > 0 ? `Try again in ${cooldown}s` : "Analyze selected columns with AI"}</button>
      {!loading && cooldown > 0 && <p role="status" className="mt-2 text-sm text-slate-600">Please wait before another AI request. Local review and CSV download remain available.</p>}
      {loading && <p role="status" className="mt-2 text-sm">Waiting for Gemini. Your data has not been changed.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      {rules?.length === 0 && <p role="status" className="mt-3 text-sm">AI returned no supported standardization suggestions. This does not mean the file is free of issues.</p>}
      {rules && rules.length > 0 && <p role="status" className="mt-3 text-sm">{rules.filter((_, i) => !decisions[i]).length} pending · {rules.filter((_, i) => decisions[i] === "accepted").length} accepted · {rules.filter((_, i) => decisions[i] === "rejected").length} rejected</p>}
      <ul className="mt-4 space-y-4">{rules?.map((rule, index) => {
        const preview = aiRulePreview(data, rule);
        return <li key={index} className="rounded-lg border border-slate-200 p-4">
          <p className="font-semibold">{data.headers[rule.column]} → <span className="break-all whitespace-pre-wrap">{rule.target}</span></p>
          <p className="mt-2 text-sm">{rule.reason}</p>
          <p className="mt-2 text-sm text-slate-600">Confidence: {rule.confidence} (model judgment, not a probability). {preview.total} cells affected across the full file.</p>
          <div role="region" aria-label={`AI suggestion ${index + 1} preview`} tabIndex={0} className="mt-2 overflow-auto">
            <table className="w-full text-left text-sm"><caption className="py-2 text-left">First {preview.sample.length} affected cells · before → after</caption><thead><tr><th className="p-2" scope="col">Data row</th><th className="p-2" scope="col">Before</th><th className="p-2" scope="col">After</th></tr></thead><tbody>{preview.sample.map(edit => <tr key={edit.row}><th scope="row" className="p-2">{edit.row}</th><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.before}</td><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.after}</td></tr>)}</tbody></table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">{decisions[index] ? <>
            <span className="font-semibold">{decisions[index] === "accepted" ? "Accepted — changes applied" : "Rejected — no changes applied"}</span>
            <button type="button" disabled={disabled || loading} onClick={() => decide(index)} className="rounded-md border px-3 py-2">Review again</button>
          </> : <>
            <button type="button" disabled={disabled || loading} onClick={() => decide(index, "accepted")} className="rounded-md bg-indigo-600 px-3 py-2 text-white">Accept AI changes</button>
            <button type="button" disabled={disabled || loading} onClick={() => decide(index, "rejected")} className="rounded-md border px-3 py-2">Reject AI suggestion</button>
          </>}</div>
        </li>;
      })}</ul>
    </section>
  );
}
