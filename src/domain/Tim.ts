import type { Layout, Part } from "./Italy.ts";
import { type Category, type Employer, round, sum } from "./Payslip.ts";
import type { Document, Row } from "./Pdf.ts";
import { box, cell, isAmount, lineOf, toNumber } from "./Reading.ts";

// The TIM group's own layout, such as Olivetti's. Contributions and taxes are lines without
// a code, and what the employer gives to the pension fund is only in a box below.

export const isTim = (document: Document) => /TIM PER NOI/.test(document.text);

/** The payslip has the employer's name only in its logo, and no tax number. At the top there
 * is a code for the company, after the one for the payslip. */
const COMPANY = /^\d{8} ([A-Z]\d{3}) [A-Z]{4} [A-Z]\d{3}$/;
const NAMES: Readonly<Record<string, string>> = { A200: "Olivetti" };

const employer = ({ rows }: Document): Employer | null => {
  const id = rows
    .flatMap(({ tokens }) => tokens)
    .map(({ text }) => text.match(COMPANY)?.[1])
    .find(Boolean);
  return id === undefined ? null : { id: `TIM ${id}`, name: NAMES[id] ?? null };
};

const lines = (document: Document) => box(document, /^VOCE DESCRIZIONE/, /^CONTRIBUTI PREVID/);
const summary = (document: Document) => box(document, /^VOCE DESCRIZIONE/, /^RITENUTE FISCALI/);

/** Where the totals of what is paid and taken end, and the net between them. */
const PAID = [440, 465] as const;
const NET = [510, 530] as const;
const TAKEN = [540, 560] as const;

const net = (document: Document) => {
  const start = document.rows.findIndex((row) => lineOf(row).startsWith("CONTRIBUTI PREVID"));
  const totals = document.rows.slice(start, start + 1);
  const printed = cell(summary(document).slice(lines(document).length), ...NET);
  if (printed !== undefined) return printed.amount;
  // It's left empty when nothing is paid, because the month's debt goes to the next one.
  const paid = cell(totals, ...PAID);
  return paid !== undefined && paid.amount === cell(totals, ...TAKEN)?.amount ? 0 : null;
};

/** The fixed part of the "premio annuo", from what was paid for 3 and for 6 months. It's paid
 * once a year, on top of the 13 salaries. */
const YEARLY_BONUS = 1032.91;
/** The last column is how many seniority raises there are, not money. */
const RAISES = 525;

const monthly = (document: Document) => {
  const [row] = box(document, /^MINIMO CONTINGENZA/, /^VOCE DESCRIZIONE/);
  const parts = row?.tokens.filter(({ text, x1 }) => isAmount(text) && x1 < RAISES) ?? [];
  return parts.length === 0 ? null : sum(parts.map(({ text }) => toNumber(text)));
};
const ral = (document: Document) => {
  const month = monthly(document);
  return month === null ? null : round(month * 13 + YEARLY_BONUS);
};

/** Holidays are in days here, and in hours in the app, which counts 8 of them a day. */
const HOURS = 8;
/** This year's and the two before. The next columns are other kinds of leave. */
const HOLIDAYS = 180;

const leave = (document: Document) => {
  // What was left has been paid.
  if (/\bCESSAZIONE \d/.test(document.text)) return 0;
  const rows = box(document, /^DETTAGLIO DETRAZIONI/, /^FESTIV\./);
  const daysIn = (name: string) =>
    rows
      .filter((row) => row.tokens[0]?.text === name)
      .flatMap(({ tokens }) => tokens.filter(({ text, x1 }) => isAmount(text) && x1 < HOLIDAYS))
      .map(({ text }) => toNumber(text));
  // An empty balance is zero, once there was something to take.
  return daysIn("DIRITTO").length === 0 ? null : round(sum(daysIn("RESIDUO")) * HOURS);
};

/** The amounts of the pension fund's box. */
const FUND = [340, 376] as const;

const boxes = (document: Document): ReadonlyArray<Part> => {
  const all = summary(document);
  const tfr = all.findIndex((row) => /QUOTA TFR/.test(lineOf(row)));
  const end = all.findIndex((row) => /QUOTA DEDUCIBILE/.test(lineOf(row)));
  const given = (category: Category, label: string, rows: ReadonlyArray<Row>) => {
    const found = cell(rows, ...FUND);
    return found === undefined || found.amount === 0
      ? []
      : [{ category, label, page: found.page, y: found.y, amount: Math.abs(found.amount) }];
  };
  return tfr < 0 || end < tfr
    ? []
    : [
        ...given(
          "memoEmployer",
          "Previdenza complementare, quota dell'azienda",
          all.slice(tfr + 1, end),
        ),
        ...given("memoTfr", "TFR alla previdenza complementare", all.slice(tfr, tfr + 1)),
      ];
};

export const tim: Omit<Layout, "period"> = {
  rows: lines,
  line: /^((?:[\dA-Z/][\dA-Z]{3}(?=\s))?)\s*(.*)$/,
  infoEdge: 400,
  isPay: (x) => x < 470,
  employer,
  net,
  ral,
  // The yearly bonus counts as a part of one.
  salaries: (document) => {
    const [year, month] = [ral(document), monthly(document)];
    return year === null || month === null || month === 0 ? null : year / month;
  },
  leave,
  taxable: ({ rows }) =>
    cell(
      rows.filter((row) => lineOf(row).startsWith("PROGRESSIVI ANNO")),
      100,
      180,
    )?.amount ?? null,
  boxes,
};
