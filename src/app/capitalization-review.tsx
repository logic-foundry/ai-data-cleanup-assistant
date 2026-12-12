"use client";

import { useId, useState } from "react";
import { capitalizationEdits, type CapitalizationSuggestion, type CapitalizationDecision } from "@/lib/capitalization";

const PAGE_SIZE = 10;

export default function CapitalizationReview({ suggestion, columnName, decision, onDecision }: {
  suggestion: CapitalizationSuggestion;
  columnName: string;
  decision?: CapitalizationDecision;
  onDecision: (decision: CapitalizationDecision | null) => void;
}) {
  const [selected, setSelected] = useState(suggestion.recommendedValue);
  const [page, setPage] = useState(0);
  const target = decision?.status === "accepted" ? decision.target : selected;
  const edits = capitalizationEdits(suggestion, target);
  const selectId = useId();
  return (
    <div>
      <p className="font-medium break-all">Column: {columnName}</p>
      <p className="mt-2 text-sm text-slate-600">Suggested spelling: <span className="font-mono whitespace-pre-wrap">“{suggestion.recommendedValue}”</span>. Uses the most frequent existing spelling; ties use the first occurrence. This is a local rule, not an AI suggestion.</p>
      <label htmlFor={selectId} className="mt-3 block text-sm font-medium">Use this spelling</label>
      <select id={selectId} value={target} disabled={!!decision} onChange={(event) => { setSelected(event.target.value); setPage(0); }} className="mt-2 max-w-full rounded-md border border-slate-300 bg-white p-2 text-sm disabled:opacity-70">
        {suggestion.variants.map((variant) => <option key={variant.value} value={variant.value}>{variant.value} ({variant.rows.length} {variant.rows.length === 1 ? "row" : "rows"})</option>)}
      </select>
      <p className="mt-3 text-sm">{edits.length.toLocaleString()} {edits.length === 1 ? "cell" : "cells"} {decision?.status === "accepted" ? "changed" : "would change"}. Values already using this spelling stay unchanged.</p>
      <div role="region" aria-label={`${columnName} capitalization edits`} tabIndex={0} className="mt-2 overflow-auto">
        <table className="w-full text-left text-sm">
          <caption className="py-2 text-left text-slate-600">Original → {decision?.status === "accepted" ? "approved" : "proposed"} values · edits {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, edits.length)} of {edits.length}</caption>
          <thead><tr><th scope="col" className="p-2">Data row</th><th scope="col" className="p-2">Before</th><th scope="col" className="p-2">After</th></tr></thead>
          <tbody>{edits.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((edit) => <tr key={edit.row}><th scope="row" className="p-2">{edit.row}</th><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.before}</td><td className="max-w-64 p-2 break-all whitespace-pre-wrap">{edit.after}</td></tr>)}</tbody>
        </table>
      </div>
      {edits.length > PAGE_SIZE && <div className="mt-2 flex gap-3 text-sm">
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-md border px-3 py-2 disabled:opacity-40">Previous edits</button>
        <button type="button" disabled={(page + 1) * PAGE_SIZE >= edits.length} onClick={() => setPage(page + 1)} className="rounded-md border px-3 py-2 disabled:opacity-40">Next edits</button>
      </div>}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        {decision ? <>
          <span className="font-semibold">{decision.status === "accepted" ? "Accepted — changes applied" : "Rejected — no changes applied"}</span>
          <button type="button" onClick={() => { setSelected(target); setPage(0); onDecision(null); }} className="rounded-md border border-slate-300 px-3 py-2">Review again</button>
        </> : <>
          <button type="button" onClick={() => onDecision({ status: "accepted", target })} className="rounded-md bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-700">Accept changes</button>
          <button type="button" onClick={() => onDecision({ status: "rejected" })} className="rounded-md border border-slate-300 px-3 py-2">Reject suggestion</button>
        </>}
      </div>
    </div>
  );
}
