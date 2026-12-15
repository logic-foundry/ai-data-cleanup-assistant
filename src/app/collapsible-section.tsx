"use client";

import { useId, useState, type ReactNode } from "react";

export default function CollapsibleSection({ title, summary, level = 4, defaultExpanded = false, children }: {
  title: string;
  summary?: string;
  level?: 4 | 5 | 6;
  defaultExpanded?: boolean;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const id = useId();
  const Heading = level === 4 ? "h4" : level === 5 ? "h5" : "h6";

  return (
    <section aria-labelledby={`${id}-title`} className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <Heading className={level === 4 ? "text-lg font-semibold" : "font-semibold"}>
        <button
          id={`${id}-title`}
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-content`}
          onClick={() => setExpanded(previous => !previous)}
          className="flex w-full items-center gap-3 px-4 py-4 text-left hover:bg-slate-50 focus-visible:-outline-offset-4 sm:px-6"
        >
          <span className="min-w-0 flex-1 break-words">{title}</span>
          {summary && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{summary}</span>}
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} className={`size-5 shrink-0 text-slate-500 transition-transform ${expanded ? "rotate-180" : ""}`}>
            <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </Heading>
      {/* Keep review components mounted so collapsing never resets their state. */}
      <div id={`${id}-content`} hidden={!expanded} className="border-t border-slate-200 p-4 sm:p-6">
        {children}
      </div>
    </section>
  );
}
