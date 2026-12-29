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

/** How far under its header an amount can be, from the middle of one to the other's. */
const UNDER = 18;

/** The amount under a header, in a table: next to it on the page, but not in the text, which
 * goes a line at a time. */
export const findUnder = (document: Document, header: string, pattern: RegExp, decimals = 2) => {
  for (const row of document.rows) {
    const name = row.tokens.find((token) => token.text === header);
    if (name === undefined) continue;
    const found = document.rows
      .filter(({ page, y }) => page === row.page && y < row.y && row.y - y <= UNDER)
      .flatMap((below) => below.tokens)
      .find(({ text, x0, x1 }) => x0 < name.x1 && x1 > name.x0 && pattern.test(text));
    if (found !== undefined) return toNumber(found.text, decimals);
  }
  return null;
};

/** The amount of a header, in a table: the one under it, or beside it. The text can have
 * another column's after a line break, so that one only counts when the page's rows don't have
 * the header by itself. */
export const findAt = (document: Document, header: string, amount: RegExp, decimals = 2) => {
  const under = findUnder(document, header, new RegExp(`^(?:${amount.source})$`), decimals);
  if (under !== null) return under;
  const inRows = document.rows.some(({ tokens }) => tokens.some(({ text }) => text === header));
  const gap = inRows ? "[^\\S\\n]+" : "\\s+";
  const name = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return find(document, new RegExp(`${name}${gap}(${amount.source})`), decimals);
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
