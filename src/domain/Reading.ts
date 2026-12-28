import type { Payslip } from "./Payslip.ts";
import type { Document, Row } from "./Pdf.ts";

/** What each country's own rules read. `Parse.ts` works out the rest. */
export type Reading = Pick<
  Payslip,
  "year" | "month" | "items" | "unknown" | "net" | "ral" | "leave" | "fonteRate" | "taxable"
>;

export const isAmount = (text: string) => /^-?\d[\d.,\s]*$/.test(text);

// Commas are sometimes lost in extraction, so rely on the fixed number of decimals.
export const toNumber = (text: string, decimals = 2) =>
  ((text.startsWith("-") ? -1 : 1) * Number(text.replace(/\D/g, ""))) / 10 ** decimals;

export const lineOf = (row: Row) => row.tokens.map((token) => token.text).join(" ");

export const find = (document: Document, pattern: RegExp, decimals = 2) => {
  const found = document.text.match(pattern)?.[1];
  return found === undefined ? null : toNumber(found, decimals);
};
