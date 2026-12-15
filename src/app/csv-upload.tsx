"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { parseCsv, validateCsvFile, type CsvData } from "@/lib/csv";
import { profileCsv, type CsvProfile } from "@/lib/profile";
import CsvIssues from "./csv-issues";
import CsvExport from "./csv-export";
import { suggestCapitalization, applyCapitalizationDecisions, type CapitalizationDecisions, type CapitalizationDecision } from "@/lib/capitalization";

import SemanticReview, { type SemanticReviewState } from "./semantic-review";
import { semanticCorrections, type CandidateIndex } from "@/lib/semantic";
import { createDuplicateReview, decideDuplicate, duplicatePreviewRows } from "@/lib/duplicates";
import type { DuplicateGroup } from "@/lib/profile";
const PREVIEW_ROWS = 20;

export default function CsvUpload() {
  const [data, setData] = useState<(CsvData & { fileName: string; profile: CsvProfile; uploadId: number }) | null>(null);
  const uploadId = useRef(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [decisions, setDecisions] = useState<CapitalizationDecisions>({});
  const [semantic, setSemantic] = useState<SemanticReviewState | null>(null);
  const [revision, setRevision] = useState(0);
  const [duplicateGeneration, setDuplicateGeneration] = useState(0);
  const [duplicateState, setDuplicateState] = useState(() => ({ generation: 0, review: createDuplicateReview(0, []) }));
  const suggestions = useMemo(() => data ? suggestCapitalization(data.profile.capitalization) : [], [data]);
  const localWorking = useMemo(() => data ? applyCapitalizationDecisions(data, suggestions, decisions) : null, [data, suggestions, decisions]);
  const localAnalysis = useMemo(() => {
    if (!localWorking) return null;
    const index: CandidateIndex = [];
    return { profile: profileCsv(localWorking, index), index };
  }, [localWorking]);
  const working = useMemo(() => {
    if (!localWorking || !localAnalysis || !semantic) return localWorking;
    const edits = semanticCorrections(semantic.candidates, semantic.result, localAnalysis.index, semantic.accepted);
    return applyCapitalizationDecisions(localWorking, edits.suggestions, edits.decisions);
  }, [localWorking, localAnalysis, semantic]);
  const workingProfile = useMemo(() => working === localWorking ? localAnalysis?.profile : working ? profileCsv(working) : null, [working, localWorking, localAnalysis]);
  // Decisions are state, not a memo cache. Pagination/recomputed derived objects
  // must not replace them. Only explicit upload/cell-edit actions advance this generation.
  let duplicateReview = duplicateState.review;
  if (duplicateState.generation !== duplicateGeneration) {
    duplicateReview = createDuplicateReview(working?.rows.length ?? 0, workingProfile?.duplicates ?? []);
    setDuplicateState({ generation: duplicateGeneration, review: duplicateReview });
  }
  const [exclusionRevision, setExclusionRevision] = useState(0);
  const previewRows = useMemo(() => duplicatePreviewRows(duplicateReview, PREVIEW_ROWS), [duplicateReview, exclusionRevision]);
  function decideDuplicateGroup(group: DuplicateGroup, status?: "accepted" | "rejected") {
    const indexedGroup = duplicateReview.groups.get(group.rows[0]);
    if (!indexedGroup) throw new Error("This duplicate group is no longer available.");
    decideDuplicate(duplicateReview, indexedGroup, status);
    setExclusionRevision(previous => previous + 1);
  }
  const changedCells = useMemo(() => {
    if (!working || !data) return 0;
    let count = 0;
    working.rows.forEach((row, index) => row.forEach((value, column) => {
      if (value !== data.rows[index][column]) count++;
    }));
    return count;
  }, [working, data]);

  function decide(id: string, decision: CapitalizationDecision | null) {
    setDuplicateGeneration(previous => previous + 1);
    setSemantic(null); setRevision(previous => previous + 1);
    setDecisions((previous) => {
      const next = { ...previous };
      if (decision) next[id] = decision;
      else delete next[id];
      return next;
    });
  }

  function reviewSemantic(next: SemanticReviewState) {
    setSemantic(next);
    setDuplicateGeneration(previous => previous + 1);
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setLoading(true);
    try {
      validateCsvFile(file);
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const parsed = parseCsv(text);
      setData({ ...parsed, fileName: file.name, profile: profileCsv(parsed), uploadId: ++uploadId.current });
      setDecisions({}); setSemantic(null);
      setDuplicateGeneration(previous => previous + 1);
    } catch (cause) {
      setError(cause instanceof TypeError
        ? "Could not decode this CSV. Save it as UTF-8 and try again."
        : cause instanceof Error ? cause.message : "Could not read this file. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="upload-title" className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
      <h2 id="upload-title" className="text-xl font-semibold">Upload a CSV</h2>
      <p id="upload-help" className="mt-2 text-sm leading-relaxed text-slate-600">
        Choose a comma-separated UTF-8 CSV with a unique header for each column.
        Up to 2 MB, 5,000 data rows, and 100 columns. Your data stays in your browser unless you explicitly approve semantic analysis of selected values.
      </p>
      <p className="mt-6 text-sm font-medium">CSV file</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 p-2 text-sm">
        <input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          disabled={loading}
          aria-label="CSV file"
          aria-describedby="upload-help upload-status selected-file"
          onChange={upload}
          className="peer sr-only"
        />
        <label
          htmlFor="csv-file"
          className="cursor-pointer rounded-md bg-indigo-50 px-4 py-2 font-semibold text-indigo-800 hover:bg-indigo-100 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-indigo-600 peer-disabled:cursor-wait peer-disabled:opacity-60"
        >
          {loading ? "Reading CSV…" : data ? "Change CSV" : "Choose CSV"}
        </label>
        <span id="selected-file" className="inline-flex min-w-0 items-center gap-2 text-slate-700">
          {data ? <>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5 shrink-0 text-emerald-600">
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 3 3 5-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            File loaded
          </> : "No CSV loaded"}
        </span>
      </div>
      <p id="upload-status" role="status" className="mt-3 text-sm text-slate-600">
        {loading ? "Reading your CSV…" : data ? `${data.rows.length.toLocaleString()} data rows, ${data.headers.length} columns.` : "Select a file to preview its contents. Values are kept as text."}
      </p>
      {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}{data && " Your previously loaded CSV is still shown below."}</p>}
      {data && working && workingProfile && (
        <div className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="min-w-0 break-all font-semibold">{data.fileName}</h3>
            <button type="button" disabled={loading} onClick={() => { setData(null); setDecisions({}); setSemantic(null); setDuplicateGeneration(previous => previous + 1); setError(""); }} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">Remove file</button>
          </div>
          <div role="region" aria-label="CSV data preview" tabIndex={0} className="mt-4 max-h-96 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="caption-top px-4 py-3 text-left text-slate-600">Working preview: first {previewRows.length} of {(data.rows.length - duplicateReview.excluded.size).toLocaleString()} retained data rows. {duplicateReview.excluded.size.toLocaleString()} duplicate copies excluded. Row numbers refer to the original upload. {changedCells} approved cell {changedCells === 1 ? "edit" : "edits"} before duplicate exclusions. Approved edits are highlighted in green; missing cells in amber.</caption>
              <thead className="bg-slate-50">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3">Row</th>
                  {data.headers.map((header, index) => <th key={index} scope="col" className="min-w-36 border-b border-slate-200 px-4 py-3 whitespace-pre-wrap">{header}</th>)}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((rowNumber) => {
                  const rowIndex = rowNumber - 1;
                  const row = working.rows[rowIndex];
                  return <tr key={rowNumber} className="border-b border-slate-100 last:border-0">
                    <th scope="row" className="px-4 py-3 font-normal text-slate-500">{rowIndex + 1}</th>
                    {row.map((value, columnIndex) => {
                      const isMissing = value.trim() === "";
                      const isChanged = value !== data.rows[rowIndex][columnIndex];
                      return <td key={columnIndex} title={isChanged ? `Original value: ${data.rows[rowIndex][columnIndex]}` : undefined} className={`max-w-80 px-4 py-3 align-top break-words whitespace-pre-wrap ${isMissing ? "bg-amber-50" : isChanged ? "bg-emerald-50" : ""}`}>
                        {isMissing ? <span className="italic text-amber-900">{value === "" ? "Empty" : "Whitespace only"}<span className="sr-only"> (missing value)</span></span> : value}
                        {isChanged && <span className="sr-only"> (approved edit)</span>}
                      </td>;
                    })}
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <CsvIssues key={data.uploadId} data={working} profile={workingProfile} suggestions={suggestions} decisions={decisions} onDecision={decide} duplicateReview={duplicateReview} onDuplicateDecision={decideDuplicateGroup}
            semanticReview={localAnalysis && <SemanticReview key={`semantic-${data.uploadId}-${revision}`} headers={data.headers} index={localAnalysis.index} ready={!loading} pendingCapitalization={suggestions.filter(s => !decisions[s.id]).length} onChange={reviewSemantic} />}
          />
          <CsvExport key={`export-${data.uploadId}`} data={working} fileName={data.fileName} pending={suggestions.filter((suggestion) => !decisions[suggestion.id]).length} disabled={loading} excluded={duplicateReview.excluded} exclusionRevision={exclusionRevision} />
        </div>
      )}
    </section>
  );
}
