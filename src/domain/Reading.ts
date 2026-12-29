import type { Employer, Payslip } from "./Payslip.ts";
import type { Document, Row } from "./Pdf.ts";

/** What each country's own rules read. `Parse.ts` works out the rest. */
export type Reading = Pick<
  Payslip,
  | "year"
  | "month"
  | "employer"
  | "items"
  | "unknown"
  | "net"
  | "ral"
  | "salaries"
  | "yearlyBonus"
  | "leave"
  | "ended"
  | "fund"
  | "taxable"
  | "taxRate"
>;

/** Some payslips write the minus at the end. */
export const isAmount = (text: string) => /^-?\d[\d.,\s]*-?$/.test(text);

// Commas are sometimes lost in extraction, so rely on the fixed number of decimals.
export const toNumber = (text: string, decimals = 2) =>
  ((/^-|-$/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ""))) / 10 ** decimals;

export const lineOf = (row: Row) => row.tokens.map((token) => token.text).join(" ");

export const find = (document: Document, pattern: RegExp, decimals = 2) => {
  const found = document.text.match(pattern)?.[1];
  return found === undefined ? null : toNumber(found, decimals);
};

/** The rows between the one with a box's name and the next box. */
export const box = ({ rows }: Document, name: RegExp, next: RegExp) => {
  const start = rows.findIndex((row) => name.test(lineOf(row)));
  if (start < 0) return [];
  const below = rows.slice(start + 1);
  const end = below.findIndex((row) => next.test(lineOf(row)));
  return end < 0 ? below : below.slice(0, end);
};

/** The first amount that ends between two edges. */
export const cell = (rows: ReadonlyArray<Row>, from: number, to: number) => {
  for (const { page, tokens, y } of rows) {
    for (const { text, x1 } of tokens) {
      // A long amount touches the name of its row.
      const printed = text.replace(/^[A-Z ]+(?=\d)/, "");
      if (x1 > from && x1 <= to && isAmount(printed)) return { page, y, amount: toNumber(printed) };
    }
  }
  return undefined;
};

/** A company's name, before its legal form. */
const COMPANY =
  /^(?:\d+\s+)?(.+?)[\s.,]+(?:S\.?\s?[Pp]\.?\s?A|S\.?\s?[Rr]\.?\s?[Ll]|S\.?[Aa]\.?[Ss]|S\.?[Nn]\.?[Cc]|S\.?A|S\.?L\.?U?)\b/gm;
/** Who makes the payroll software signs the payslips too. */
const VENDOR = /^(Teamsystem|Zucchetti)\b/i;

const capitalized = (name: string) =>
  name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (start) => start.toUpperCase())
    : name;

/** Who pays. `taxNumber` only matches a company's, never the employee's own. */
export const employerOf = (document: Document, taxNumber: RegExp): Employer | null => {
  const id = document.text.match(taxNumber)?.[0];
  if (id === undefined) return null;
  const name = [...document.text.matchAll(COMPANY)]
    .map(([, company = ""]) => company)
    .find((company) => !VENDOR.test(company));
  return { id, name: name === undefined ? null : capitalized(name) };
};
