# AI Data Cleanup Assistant

A human-reviewed CSV cleanup tool for Project 4 of the One Day Build Challenge.
The goal is to combine fast deterministic profiling with targeted AI suggestions,
while keeping the user in control of every applied change.

## Current status

Next.js App Router, React, strict TypeScript, Tailwind CSS, and GitHub Actions.
CSV upload now reads files locally, validates their structure, and previews the
first 20 rows. Demo data, profiling, AI analysis, review actions, and exports
are not implemented yet.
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

`check` runs strict TypeScript checks and CSV parser tests. `npm test` runs only
the parser tests. `start` serves a production build.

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
The initial foundation is deployed at
https://ai-data-cleanup-assistant-go0lib1fx.vercel.app/.
The local CSV upload changes are pending review and deployment. Live AI
verification is still pending.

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
