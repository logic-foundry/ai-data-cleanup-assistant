# Presentation demo

Upload `presentation-demo.csv`: 43 data rows, 7 columns, entirely synthetic contacts.

1. Capitalization: 4 groups (contact_name, company, status, city). Choose Active for status: 17 cells change, so the preview has two pages. Accept on either page to apply all 17 corrections.
2. Duplicates: 3 groups: rows 1/41, 2/42, and 3/43. The second pair differs in capitalization and surrounding spaces. Keep first row in every group to retain 40 rows. Different record IDs elsewhere deliberately prevent whole-row matches.
3. Missing values: 4 cells: contact_name row 5, city row 6 (spaces only), quantity row 7, notes row 8. Zero and the literal texts N/A, null, unknown, and false are retained.
4. AI: finish capitalization review first. Select company, review the transmitted values, then approve analysis. Candidates include IBM / International Business Machines, Microsoft Corporation / Microsoft Corp., and Google / Google LLC. Actual suggestions and chosen targets can vary; AI may return no suggestion when uncertain. Contact names and notes are not candidates.
5. Export: accepted edits and duplicate exclusions appear in the reviewed file. IDs retain leading zeros. Notes exercise commas, embedded quotes, and accented text. Row 4 contains the harmless formula =1+1 to demonstrate optional spreadsheet protection: with protection enabled, export prefixes it with an apostrophe.

For a smooth recording, demonstrate capitalization, then duplicates, then missing values, then AI and export. Changing capitalization or accepting AI edits resets duplicate decisions because matching records may change; if needed, reapply duplicate decisions immediately before exporting. With all three groups excluded, the final file has 40 data rows. Missing values remain unchanged.
