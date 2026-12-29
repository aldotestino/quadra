import { type Category, type Item, round, sum } from "./Payslip.ts";
import type { Document, Row } from "./Pdf.ts";
import { employerOf, find, isAmount, lineOf, type Reading, toNumber } from "./Reading.ts";

// Payslips from Deel's Spanish company. Other payroll software uses the same words
// in other places, so its payslips need a layout of their own.

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const PERIOD = new RegExp(`(${MONTHS.join("|")})(?:\\s+de)?\\s+(20\\d\\d)`, "i");
/** A company's CIF. A person's NIF starts with a digit, or with X, Y or Z. */
const CIF = /\b[A-HJNP-SUVW]\d{7}[\dA-J]\b/;
const NET = /L[ií]quido\s+a\s+percibir\s+(-?[\d.]+,\d\d)/i;

/** The employee's contract, without what changes from month to month. */
const CONTRACT = /^(Salario Base|Plus Convenio|Mejora Voluntaria|Paga Extra)/i;
/** The extra salaries, when they are spread over the year. */
const EXTRA = /^Paga Extra/i;
/** What a deduction takes, such as "(24.00%)". */
const RATE = /\s*\(([\d.,]+)\s*%\)$/;
/** Payroll counts every whole month as 30 days. */
const WHOLE_MONTH = 30;

/** Some months are spelled as in Italian, so the words around them tell. */
export const isSpanish = (document: Document) =>
  /devengos/i.test(document.text) && /percibir/i.test(document.text);

/** The lines are between the names of the columns and their totals. */
const tableOf = (rows: ReadonlyArray<Row>) => {
  for (const [i, row] of rows.entries()) {
    const edge = (name: string) => row.tokens.find((token) => token.text === name)?.x0;
    const [pay, deductions] = [edge("DEVENGOS"), edge("DEDUCCIONES")];
    if (pay === undefined || deductions === undefined) continue;
    const below = rows.slice(i + 1);
    const end = below.findIndex((other) => /T\. DEVENGADO/.test(lineOf(other)));
    return { pay, deductions, lines: end < 0 ? below : below.slice(0, end) };
  }
  return undefined;
};

/** The payslip explains its own marks: `*` is pay, and `-` isn't, so it has no
 * contributions. Deductions have no mark. */
const categoryOf = (mark: string, label: string): Category | undefined => {
  if (mark === "*") return "pay";
  return mark === "-" ? "expenses" : kindOf(label);
};

/** What a deduction is, from its name alone. */
export const kindOf = (label: string): Category | undefined => {
  if (/\bIRPF\b/i.test(label)) return "irpef";
  return /^Cotizaci[oó]n/i.test(label) ? "social" : undefined;
};

/** Reads a Spanish payslip, or returns `undefined` when its layout isn't known. */
export const readSpanish = (document: Document): Reading | undefined => {
  const period = document.text.match(PERIOD);
  const table = tableOf(document.rows);
  if (period?.[1] === undefined || table === undefined) return undefined;

  const items: Array<Item> = [];
  const unknown: Array<string> = [];
  const taxRates: Array<number> = [];
  const contract: Array<{
    readonly label: string;
    readonly amount: number;
    readonly days: number;
  }> = [];

  for (const row of table.lines) {
    const at = row.tokens.findIndex((token) => /[a-z]/i.test(token.text));
    const last = row.tokens.at(-1);
    const [, mark = "", name = ""] = row.tokens[at]?.text.match(/^([*-]*)\s*(.*)$/) ?? [];
    if (last === undefined || !isAmount(last.text) || last.x1 < table.pay) continue;
    // Two asterisks are for information only.
    if (name === "" || mark === "**") continue;

    // Without its rate, a line keeps its name when the rate changes.
    const full = name.replace(RATE, "");
    const category = categoryOf(mark, full);
    const rate = name.match(RATE)?.[1];
    if (category === "irpef" && rate !== undefined) taxRates.push(toNumber(rate));
    // Its group already says that it's a contribution.
    const label = category === "social" ? full.replace(/^Cotizaci[oó]n\s+/i, "") : full;
    const before = row.tokens[at - 1]?.text ?? "";
    const code = /^\d+$/.test(before) ? before : "";
    if (category === undefined) unknown.push(`${code} ${label}`.trim());

    const amount = round((last.x1 > table.deductions ? -1 : 1) * toNumber(last.text));
    items.push({ code, label, category: category ?? "other", amount, page: row.page, y: row.y });
    if (CONTRACT.test(label)) {
      contract.push({ label, amount, days: toNumber(row.tokens[0]?.text ?? "") });
    }
  }

  // A part of a month, or extra salaries paid apart, don't tell the year's salary.
  const regular =
    contract.some(({ label }) => EXTRA.test(label)) &&
    contract.every(({ days }) => days === WHOLE_MONTH);
  return {
    year: Number(period[2]),
    month: MONTHS.indexOf(period[1].toLowerCase()) + 1,
    employer: employerOf(document, CIF),
    items,
    unknown,
    net: find(document, NET),
    ral: regular ? round(sum(contract.map(({ amount }) => amount)) * 12) : null,
    salaries: null,
    yearlyBonus: null,
    leave: null,
    ended: false,
    fund: null,
    taxable: null,
    // Arrears have a line and a rate of their own.
    taxRate: taxRates.length === 1 ? (taxRates[0] ?? null) : null,
  };
};
