# CSV Cleanup Assistant

A human-reviewed CSV cleanup tool for Project 4 of the One Day Build Challenge.
The application uses deterministic local checks and capitalization suggestions,
while keeping the user in control of every applied change.

## Current status

Next.js App Router, React, strict TypeScript, Tailwind CSS, and GitHub Actions.
CSV upload reads files locally, validates their structure, and previews the first
20 rows. Local checks detect missing values, potential duplicate rows, and capitalization
inconsistencies across the full file. Capitalization suggestions can be reviewed,
accepted, rejected, or reopened. The working data can be downloaded as a reviewed
CSV. Optional semantic normalization proposes public categorical aliases for review.
Demo data, other profiling checks, batch undo/redo history, and
JSON audit export are not implemented yet.
This is not the finished challenge submission.

## Run locally

Use Node.js 24 LTS and npm (the Node version is also recorded in `.nvmrc`).

```sh
npm ci
npm run dev
```

Open http://localhost:3000. For the fixed
project preview address, run `npm run dev -- --hostname 127.0.0.1 --port 3047`.

```sh
npm run check
npm run build
npm start
```

`check` runs strict TypeScript checks and CSV parser/profiling/edit/export tests. `npm test`
runs those tests without type checking. `start` serves a production build.

## CSV upload

Choose a `.csv` file using the file picker. The browser reads the file locally;
file content stays local except explicitly approved semantic candidate summaries. Refreshing the
page clears the loaded data. A new valid file replaces the current file; a failed
replacement leaves the previous file visible. Remove file clears the preview.

- UTF-8 (with or without BOM), comma separator, and a required header row.
- Maximum 2 MB, 5,000 data rows, and 100 columns.
- Headers must be non-empty and unique. All data rows must match the header width;
  use empty fields for missing values. Completely empty lines are skipped.
- Quoted commas, escaped quotes, and embedded newlines are supported by
  [Papa Parse](https://www.papaparse.com/docs).
- Values remain text, preserving leading zeros and whitespace. Preview cells are
  rendered as text, including formula-like values and HTML-like strings.
- Other encodings and delimiters are outside this first upload step.

## Local checks

Checks run automatically after a successful upload, using all data rows rather
than just the preview. Only explicitly accepted edits change the
working view. Checks run entirely in your browser.

- Potential duplicates: every column matches either exactly or after trimming
  surrounding whitespace and lowercase
  comparison. Groups distinguish exact matches from capitalization-only matches.
  Repeated entirely blank records are excluded. All columns, including IDs,
  participate; matching names with different IDs do not establish duplicates.
- Capitalization inconsistencies: multiple spellings within the same column
  have the same trimmed lowercase value (for example, `Tom Hardy ` and `tom hardy`).
  Identical repeated values alone are not capitalization issues.
- Surrounding whitespace is ignored automatically for matching in every column,
  without modifying source data. Whitespace-only spelling differences do not
  produce capitalization suggestions. There are no email-specific or whitespace
  issue categories. Internal spaces, punctuation, accents, and leading zeros
  remain significant. These
  checks do not perform fuzzy matching or establish that records refer to the
  same person. Case-sensitive identifiers can produce intentional case variants.
- Missing values: empty strings and whitespace-only data cells (including tabs,
  newlines, and non-breaking spaces) are counted as missing. Results group them
  by column, show all affected data-row numbers, and report a total cell count.
  Checks cover the full working data, including entirely blank records retained
  by the parser; completely empty lines skipped on upload cannot be profiled.
  Header cells are excluded. Nonempty strings such as `0`, `false`, `N/A`, `null`,
  and `unknown` are not treated as missing. No replacements or deletions are made.
  Missing preview cells use an amber highlight and an Empty or Whitespace only
  label; source values and exact-value CSV export remain unchanged.
- Results show 10 groups per page, affected data-row numbers, sample duplicate
  records, and capitalization review cards. Row numbers exclude the header
  and skipped empty lines and match the preview. A row can appear in multiple checks;
  the group counts are not a count of unique bad rows or an accuracy score.
- Missing-value correction and duplicate resolution
  are still pending. Detection flags never trigger deletion.

## Capitalization review

Each group proposes its most frequent existing spelling. Ties use the first
spelling encountered. This is a deterministic local rule, not a claim that the
spelling is correct. Case-sensitive identifiers may need
to retain their original values.

- Choose any existing spelling in the group. Review the original and proposed
  values and affected row numbers in the paginated before/after table.
- Accept changes applies that group to the working view across the full file.
  Reject suggestion leaves its values unchanged. Nothing is applied on upload.
- Accepted and rejected cards remain visible with their status. Review again
  returns a group to pending and restores its original values if it was accepted,
  preserving other groups' approved edits. This is not a batch undo/redo history.
- Duplicate checks update from the working data; review cards remain based on
  the original upload. The working preview highlights changed cells and reports
  the approved cell count, including changes beyond the first 20 rows.
- The original data is retained in memory and never mutated. Removal, a new valid
  upload, or a page refresh clears decisions. A failed replacement preserves the
  existing working data and decisions. Data is not persisted; use the download
  button to save the current working CSV locally.

Working data uses copy-on-write: the outer row array is copied, each edited row
is cloned once before its first write, and unchanged rows and headers share the
original references. `CsvData` exposes read-only arrays to guard against downstream
mutation in TypeScript. These types do not freeze objects at runtime; all consumers
must respect immutability. Tests cover sharing, frozen originals, and independent
working views.

Capitalization preview and application are separate. `capitalizationEditsPage`
uses zero-based pages and returns `{ edits, totalEdits }`, counting from variant
row lengths and skipping whole groups before generating the requested page.
Preview cost is O(V + P) time and O(P) auxiliary space for V variants and page
size P. Invalid, non-integer, or unsafe pagination inputs throw `RangeError`;
pages past the end return an empty page with the full total. Empty results display
an explicit empty state.

Acceptance consumes the `capitalizationEdits` generator across every affected
row, regardless of preview navigation. It validates the selected spelling and
original cell values and preserves copy-on-write behavior. Approved-cell counts
also use variant lengths without constructing edit objects. Tests cover page
boundaries, rejected decisions, a million-row virtual preview and 50,000 applied
corrections. These library tests do not increase the upload limits above.

## Duplicate review

Potential duplicates reuse whole-row groups, comparing all columns after trimming
surrounding whitespace and lowercasing. Keep first row retains the first original
data-row ID with its current values and excludes the other copies. Keep all rows
rejects the suggestion. Review again restores the copies; no cells are combined.
Entirely blank records and records with differing IDs retain the existing detection rules.

Decisions mutate a small review-only exclusion Set from event handlers and trigger
a render revision. They do not copy dataset rows, clone the accumulated Set, or
rerun profiling. Acceptance/reversal is O(group size). Preview uses counts per
256-row block to skip fully excluded blocks, allocating only its visible row IDs.
Original row IDs stay stable. Group cards remain for review after acceptance.

Local checks, capitalization and semantic counts describe the data before duplicate
exclusions. Preview/export skip excluded rows. Value-changing capitalization or
semantic edits create fresh duplicate groups and reset duplicate decisions;
upload/removal also resets them, while failed uploads preserve them. Export traverses
retained data once for serialization and collects row references, not copied cells.
Output text is still built in memory. Tests cover 50,000 rows; the upload limit
remains 5,000 until parser/size/responsiveness limits are reviewed separately.

## Export reviewed CSV

Download reviewed CSV saves `<original-name>-reviewed.csv` locally, including all
data rows and columns in their existing order, not just the preview. Only accepted
edits affect the working values. Pending or rejected suggestions do not change
values, only explicitly approved duplicate copies are excluded, and exporting does not change review decisions.
Export remains available when suggestions are pending or no edits are accepted.

- Output uses UTF-8 with a BOM, comma separators, CRLF record separators, and
  quoted fields. Quotes and embedded newlines are escaped by Papa Parse. Text
  values, including leading zeros and whitespace, are preserved in the CSV;
  spreadsheet apps can still infer types, so import identifier columns as text.
- Spreadsheet protection is enabled by default and can be unchecked to preserve
  reviewed values exactly. It adds an apostrophe to formula-like headers and
  cells beginning with `=`, `+`, `-`, or `@` (including after whitespace), or a
  leading tab, carriage return, or newline. This also affects negative numbers.
  Apostrophes are export-only and do not alter the working preview. Exact-value
  mode preserves formula-like text, which spreadsheet apps may execute as formulas.
- Exports represent parsed data, not the original file bytes: quoting, BOM and
  record separators are standardized; completely empty lines skipped on upload
  cannot be restored. No server request or audit JSON is involved.

## Current workflow

1. Upload and validate a CSV locally.
2. Detect potential duplicates, missing values, and capitalization inconsistencies.
3. Review capitalization suggestions and accept, reject, or reopen them.
4. Optionally review and transmit public/synthetic categorical candidates for semantic analysis.
5. Accept or reject semantic mappings, then export with optional spreadsheet protection.

## Architecture and scope

- `src/app/`: application UI, upload, local review, and browser download.
- `src/lib/`: pure CSV parsing, profiling, capitalization edits, and export.
- The original CSV remains unchanged; accepted capitalization edits produce the working view.
- Deterministic CSV processing runs in the browser; optional Gemini calls run on the server.
- No database, account system, or stored uploads are used.

Existing `.env.local` files remain ignored by Git.

## Optional semantic normalization

The pipeline is deterministic profiling → deterministic review → indexed candidate
extraction → Gemini analysis → human review → deterministic correction. Semantic
review contains Capitalization review and AI Assisted Semantic Normalization.
Completing capitalization review first is strongly recommended, but AI remains
available with pending suggestions or no capitalization issues. Changing a local decision invalidates
semantic results and edits. Failed requests preserve prior review; a successful
new analysis replaces semantic decisions. Review again reverses an accepted mapping.

`profileCsv` optionally exposes distinct-value Maps using existing row-array
references. No extra dataset scan builds candidates, and no pairwise comparisons
are performed. Candidate extraction inspects distinct values, prioritizing frequency
in eligible categorical columns (company, organization, brand, country, category,
status, manufacturer, unit, currency, language). There are at most four columns,
20 values per column, and 100 distinct values per eligible column; omissions are
outside the analysis. Numeric/contact-like values and capitalization-only mappings
are excluded. These filters cannot prove data is public or nonsensitive: review
the exact payload and explicitly attest eligibility and data suitability first.
Never transmit personal, sensitive or confidential data.

Only context, compact IDs, values and frequencies are sent. Row indexes and complete
records stay local. Semantic equivalence remains a human judgment; structurally
valid output is not proof of equivalence. Ambiguous aliases should produce no
suggestion. Original data and capitalization decisions remain preserved.

Zod 4 is the response schema source of truth, converted using `z.toJSONSchema()`
for the official `@google/genai` SDK's native JSON output. `safeParse` plus local
ownership, target, source, chain/cycle and conflict checks validate every result.
Accepted rules adapt to the existing generator/copy-on-write correction executor;
row counts use indexed lengths and correction covers the full dataset.

The feature defaults off. See `.env.example`; configure the server key/model and
explicitly enable `SEMANTIC_ENABLED` and `SEMANTIC_ELIGIBLE` only after verifying
current [Google terms](https://ai.google.dev/gemini-api/terms),
[supported regions](https://ai.google.dev/gemini-api/docs/available-regions),
[pricing](https://ai.google.dev/gemini-api/docs/pricing) and project
[quotas](https://ai.google.dev/gemini-api/docs/rate-limits). Keep billing disabled;
a model name cannot guarantee free-tier entitlement. No paid fallback exists.
Vercel requests require a geolocated country in `SEMANTIC_ALLOWED_COUNTRIES` and
block EEA/Switzerland/UK free-tier use. Local development relies on operator/user
eligibility attestation. No age verification or universal sensitive-data detection
is claimed. The operator must keep the allowlist aligned with Google's terms.

Input/output/candidate/RPM/TPM/RPD budgets are configurable. Input token reservation
uses a conservative UTF-8 byte bound plus prompt/schema allowance, not a tokenizer.
RPD uses a stricter rolling 24-hour window. Server cache holds up to 32 validated
results for an hour; browser memory caches up to eight per review session (no local
storage). Concurrent provider requests are rejected; repeated validated inputs use
cache. One retry is allowed for HTTP 500/502/503/504, with a 500ms delay; SDK retries
are disabled. Quota 429, malformed, blocked and incomplete responses are not retried.

Budgets, cache and concurrency are **per server instance**, not distributed or
persistent across restarts; other apps sharing a project also consume Google's
quotas. Public production use needs shared quota enforcement/authentication before
claiming global limits. Local profiling remains synchronous; there are no Web
Workers. Profiling is O(rows × columns), indexed extraction has no quadratic value
comparisons, and corrections stream edits without per-cell arrays. Memory retains
additional Map entries pointing at existing row arrays. No contextual missing-value
or rule-discovery feature is implemented.

`npm run check` covers deterministic regressions, indexed extraction, schema and
conflict rejection, ambiguous empty output, cache expiry, retries, quotas, concurrency
and 5,000-row correction/export. Provider behavior is mocked in automated tests;
this does not establish live model quality. No lint script/config exists in this repo.

Local live verification with Gemini Flash-Lite identified IBM / International
Business Machines and Microsoft Corp. / Microsoft Corporation in synthetic data.
Browser testing covered rejection, reopening, acceptance, and CSV download:
20 approved cells across 40 rows, including rows beyond the preview; original
data and leading-zero IDs were preserved. Repeated identical analysis used the
validated cache. This narrow smoke test does not prove equivalence for arbitrary aliases.

## Deployment plan

Import this repository into Vercel as a Next.js project using the Hobby plan and
Node.js 24. Default build settings are sufficient (`npm run build`).

The production application is available at
https://ai-data-cleanup-assistant-zeta.vercel.app/.
Work is reviewed on `develop`; merge approved releases into `main` for production.
Changes are reviewed before committing and pushing.

## Demo data sources

- [CleanSmart test data generator](https://www.cleansmartlabs.com/tools/test-data-generator):
  synthetic contacts with reproducible seeded issues and an answer key.
- [Datanemics dirty customers](https://datanemics.com/datasets/dirty-customers/):
  synthetic CC0 customer data with intentionally inconsistent values.

No external datasets are bundled in this initial commit.

## Submission checklist

- Complete and verify the upload, analysis, approval, and export workflow.
- Document supported checks, sample coverage, limitations, and test results.
- Publish the repository and verify the deployed application.
- Record a five-minute walkthrough of the product, implementation, and tradeoffs.

## Development assistance

Codex assists with planning, implementation, and verification. Generated changes
are reviewed and checked; the final README will record actual test results and
known limitations rather than imply unimplemented features are complete.
