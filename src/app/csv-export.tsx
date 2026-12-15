"use client";

import { useId, useState } from "react";
import type { CsvData } from "@/lib/csv";
import { prepareCsvExport } from "@/lib/csv-export";

export default function CsvExport({ data, fileName, pending, disabled, excluded, exclusionRevision }: {
  data: CsvData;
  fileName: string;
  pending: number;
  disabled: boolean;
  excluded: ReadonlySet<number>;
  exclusionRevision: number;
}) {
  const [protectFormulae, setProtectFormulae] = useState(true);
  const [lastDownload, setLastDownload] = useState<{ data: CsvData; protectFormulae: boolean; protectedCells: number; exclusionRevision: number } | null>(null);
  const [error, setError] = useState("");
  const protectionId = useId();
  const helpId = useId();

  function download() {
    setError("");
    try {
      const exported = prepareCsvExport(data, fileName, protectFormulae, excluded);
      const url = URL.createObjectURL(new Blob([exported.text], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = exported.fileName;
        document.body.appendChild(link);
        link.click();
        setLastDownload({ data, protectFormulae, protectedCells: exported.protectedCells, exclusionRevision });
      } finally {
        link.remove();
        // Let the browser begin reading the download before releasing its URL.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setError("Could not prepare the CSV download. Please try again.");
    }
  }

  return (
    <section aria-label="Export reviewed CSV" className="mt-6 rounded-xl border border-slate-200 p-4 sm:p-6">
      <h4 className="font-semibold">Export reviewed CSV</h4>
      <p id={helpId} className="mt-2 text-sm text-slate-600">Downloads {(data.rows.length - excluded.size).toLocaleString()} retained data rows with accepted edits. {excluded.size.toLocaleString()} duplicate copies excluded. Rejected and pending suggestions leave their values unchanged. {pending > 0 && `${pending} capitalization suggestions are still pending.`}</p>
      <div className="mt-3 flex items-start gap-2">
        <input id={protectionId} type="checkbox" checked={protectFormulae} onChange={(event) => setProtectFormulae(event.target.checked)} disabled={disabled} className="mt-1 size-4 accent-indigo-600" />
        <label htmlFor={protectionId} className="text-sm">Protect formula-like values for spreadsheets</label>
      </div>
      <p className="mt-2 text-sm text-slate-600">{protectFormulae
        ? "Adds an apostrophe to formula-like values in the download, including headers and negative numbers. Working data stays unchanged."
        : "Exports reviewed values exactly. Formula-like text may be interpreted as formulas by spreadsheet apps."}</p>
      <button type="button" onClick={download} disabled={disabled} aria-describedby={helpId} className="mt-4 rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">Download reviewed CSV</button>
      {lastDownload?.data === data && lastDownload.exclusionRevision === exclusionRevision && lastDownload.protectFormulae === protectFormulae && <p role="status" className="mt-3 text-sm text-emerald-800">Download requested. {lastDownload.protectedCells} formula-like values protected.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </section>
  );
}
