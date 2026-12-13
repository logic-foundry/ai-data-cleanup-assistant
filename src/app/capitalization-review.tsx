"use client";

import { useId, useMemo, useState, type ChangeEvent } from "react";
import { capitalizationEdits, type CapitalizationSuggestion, type CapitalizationDecision } from "@/lib/capitalization";

const PAGE_SIZE = 10;

type CapitalizationReviewProps = {
  suggestion: CapitalizationSuggestion;
  columnName: string;
  decision?: CapitalizationDecision;
  onDecision: (decision: CapitalizationDecision | null) => void;
};

export default function CapitalizationReview({
  suggestion,
  columnName,
  decision,
  onDecision
}: CapitalizationReviewProps) {
  const [selected, setSelected] = useState(suggestion.recommendedValue);
  const [page, setPage] = useState(0);
  const target = decision?.status === "accepted" ? decision.target : selected;
  const edits = useMemo(
    () => capitalizationEdits(suggestion, target),
    [suggestion, target]
  );
  const selectId = useId();
  const startIndex = page * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, edits.length);
  const visibleEdits = edits.slice(startIndex, endIndex);
  const hasPreviousPage = page > 0;
  const hasNextPage = endIndex < edits.length;

  function handleSpellingChange(event: ChangeEvent<HTMLSelectElement>) {
    setSelected(event.target.value);
    setPage(0);
  }

  function handleReviewAgain() {
    setSelected(target);
    setPage(0);
    onDecision(null);
  }

  return (
    <div>
      <p className="font-medium break-all">Column: {columnName}</p>
      <p className="mt-2 text-sm text-slate-600">Suggested spelling: <span className="font-mono whitespace-pre-wrap">“{suggestion.recommendedValue}”</span>. Uses the most frequent existing spelling; ties use the first occurrence. This is a local rule, not an AI suggestion.</p>
      <label htmlFor={selectId} className="mt-3 block text-sm font-medium">Use this spelling</label>
      <select id={selectId} value={target} disabled={!!decision} onChange={handleSpellingChange} className="mt-2 max-w-full rounded-md border border-slate-300 bg-white p-2 text-sm disabled:opacity-70">
        {suggestion.variants.map((variant) => <option key={variant.value} value={variant.value}>{variant.value} ({variant.rows.length} {variant.rows.length === 1 ? "row" : "rows"})</option>)}
      </select>
      <p className="mt-3 text-sm">{edits.length.toLocaleString()} {edits.length === 1 ? "cell" : "cells"} {decision?.status === "accepted" ? "changed" : "would change"}. Values already using this spelling stay unchanged.</p>
      <div role="region" aria-label={`${columnName} capitalization edits`} tabIndex={0} className="mt-2 overflow-auto">
        <table className="w-full text-left text-sm">
          <caption className="py-2 text-left text-slate-600">
            {edits.length === 0 ? "No edits to display." : <>
              Original → {decision?.status === "accepted" ? "approved" : "proposed"} values · edits {startIndex + 1}–{endIndex} of {edits.length}
            </>}
          </caption>
          <thead><tr><th scope="col" className="p-2">Data row</th><th scope="col" className="p-2">Before</th><th scope="col" className="p-2">After</th></tr></thead>
          <tbody>{visibleEdits.map((edit) => <tr key={edit.row}><th scope="row" className="p-2">{edit.row}</th><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.before}</td><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.after}</td></tr>)}</tbody>
        </table>
      </div>
      {edits.length > PAGE_SIZE && <div className="mt-2 flex gap-3 text-sm">
        <button type="button" disabled={!hasPreviousPage} onClick={() => setPage((previousPage) => previousPage - 1)} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous edits</button>
        <button type="button" disabled={!hasNextPage} onClick={() => setPage((previousPage) => previousPage + 1)} className="rounded-md border px-3 py-2 disabled:opacity-40">Next edits</button>
      </div>}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        {decision ? <>
          <span className="font-semibold">{decision.status === "accepted" ? "Accepted — changes applied" : "Rejected — no changes applied"}</span>
          <button type="button" onClick={handleReviewAgain} className="rounded-md border border-slate-300 px-3 py-2">Review again</button>
        </> : <>
          <button type="button" onClick={() => onDecision({ status: "accepted", target })} className="rounded-md bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-700">Accept changes</button>
          <button type="button" onClick={() => onDecision({ status: "rejected" })} className="rounded-md border border-slate-300 px-3 py-2">Reject suggestion</button>
        </>}
      </div>
    </div>
  );
}
