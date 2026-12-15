"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Button from "./button";
import CollapsibleSection from "./collapsible-section";
import { extractCandidates, validateResult, type CandidateIndex, type Candidates, type SemanticResult } from "@/lib/semantic";
export type SemanticReviewState = { candidates: Candidates; result: SemanticResult; accepted: number[] };
export default function SemanticReview({ headers, index, ready, pendingCapitalization, onChange }: { headers: readonly string[]; index: CandidateIndex; ready: boolean; pendingCapitalization: number; onChange: (state: SemanticReviewState) => void }) {
  const available = useMemo(() => extractCandidates(headers, index), [headers, index]);
  const [selected, setSelected] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<SemanticReviewState | null>(null);
  const [decisions, setDecisions] = useState<Record<number, "accepted" | "rejected">>({});
  const cache = useRef(new Map<string, SemanticResult>());
  const pending = useRef(false);
  const current = useRef(true);
  useEffect(() => {
    current.current = true;
    return () => { current.current = false; };
  }, []);
  const candidates = { columns: available.columns.filter(c => selected.includes(c.columnId)) };
  async function analyze() {
    if (pending.current || !ready || !consent || !candidates.columns.length) return;
    pending.current = true;
    setLoading(true); setError("");
    try {
      const key = JSON.stringify(candidates);
      let result = cache.current.get(key);
      if (!result) {
        const response = await fetch("/api/semantic", { method: "POST", headers: { "Content-Type": "application/json" }, body: key, signal: AbortSignal.timeout(45000) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Semantic analysis unavailable.");
        result = validateResult(body, candidates);
        if (cache.current.size >= 8) cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(key, result);
      }
      if (!current.current) return; // Upload/local-decision changes invalidate in-flight results.
      const next = { candidates, result: validateResult(result, candidates), accepted: [] };
      setReview(next); setDecisions({}); onChange(next);
    } catch (error) { if (current.current) setError(error instanceof Error ? error.message : "Analysis failed. Previous decisions preserved."); }
    finally { pending.current = false; if (current.current) setLoading(false); }
  }
  function decide(i: number, status?: "accepted" | "rejected") {
    if (!review) return;
    const next = { ...decisions };
    if (status) next[i] = status; else delete next[i];
    setDecisions(next);
    const updated = { ...review, accepted: review.result.suggestions.flatMap((_, i) => next[i] === "accepted" ? [i] : []) };
    setReview(updated); onChange(updated);
  }
  return <CollapsibleSection title="AI Assisted Semantic Normalization" level={6}>
    <p className="mt-2 text-sm">Use AI to find different labels that mean the same thing, beyond capitalization differences. For example, “IBM” and “International Business Machines” could both use “IBM”. AI gives a short explanation for each suggestion; you accept or reject it.</p>
    {pendingCapitalization > 0 && <p role="status" className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Strongly recommended: review the {pendingCapitalization} pending capitalization {pendingCapitalization === 1 ? "suggestion" : "suggestions"} first so AI analyzes corrected values and avoids repeating work. You can still run AI analysis now.</p>}
    <p className="mt-2 text-sm">AI analysis is optional and available even when there are no capitalization issues. Changing a capitalization decision later clears your AI suggestions and edits.</p>
    <p className="mt-2 text-sm">Only the selected values, counts, column context and compact IDs you approve are sent to Gemini. Your complete CSV and row numbers stay local.</p>
    <p className="mt-2 text-sm">Use public or synthetic data only. Never send personal, sensitive or confidential values. Filters cannot guarantee privacy. Free-tier inputs may improve Google products.</p>
    {!ready && <p role="status">Finish loading the CSV to enable AI analysis.</p>}
    <fieldset disabled={!ready || loading} className="mt-3 space-x-4"><legend>Select columns (up to four eligible categorical columns shown)</legend>{available.columns.map(c => <label key={c.columnId}><input type="checkbox" checked={selected.includes(c.columnId)} onChange={event => { const checked = event.target.checked; setSelected(previous => checked ? [...previous, c.columnId] : previous.filter(id => id !== c.columnId)); setConsent(false); }} /> {c.context} ({c.values.length} values)</label>)}</fieldset>
    {!available.columns.length && <p>No eligible categorical candidates. Supported contexts include company, organization, brand, country, category and status. High-cardinality, numeric and contact-like values are excluded.</p>}
    <details className="mt-3"><summary>Review exact values to transmit</summary><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all text-sm">{JSON.stringify(candidates, null, 2)}</pre></details>
    <label className="mt-3 block text-sm"><input type="checkbox" checked={consent} disabled={loading || !ready} onChange={e => setConsent(e.target.checked)} /> I reviewed these values: they are public or synthetic, contain no personal/sensitive/confidential data, and I am 18+ using this for eligible professional purposes from a supported region outside the EEA, Switzerland and UK free-tier restrictions.</label>
    <p className="mt-2 text-sm"><a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">Google eligibility and data terms</a> · <a href="https://ai.google.dev/gemini-api/docs/available-regions" target="_blank" rel="noreferrer">Supported regions</a></p>
    <Button disabled={!ready || loading || !consent || !selected.length} onClick={analyze} className="mt-3">{loading ? "Analyzing…" : "Analyze approved values"}</Button>
    {error && <p role="alert" className="mt-3 text-red-800">{error}</p>}
    {review?.result.suggestions.length === 0 && <p role="status">No sufficiently certain semantic equivalences suggested.</p>}
    <ul className="mt-4 space-y-4">{review?.result.suggestions.map((r, i) => {
      const column = review.candidates.columns.find(c => c.columnId === r.columnId)!;
      const target = column.values.find(v => v.id === r.targetId)!;
      const sources = column.values.filter(v => r.variantIds.includes(v.id));
      return <li key={i} className="rounded border p-3"><p>{column.context}: {sources.map(v => v.value).join(", ")} → {target.value}</p><p>{r.reason}</p><p>{sources.reduce((n, v) => n + v.count, 0)} cells across the full file. Semantic equivalence requires your judgment.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {decisions[i] ? <>
            <span className="font-semibold">{decisions[i] === "accepted" ? "Accepted — changes applied" : "Rejected — no changes applied"}</span>
            <Button variant="secondary" disabled={loading} onClick={() => decide(i)}>Review again</Button>
          </> : <>
            <Button disabled={loading} onClick={() => decide(i, "accepted")}>Accept semantic edit</Button>
            <Button variant="secondary" disabled={loading} onClick={() => decide(i, "rejected")}>Reject semantic edit</Button>
          </>}
        </div>
      </li>;
    })}</ul>
  </CollapsibleSection>;
}
