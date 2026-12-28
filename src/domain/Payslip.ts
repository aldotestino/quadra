import { Schema } from "effect";
import { MONTHS } from "./Format.ts";
import { type Document, PageSize, type Row, type Token } from "./Pdf.ts";

/** 12 months, 13th and 14th. */
export const SALARIES_PER_YEAR = 14;

export const Category = Schema.Literals([
  "pay",
  "holiday",
  "expenses",
  "bonus",
  "social",
  "fonte",
  "irpef",
  "yearEnd",
  "local",
  "tax730",
  "other",
  // Paid by the employer to Fon.Te., so not part of the net.
  "memoEmployer",
  "memoTfr",
]);
export type Category = typeof Category.Type;

export const Item = Schema.Struct({
  code: Schema.String,
  label: Schema.String,
  category: Category,
  /** Euros. Negative when it lowers the net. */
  amount: Schema.Number,
  page: Schema.Number,
  y: Schema.Number,
});
export type Item = typeof Item.Type;

export const Payslip = Schema.Struct({
  /** `YYYY-MM`. */
  key: Schema.String,
  year: Schema.Number,
  month: Schema.Number,
  file: Schema.String,
  path: Schema.String,
  hash: Schema.String,
  pages: Schema.Array(PageSize),
  items: Schema.Array(Item),
  /** Lines with an amount that no rule recognises. They count as "other". */
  unknown: Schema.Array(Schema.String),
  net: Schema.NullOr(Schema.Number),
  computedNet: Schema.Number,
  /** Whether the lines add up to the printed net. */
  reconciles: Schema.Boolean,
  /** Yearly gross salary. */
  ral: Schema.NullOr(Schema.Number),
  /** Holiday hours left. */
  leave: Schema.NullOr(Schema.Number),
  /** The employee's Fon.Te. contribution, in percent. */
  fonteRate: Schema.NullOr(Schema.Number),
  /** Income subject to IRPEF since January. Only Zucchetti's payslips have it. */
  taxable: Schema.NullOr(Schema.Number),
});
export type Payslip = typeof Payslip.Type;

type Kind = Category | "memo";

// First match wins, so the order matters. Codes are not used because payroll
// reuses some of them (Z00010 is both an advance and a contribution).
const RULES: ReadonlyArray<readonly [RegExp, Kind]> = [
  [/T\.F\.R\. trasferito/i, "memoTfr"],
  [/FONTE.*C\/Ditta/i, "memoEmployer"],
  [/C\/AZIE/i, "memo"],
  [/FONTE/i, "fonte"],
  [/\b730\b/, "tax730"],
  [/addizionale|addiz\./i, "local"],
  [/L\.207/i, "bonus"],
  [/IRPEF netta|Imposta sost.*cng/i, "yearEnd"],
  [/Ritenute IRPEF|Imposta sostitutiva/i, "irpef"],
  [/Contributo|CONTRIBUTI INPS|CONTR\. EST|CIGS|\bFIS\b/i, "social"],
  [/Rimborso|off-cycle|EXPENSE/i, "expenses"],
  [/Festivita|Anticipo Fest/i, "holiday"],
  [
    /Retribuzione|Recupero Anticipo|Ferie|Mensilita|LAVORO ORDINARIO|FEST\. GOD|ASSENZE|QUATTORDICESIMA/i,
    "pay",
  ],
];

/** What differs between the two payroll providers' payslips. */
interface Layout {
  /** A line item: its code, then the rest. */
  readonly line: RegExp;
  /** Amounts ending left of this are information only, not money. */
  readonly infoEdge: number;
  /** Whether an amount ending at `x` is in the pay column. */
  readonly isPay: (x: number) => boolean;
  readonly net: (document: Document) => number | null;
  readonly monthly: (document: Document) => number | null;
  readonly leave: (row: Row, line: string) => number | undefined;
}

export const round = (n: number) => Math.round(n * 100) / 100;
export const sum = (values: ReadonlyArray<number>) => round(values.reduce((a, b) => a + b, 0));

const isAmount = (text: string) => /^-?\d[\d.,\s]*$/.test(text);

// Commas are sometimes lost in extraction, so rely on the fixed number of decimals.
const toNumber = (text: string, decimals = 2) =>
  ((text.startsWith("-") ? -1 : 1) * Number(text.replace(/\D/g, ""))) / 10 ** decimals;

const lineOf = (row: Row) => row.tokens.map((token) => token.text).join(" ");

const find = (document: Document, pattern: RegExp, decimals = 2) => {
  const found = document.text.match(pattern)?.[1];
  return found === undefined ? null : toNumber(found, decimals);
};

const teamsystem: Layout = {
  line: /^(\d{4,5})\s+(\D.*)$/,
  infoEdge: 340,
  isPay: (x) => x < 410,
  net: (document) => find(document, /NETTO BUSTA\s+([\d.]+,\d\d)/),
  monthly: (document) => find(document, /RETR\. DI FATTO\s+([\d.]+,\d\d)/),
  leave: (row, line) => {
    if (!line.startsWith("FERIE")) return undefined;
    const amounts = row.tokens.filter((token) => isAmount(token.text) && token.x1 < 262);
    return toNumber(amounts.at(-2)?.text ?? "0");
  },
};

const HOURS = /^\d+[ ,]\d{5}$/;

const zucchetti: Layout = {
  line: /^(?:\*\s*)*([ZF]\d{5}|0\d{5})\s+(.*)$/,
  infoEdge: 330,
  isPay: (x) => x > 530,
  net: (document) => {
    const printed = document.rows.findLast((row) => lineOf(row).endsWith("€"))?.tokens.at(-1);
    return printed === undefined ? null : toNumber(printed.text.replace("€", "").trim());
  },
  monthly: (document) => find(document, /TOTALE\s+([\d.]+,\d{5})/, 5),
  leave: (row, line) => {
    const unit = row.tokens.findIndex((token) => token.text.endsWith("ORE"));
    if (unit <= 0 || /Perm|[ZF]\d{5}/.test(line)) return undefined;
    const hours = row.tokens.slice(0, unit).filter((token) => HOURS.test(token.text));
    return hours.length < 3 ? undefined : round(toNumber(hours.at(-1)?.text ?? "0", 5));
  },
};

const labelOf = (tokens: ReadonlyArray<Token>) =>
  tokens
    .map((token) => token.text)
    .filter((text, i) => i === 0 || !(isAmount(text) || /%|ORE$|GG$|^\($|^\d\d\/\d\d$/.test(text)))
    .join(" ")
    .replace(/^[*\s]*([ZF]?\d{4,6})\s*/, "")
    .replace(/\s+Residuo$/, "")
    .replace(/\s+[\d.,]+\s*\)$/, "")
    .trim();

/** The year's running totals are either four names then four amounts, or in pairs. */
const TAXABLE = /Imp\. IRPEF\s+(?:IRPEF pagata\s+[\d.]+,\d\d\s+[\d.]+,\d\d\s+)?([\d.]+,\d\d)/;

const PERIOD = new RegExp(`(${MONTHS.join("|")})\\s+(20\\d\\d)`, "i");

/** Reads a payslip, or returns `undefined` when the PDF isn't one. */
export const parse = (document: Document): Payslip | undefined => {
  const period = document.text.match(PERIOD);
  if (period?.[1] === undefined) return undefined;
  const year = Number(period[2]);
  const month = MONTHS.indexOf(period[1].toLowerCase()) + 1;
  const layout = /Teamsystem/i.test(document.text) ? teamsystem : zucchetti;

  const items: Array<Item> = [];
  const unknown: Array<string> = [];
  const rates = new Map<string, number>();
  let leave: number | null = null;

  for (const row of document.rows) {
    const line = lineOf(row);
    leave ??= layout.leave(row, line) ?? null;

    const code = line.match(layout.line)?.[1];
    const last = row.tokens.at(-1);
    if (code === undefined || last === undefined) continue;

    // Figures in brackets are for information, such as the employer's share.
    const memo = line.endsWith(")");
    const printed = memo
      ? last.text.replace(/[()]/g, "").trim() || (row.tokens.at(-2)?.text ?? "")
      : last.text;
    if (!isAmount(printed)) continue;
    if (!memo && last.x1 < layout.infoEdge) continue;

    const matched = RULES.find(([pattern]) => pattern.test(line))?.[1];
    const isMemo = matched === "memoTfr" || matched === "memoEmployer";
    if (matched === "memo" || (memo && !isMemo)) continue;

    if (matched === "fonte") {
      const rate = row.tokens.map((token) => token.text.match(/([\d.,]+)\s*%$/)?.[1]).find(Boolean);
      if (rate !== undefined) rates.set(code, toNumber(rate, 5));
    }
    const label = labelOf(row.tokens);
    if (matched === undefined) unknown.push(`${code} ${label}`);

    const sign = isMemo || layout.isPay(last.x1) ? 1 : -1;
    items.push({
      code,
      label,
      category: matched ?? "other",
      amount: round(sign * toNumber(printed)),
      page: row.page,
      y: row.y,
    });
  }

  const net = layout.net(document);
  const monthly = layout.monthly(document);
  const computedNet = sum(
    items.filter((item) => !item.category.startsWith("memo")).map((item) => item.amount),
  );
  return {
    key: `${year}-${String(month).padStart(2, "0")}`,
    year,
    month,
    file: document.file,
    path: document.path,
    hash: document.hash,
    pages: document.pages,
    items,
    unknown,
    net,
    computedNet,
    reconciles: net !== null && Math.abs(computedNet - net) < 0.02,
    ral: monthly === null ? null : round(monthly * SALARIES_PER_YEAR),
    leave,
    fonteRate: rates.size === 0 ? null : sum([...rates.values()]),
    taxable: find(document, TAXABLE),
  };
};
