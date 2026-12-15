# Conservative review and performance refactor

Reviewed all source modules, configuration, CI, dependencies and regression tests
before structural changes. No dependencies or upload limits were changed. No AI
network requests are needed for the benchmarks or automated tests.

## Decisions and boundaries

- Domain: `csv-data.ts` owns the readonly data model, independently of Papa Parse.
  `csv.ts` re-exports its type to preserve existing imports. Profiling,
  capitalization and duplicate rules remain pure and framework-independent.
- Application: `review-workflow.ts` coordinates local analysis and corrections,
  reusing the original analysis when there are no accepted corrections. Review
  state types no longer come from a React component. `semantic-budget.ts` owns
  quota, concurrency, caching and retry orchestration with an injected provider.
- Infrastructure: `gemini-provider.ts` owns the SDK and JSON output adapter;
  `semantic-service.ts` composes configuration, provider and orchestration while
  preserving existing exports. Papa parsing/export remain in their existing adapters.
- Presentation: components retain their layout, decisions, collapse defaults,
  pagination anchors and callbacks. The upload component delegates calculations
  rather than implementing another dataset scan itself.

This is incremental separation, not a folder-wide architecture migration. No
repositories, controllers, worker framework or general-purpose plugin layer was added.

## Changes with concrete benefits

- One initial profiling pass instead of two. No-op/rejected local reviews reuse
  original data and analysis; the public correction executor retains its existing
  outer-array-copy contract.
- Semantic analysis/rejection with no accepted rules also reuses local working data.
- Profiling computes trimmed/lowercase values once per cell, using the same values
  for row keys and column groups. Capitalization detection exits as soon as two
  trimmed variants differ rather than building a Set for every group.
- Application analysis retains semantic Maps only for eligible column contexts,
  sharing existing row arrays. The public profiler's default index behavior stays
  unchanged. No candidate eligibility, payload or frequency rules changed.
- Changed-cell counting skips shared unchanged rows and returns immediately for
  an unchanged dataset: O(rows + cells in changed rows), instead of O(all cells).
- One memoized decision-count pass replaces repeated filtering/allocation in the UI.
- Scratch/output directories no longer enter TypeScript project checking.

The row generator, copy-on-write edits, bounded candidate selection, exclusion Set,
block preview index, formula protection and export format were already appropriate
and were retained. AI model, schema validation, quotas, cache limits and retry policy
were retained. Candidate processing is bounded and was not rewritten for tiny gains.

## Measurements

Node 24.19.0 on the local Windows host, synthetic data with one sparse case edit,
one unique ID column and repeated values in other columns. Five timed samples per
case, warmup, explicit GC outside timing, before/after order alternated in the
same process. Values below are medians in milliseconds against commit `219511c`.
Results vary with GC, machine load, value cardinality and text lengths; this is
not a browser rendering or peak-memory benchmark. No claim is made that every
real dataset will achieve these ratios.

| Rows × columns | Profile before → after | Initial review before → after | Changed count before → after |
|---|---:|---:|---:|
| 4,000 × 10 | 35.52 → 27.09 | 45.11 → 14.20 | 2.07 → 0.07 |
| 4,000 × 50 | 82.44 → 58.58 | 158.68 → 57.62 | 7.07 → 0.08 |
| 10,000 × 10 | 59.95 → 44.94 | 80.15 → 26.98 | 5.90 → 0.08 |
| 10,000 × 50 | 180.00 → 140.69 | 357.14 → 133.17 | 16.29 → 0.13 |
| 50,000 × 10 | 253.16 → 195.62 | 464.74 → 156.04 | 14.20 → 0.41 |
| 50,000 × 50 | 619.50 → 456.76 | 2,529.17 → 972.91 | 55.70 → 0.92 |

`benchmarks/csv.mjs` also exercises raw Papa parsing, candidate extraction, sparse
application and export. Parsing above 5,000 rows is explicitly a raw library stress
test; application parsing still rejects those files. Those unchanged-path timings
were noisy and are not presented as improvements.

To repeat the paired comparison, put `profile.ts`, `capitalization.ts`,
`semantic.ts`, and `csv-export.ts` from commit `219511c` in
`tmp/refactor-baseline/`, then run `node --expose-gc benchmarks/compare.mjs`.
Run `node --expose-gc benchmarks/csv.mjs` for the current implementation alone.
These are manual benchmarks, not timing assertions in CI.

## Validation and remaining limits

`npm run check` covers 65 tests and strict TypeScript. Added coverage verifies
analysis/data identity reuse, sparse counting without reading shared cells,
50,000-row corrections, candidate frequency/index behavior, shared decision counts
and injected-provider orchestration. Existing tests retain original immutability,
stale validation, preview independence, duplicate undo, CSV round trips and quota behavior.
Production build is checked separately. No lint script or lint configuration exists;
no dependency was added merely to report a lint pass.

4,000 rows remain within supported limits if the file is at most 2 MiB. 10,000 and
50,000+ rows are library stress cases, not newly supported uploads. Many wide,
high-cardinality columns still require large profiling Maps and can block the
browser's main thread. Consider worker-backed parsing/profiling and measured memory
budgets before raising limits. Export still materializes its string in memory;
streaming export is a separate change. Cell edits still reprofile changed working
data; arbitrary incremental index maintenance was deferred due to regression risk.

AI budgets/cache remain instance-local, not distributed project-wide enforcement.
Privacy/eligibility restrictions and the distinction between pre-exclusion analysis
and retained-row export are unchanged. The page's audit-log wording still exceeds
implemented functionality; this review deliberately did not change product copy.
