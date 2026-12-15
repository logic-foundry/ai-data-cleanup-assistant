/** Shared domain data. Values and shared row references must be treated as immutable. */
export type CsvData = {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
};
