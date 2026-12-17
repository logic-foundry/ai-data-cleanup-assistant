# CSV Cleanup Assistant

A browser-based tool for validating and cleaning CSV files. It combines deterministic checks with optional AI-assisted semantic normalization, while keeping the user in control of every change.

**Live demo:** https://ai-data-cleanup-assistant-zeta.vercel.app/

## Features

- Local CSV upload, validation, and paginated preview.
- Detection of missing values, potential duplicate rows, and capitalization inconsistencies across the full dataset (case-insensitive matching with surrounding whitespace ignored).
- Review, accept, reject, or reopen capitalization and duplicate suggestions.
- Optional Gemini-powered semantic normalization (e.g., IBM → International Business Machines).
- Reviewed CSV export with spreadsheet formula protection enabled by default.

## Run locally

Requires Node.js 24 LTS and npm.

```bash
npm ci
npm run dev
```

Open http://localhost:3000.

```bash
npm run check  # TypeScript and automated tests
npm run build  # Production build
npm start      # Serve production build
```

## Tech stack

Next.js (App Router), React, TypeScript, Tailwind CSS, Papa Parse, Gemini, Zod, and GitHub Actions.

- `src/app/`: UI and server-side AI integration.
- `src/lib/`: CSV parsing, profiling, correction, and export.

## Design and performance

- Deterministic processing runs entirely in the browser.
- Indexed distinct values avoid redundant dataset scans and pairwise comparisons.
- Generators stream corrections across the full dataset without allocating a list of every edit.
- Copy-on-write preserves the original data and clones only modified rows.
- Paginated previews limit rendering overhead; approved edits apply beyond the visible page.

## Optional AI normalization

Gemini suggests mappings between distinct categorical values. Only explicitly approved candidate summaries are sent to the server, not full CSV records. Review the exact payload before sending it. Never submit personal, sensitive, or confidential data.

The feature is disabled by default. See `.env.example` for configuration and verify Google's current eligibility and quota requirements before enabling it. Zod and deterministic validation reject invalid or conflicting mappings. Requests are limited and cached per server instance, with no paid fallback.

## Testing

Automated tests cover parsing, profiling, corrections, export, and AI response validation. Provider responses are mocked; a live Gemini smoke test also verified alias suggestions and reviewed CSV export using synthetic data.

## Limitations

- CSV files must use UTF-8, commas, and a header row; maximum 2 MB, 5,000 rows, and 100 columns.
- Missing values are detected but not automatically corrected.
- No persistent storage, batch undo/redo, or JSON audit export.
- AI suggestions require human review and are limited to eligible categorical values.
- Global quota enforcement would require shared server-side infrastructure.

## Deployment

Hosted on Vercel. Development changes are reviewed on `develop` and merged into `main` for production.
