"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { CsvData } from "@/lib/csv";
import type { CsvProfile, DuplicateGroup } from "@/lib/profile";
import type { DuplicateReview } from "@/lib/duplicates";
import Button from "./button";
import type { CapitalizationSuggestion, CapitalizationDecisions, CapitalizationDecision } from "@/lib/capitalization";
import CapitalizationReview from "./capitalization-review";
import CollapsibleSection from "./collapsible-section";

const PAGE_SIZE = 10;

function IssueGroups({ title, count, description, render }: { title: string; count: number; description?: ReactNode; render: (index: number) => ReactNode }) {
  const [requestedPage, setPage] = useState(0);
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(count / PAGE_SIZE) - 1));
  const start = page * PAGE_SIZE;
  const paginationRef = useRef<HTMLDivElement>(null);
  const paginationTop = useRef<number | null>(null);

  function navigate(nextPage: number) {
    paginationTop.current = paginationRef.current?.getBoundingClientRect().top ?? null;
    setPage(nextPage);
  }

  useLayoutEffect(() => {
    const previousTop = paginationTop.current;
    paginationTop.current = null;
    if (previousTop === null || !paginationRef.current) return;
    // Compensate for changed list height before paint, keeping navigation in view.
    window.scrollBy({ top: paginationRef.current.getBoundingClientRect().top - previousTop, behavior: "instant" });
  }, [page]);
  return (
    <CollapsibleSection title={title} level={5} summary={`${count.toLocaleString()} ${count === 1 ? "group" : "groups"}`}>
      {description}
      {count === 0 ? <p className="mt-2 text-sm text-slate-600">None detected by this check.</p> : (
        <>
          <ul className="mt-3 space-y-3">
            {Array.from({ length: Math.min(PAGE_SIZE, count - start) }, (_, offset) => (
              <li key={start + offset} className="rounded-lg border border-slate-200 bg-white p-4">{render(start + offset)}</li>
            ))}
          </ul>
          <div ref={paginationRef} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span>Groups {start + 1}–{Math.min(start + PAGE_SIZE, count)} of {count.toLocaleString()}</span>
            <button type="button" aria-label={`Previous ${title.toLowerCase()} groups`} disabled={page === 0} onClick={() => navigate(page - 1)} className="rounded-md border border-slate-300 px-3 py-2 disabled:opacity-40">Previous</button>
            <button type="button" aria-label={`Next ${title.toLowerCase()} groups`} disabled={start + PAGE_SIZE >= count} onClick={() => navigate(page + 1)} className="rounded-md border border-slate-300 px-3 py-2 disabled:opacity-40">Next</button>
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}

function RowNumbers({ rows }: { rows: number[] }) {
  const [expanded, setExpanded] = useState(false);
  return <details onToggle={event => setExpanded(event.currentTarget.open)} className="mt-2 text-sm"><summary className="cursor-pointer">Affected data rows ({rows.length.toLocaleString()})</summary>{expanded && <p className="mt-2 break-words text-slate-600">{rows.join(", ")}</p>}</details>;
}

export default function CsvIssues({ data, profile, suggestions, decisions, onDecision, duplicateReview, onDuplicateDecision }: {
  data: CsvData;
  profile: CsvProfile;
  suggestions: CapitalizationSuggestion[];
  decisions: CapitalizationDecisions;
  onDecision: (id: string, decision: CapitalizationDecision | null) => void;
  duplicateReview: DuplicateReview;
  onDuplicateDecision: (group: DuplicateGroup, status?: "accepted" | "rejected") => void;
}) {
  const missingCellCount = profile.missing.reduce((count, group) => count + group.rows.length, 0);
  return (
    <CollapsibleSection title="Local checks">
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Checks your entire CSV for duplicate rows, missing values, and capitalization differences. Review the results below—only changes you accept are applied, and your original data is preserved.
      </p>
      <p className="mt-2 text-sm font-medium text-indigo-800">Accepted edits update a working copy. Download it as a new CSV; your original file stays unchanged.</p>
      <p className="mt-2 text-sm text-slate-600">Checks and cell-edit counts include rows before duplicate exclusions. Preview and download skip approved duplicate copies. Changing capitalization or semantic edits resets duplicate review because matching rows may change.</p>
      <p role="status" className="mt-2 text-sm">{suggestions.filter((item) => !decisions[item.id]).length} pending · {suggestions.filter((item) => decisions[item.id]?.status === "accepted").length} accepted · {suggestions.filter((item) => decisions[item.id]?.status === "rejected").length} rejected</p>
      <p className="mt-2 text-sm text-slate-600">A row can appear in multiple checks. Case-sensitive values may intentionally use different capitalization; these are flags for review.</p>
      <IssueGroups title="Capitalization review" count={suggestions.length} render={(index) => {
        const suggestion = suggestions[index];
        return <CapitalizationReview suggestion={suggestion} columnName={data.headers[suggestion.column]} decision={decisions[suggestion.id]} onDecision={(decision) => onDecision(suggestion.id, decision)} />;
      }} />
      <IssueGroups title="Potential duplicates" count={profile.duplicates.length} description={<p className="text-sm text-slate-600">Checks for duplicate rows by comparing every column, ignoring capitalization and surrounding spaces in each cell. Rows are flagged only when all columns match; a repeated value in one column alone is not enough.</p>} render={(index) => {
        const group = profile.duplicates[index];
        const decision = duplicateReview.decisions.get(group.rows[0]);
        return (
          <>
            <p className="font-medium">{group.rows.length} matching records · {group.match === "exact" ? "Exact match" : "Match ignoring capitalization and surrounding whitespace"}</p>
            <p className="mt-2 text-sm">Keep original data row {group.rows[0]} with its current values and exclude the other {group.rows.length - 1} {group.rows.length === 2 ? "copy" : "copies"}. No cell values are combined.</p>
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
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              {decision ? <>
                <span className="font-semibold">{decision === "accepted" ? "Accepted — duplicate copies excluded" : "Rejected — all rows kept"}</span>
                <Button variant="secondary" onClick={() => onDuplicateDecision(group)}>Review again</Button>
              </> : <>
                <Button onClick={() => onDuplicateDecision(group, "accepted")}>Keep first row</Button>
                <Button variant="secondary" onClick={() => onDuplicateDecision(group, "rejected")}>Keep all rows</Button>
              </>}
            </div>
          </>
        );
      }} />
      <IssueGroups title="Missing values" count={profile.missing.length} description={<p className="text-sm text-slate-600">{missingCellCount.toLocaleString()} missing cells across {profile.missing.length} columns in the working data. Empty and whitespace-only cells count as missing. Values such as 0, false, N/A, null, and unknown are kept as text and are not classified as missing. No replacements are suggested or applied.</p>} render={(index) => {
        const group = profile.missing[index];
        return <>
          <p className="font-medium break-all">Column: <strong className="font-bold">{data.headers[group.column]}</strong> · {group.rows.length.toLocaleString()} missing {group.rows.length === 1 ? "cell" : "cells"}</p>
          <RowNumbers rows={group.rows} />
        </>;
      }} />

    </CollapsibleSection>
  );
}
