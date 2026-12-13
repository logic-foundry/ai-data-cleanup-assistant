# AI Data Cleanup Assistant

A human-reviewed CSV cleanup tool for Project 4 of the One Day Build Challenge.
The goal is to combine fast deterministic profiling with targeted AI suggestions,
while keeping the user in control of every applied change.

## Current status

Next.js App Router, React, strict TypeScript, Tailwind CSS, and GitHub Actions.
CSV upload reads files locally, validates their structure, and previews the first
20 rows. Local checks detect missing values, potential duplicate rows, and capitalization
inconsistencies across the full file. Capitalization suggestions can be reviewed,
accepted, rejected, or reopened. The working data can be downloaded as a reviewed
CSV. Demo data, other profiling checks, AI analysis, batch undo/redo history, and
JSON audit export are not implemented yet.
This is not the finished challenge submission.

## Run locally

Use Node.js 24 LTS and npm (the Node version is also recorded in `.nvmrc`).

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No API key is needed to run the current foundation.

```sh
npm run check
npm run build
npm start
```

`check` runs strict TypeScript checks and CSV parser/profiling/edit/export tests. `npm test`
runs those tests without type checking. `start` serves a production build.

## CSV upload

Choose a `.csv` file using the file picker. The browser reads the file locally;
no file content is uploaded to a server or sent to an AI service. Refreshing the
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
than just the preview. Only explicitly accepted capitalization edits change the
working view. No data is sent to AI.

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
- Missing-value correction, semantic AI suggestions, and duplicate resolution
  are still pending. Detection flags never trigger deletion.

## Capitalization review

Each group proposes its most frequent existing spelling. Ties use the first
spelling encountered. This is a deterministic local rule, not a claim that the
spelling is correct and not an AI result. Case-sensitive identifiers may need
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

## Export reviewed CSV

Download reviewed CSV saves `<original-name>-reviewed.csv` locally, including all
data rows and columns in their existing order, not just the preview. Only accepted
edits affect the working values. Pending or rejected suggestions do not change
values, duplicate records remain, and exporting does not change review decisions.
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
  cannot be restored. No server request, AI call, or audit JSON is involved.

## Planned workflow

1. Upload a CSV or load synthetic demo data.
2. Profile duplicates, missing values, and type inconsistencies locally.
3. Explicitly request AI suggestions using bounded summaries and samples.
4. Review grouped rules and before/after values; accept or reject proposed edits.
5. Undo or redo an approved batch, then export the CSV and a JSON audit log.

## Architecture and scope

- `src/app/`: application shell and UI; the server AI route will live here too.
- Deterministic profiling and transformations will be separate pure TypeScript modules.
- The original CSV will remain unchanged; approved rules will produce the working view.
- AI will propose categorical standardization rules, not rewrite the complete file.
- Server output must be validated before the client can offer a proposed change.
- No database, account system, stored uploads, or separate backend service is planned.

Next.js keeps the React interface and server endpoint in one deployment. This
deliberately limits infrastructure for a one-day project. Gemini is the proposed
free-tier provider; the AI integration will sit behind a small provider boundary.

## Environment and secrets

When live AI is implemented, copy `.env.example` to `.env.local` and configure
`GEMINI_API_KEY` and an available free-tier `GEMINI_MODEL` locally.
`.env.local` is ignored by Git. Never put a key in a `NEXT_PUBLIC_` variable or
commit credentials. The current foundation does not call any AI service.

## Deployment plan

Import this repository into Vercel as a Next.js project using the Hobby plan and
Node.js 24. Default build settings are sufficient (`npm run build`). Add AI
environment variables through the Vercel project settings when the integration is ready.
The production application is available at
https://ai-data-cleanup-assistant-zeta.vercel.app/.
CSV upload, the loaded-filename fix, and local detection have been pushed to main.
Capitalization review, CSV export, comparison fixes, and performance improvements
have been pushed to `develop`. Missing-value detection is pending review and
commit on `develop`. Merge approved releases into `main` for production.
Live AI verification is still pending.

Use free tiers only; do not enable a paid fallback. Hosting and model quotas apply,
and free service availability is not guaranteed. AI failure must leave local review
and export usable. Use synthetic data while developing the AI integration.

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
