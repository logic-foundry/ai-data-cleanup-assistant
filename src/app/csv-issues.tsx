"use client";

import { useState, type ReactNode } from "react";
import type { CsvData } from "@/lib/csv";
import type { CsvProfile } from "@/lib/profile";
import type { CapitalizationSuggestion, CapitalizationDecisions, CapitalizationDecision } from "@/lib/capitalization";
import CapitalizationReview from "./capitalization-review";

const PAGE_SIZE = 10;

function IssueGroups({ title, count, render }: { title: string; count: number; render: (index: number) => ReactNode }) {
  const [requestedPage, setPage] = useState(0);
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(count / PAGE_SIZE) - 1));
  const start = page * PAGE_SIZE;
  return (
    <section className="mt-6">
      <h5 className="font-semibold">{title}: {count.toLocaleString()} {count === 1 ? "group" : "groups"}</h5>
      {count === 0 ? <p className="mt-2 text-sm text-slate-600">None detected by this check.</p> : (
        <>
          <ul className="mt-3 space-y-3">
            {Array.from({ length: Math.min(PAGE_SIZE, count - start) }, (_, offset) => (
              <li key={start + offset} className="rounded-lg border border-slate-200 bg-white p-4">{render(start + offset)}</li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span>Groups {start + 1}–{Math.min(start + PAGE_SIZE, count)} of {count.toLocaleString()}</span>
            <button type="button" aria-label={`Previous ${title.toLowerCase()} groups`} disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-md border border-slate-300 px-3 py-2 disabled:opacity-40">Previous</button>
            <button type="button" aria-label={`Next ${title.toLowerCase()} groups`} disabled={start + PAGE_SIZE >= count} onClick={() => setPage(page + 1)} className="rounded-md border border-slate-300 px-3 py-2 disabled:opacity-40">Next</button>
          </div>
        </>
      )}
    </section>
  );
}

function RowNumbers({ rows }: { rows: number[] }) {
  return <details className="mt-2 text-sm"><summary className="cursor-pointer">Affected data rows ({rows.length.toLocaleString()})</summary><p className="mt-2 break-words text-slate-600">{rows.join(", ")}</p></details>;
}

export default function CsvIssues({ data, profile, suggestions, decisions, onDecision }: {
  data: CsvData;
  profile: CsvProfile;
  suggestions: CapitalizationSuggestion[];
  decisions: CapitalizationDecisions;
  onDecision: (id: string, decision: CapitalizationDecision | null) => void;
}) {
  const missingCellCount = profile.missing.reduce((count, group) => count + group.rows.length, 0);
  return (
    <section aria-labelledby="issues-title" className="mt-6 rounded-xl bg-slate-50 p-4 sm:p-6">
      <h4 id="issues-title" className="text-lg font-semibold">Local checks</h4>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Checked all {data.rows.length.toLocaleString()} data rows. Potential duplicates match every column exactly or ignoring capitalization and surrounding whitespace.
        Capitalization variants are compared within each column, ignoring surrounding whitespace. Internal spaces, accents, punctuation, and IDs remain significant.
        Matching names alone do not establish duplicate records. Entirely blank records are excluded from duplicate checks.
        Row numbers match the preview, excluding the header and skipped empty lines.
      </p>
      <p className="mt-2 text-sm font-medium text-indigo-800">Only accepted capitalization edits change the working data. Your original upload is preserved. Duplicate checks reflect the working data; capitalization suggestions remain based on the original upload.</p>
      <p role="status" className="mt-2 text-sm">{suggestions.filter((item) => !decisions[item.id]).length} pending · {suggestions.filter((item) => decisions[item.id]?.status === "accepted").length} accepted · {suggestions.filter((item) => decisions[item.id]?.status === "rejected").length} rejected</p>
      <p className="mt-2 text-sm text-slate-600">A row can appear in multiple checks. Case-sensitive values may intentionally use different capitalization; these are flags for review.</p>
      <IssueGroups title="Potential duplicates" count={profile.duplicates.length} render={(index) => {
        const group = profile.duplicates[index];
        return (
          <>
            <p className="font-medium">{group.rows.length} matching records · {group.match === "exact" ? "Exact match" : "Match ignoring capitalization and surrounding whitespace"}</p>
            <RowNumbers rows={group.rows} />
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">Compare records (first {Math.min(3, group.rows.length)})</summary>
              <div className="mt-2 overflow-auto" tabIndex={0} role="region" aria-label={`Duplicate group ${index + 1} sample records`}>
                <table className="w-full text-left">
                  <thead><tr><th scope="col" className="p-2">Row</th>{data.headers.map((header, column) => <th scope="col" key={column} className="p-2 whitespace-pre-wrap">{header}</th>)}</tr></thead>
                  <tbody>{group.rows.slice(0, 3).map((rowNumber) => <tr key={rowNumber}><th scope="row" className="p-2">{rowNumber}</th>{data.rows[rowNumber - 1].map((value, column) => <td key={column} className="max-w-64 p-2 break-words whitespace-pre-wrap">{value === "" ? <span className="italic text-slate-500">Empty</span> : value}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </details>
          </>
        );
      }} />
      <p className="mt-6 text-sm text-slate-600">{missingCellCount.toLocaleString()} missing cells across {profile.missing.length} columns in the working data. Empty and whitespace-only cells count as missing. Values such as 0, false, N/A, null, and unknown are kept as text and are not classified as missing. No replacements are suggested or applied.</p>
      <IssueGroups title="Missing values" count={profile.missing.length} render={(index) => {
        const group = profile.missing[index];
        return <>
          <p className="font-medium break-all">Column: {data.headers[group.column]} · {group.rows.length.toLocaleString()} missing {group.rows.length === 1 ? "cell" : "cells"}</p>
          <RowNumbers rows={group.rows} />
        </>;
      }} />
      <IssueGroups title="Capitalization review" count={suggestions.length} render={(index) => {
        const suggestion = suggestions[index];
        return <CapitalizationReview suggestion={suggestion} columnName={data.headers[suggestion.column]} decision={decisions[suggestion.id]} onDecision={(decision) => onDecision(suggestion.id, decision)} />;
      }} />
    </section>
  );
}
