import { MONTHS } from "./Format.ts";
import { type FundLine, fundIn } from "./Funds.ts";
import { type Category, type Employer, type Item, round, sum } from "./Payslip.ts";
import type { Document, Row, Token } from "./Pdf.ts";
import { employerOf, find, isAmount, lineOf, type Reading, toNumber } from "./Reading.ts";
import { isSap, sap } from "./Sap.ts";
import { isTim, tim } from "./Tim.ts";

/** 12 months, 13th and 14th, in the Terziario contract. */
export const SALARIES_PER_YEAR = 14;

type Kind = Category | "memo";
/** A rule without a kind is for lines that someone has to check. */
type Rules = ReadonlyArray<readonly [RegExp, Kind | undefined]>;

// First match wins, so the order matters. Codes are not used because payroll
// reuses some of them (Z00010 is both an advance and a contribution).

/** Before the pension funds: they name a town, and some funds are called like one. */
const LOCAL: Rules = [
  // "Dich." is the tax return, and 730 too, unless it's an amount.
  [/(?<!\d[.,])\b730\b(?![.,]\d)|\bDich\./i, "tax730"],
  [/addizionale|addiz\.|\badd\.\s?(reg|com)\./i, "local"],
];
const RULES: Rules = [
  [/C\/AZIE/i, "memo"],
  // What the company takes back, and a payslip below zero that the next one makes up for.
  [/\bpenale\b|foglio paga neg|Acq\. App\. Tel/i, "recovery"],
  // It could be a pension fund that isn't known, or a public one.
  [/^(?!.*\bINPS\b).*\bprevidenza\b|\bPIP\b/i, undefined],
  // L.207/24 pays a bonus or lowers the tax. L.21/2020 is the older one, of 100 € a month.
  [/L\.207|L\.21\/2020|DL 3\/20|Bonus 100|somma aggiunt|\bUlt\. ?detr/i, "bonus"],
  [/IRPEF (?:netta|su) TFR|Imposta (?:sost.*)?rivalut|Detraz\.\s?Tassazione\s?TFR/i, "irpef"],
  [/IRPEF netta|Imposta sost.*cng/i, "yearEnd"],
  [/Ritenute (?:IRPEF|fiscali)|Imposta sostitutiva/i, "irpef"],
  [
    /Contributo|CONTRIBUTI (?:INPS|previdenziali)|\bContr c\/dip|CONTR\. EST|CIGS|\bE?FIS\b|Eson\.cont/i,
    "social",
  ],
  [/Rimborso|off-cycle|EXPENSE|Ticket/i, "expenses"],
  [/Festivita|Anticipo Fest/i, "holiday"],
  [
    /Retribuzione|Retrib\.|Recupero Anticipo|Ferie|Permessi|\bPAR\b|Mensilita|\b13 ?ma\b|\b(?:Premio |Pr\.)Annuo|Retention|Assunti - Cessati|Pagamento EF\b|LAVORO ORDINARIO|FEST\. GOD|ASSENZ[AE]|Carenza mal|QUATTORDICESIMA/i,
    "pay",
  ],
  // Last, because other lines mention it.
  [/T\.?F\.?R\b/i, "tfr"],
];
/** The TFR is paid when a job ends, but an advance on it can come before. */
const ADVANCE = /\bAntic/i;
/** When a job ends, also what comes off its TFR because the fund already has it. */
const FROM_TFR = /Trattenuta fondo pensione/i;

const matching = (rules: Rules, line: string) => rules.find(([pattern]) => pattern.test(line))?.[1];

/** What a line is about, from its words, and its pension fund. */
const recognise = (line: string) => {
  const local = matching(LOCAL, line);
  const fund = local === undefined ? fundIn(line) : undefined;
  return { fund, kind: local ?? fund?.category ?? matching(RULES, line) };
};
export const kindOf = (line: string) => recognise(line).kind;

/** Whether the lines tell that the job ended. */
export const endedIn = (items: ReadonlyArray<Item>) =>
  items.some((item) => item.category === "tfr" && !ADVANCE.test(item.label));
/** The lines of a job's last payslip, when it's one. */
export const closed = (items: ReadonlyArray<Item>, ended: boolean) =>
  items.map((item): Item =>
    ended && FROM_TFR.test(item.label) ? { ...item, category: "tfr" } : item,
  );

/** An amount found outside the lines. Without a category, it counts as unknown. */
export type Part = Omit<Item, "code" | "category"> & { readonly category: Category | undefined };

/** What differs between the payroll providers' payslips. */
export interface Layout {
  /** Where the line items are, when other rows could be taken for them. */
  readonly rows?: (document: Document) => ReadonlyArray<Row>;
  /** A line item: its code, then the rest. */
  readonly line: RegExp;
  /** Amounts ending left of this are information only, not money. */
  readonly infoEdge: number;
  /** Whether an amount ending at `x` is in the pay column. */
  readonly isPay: (x: number) => boolean;
  readonly period: (document: Document) => Pick<Reading, "year" | "month"> | undefined;
  /** Who pays, when it isn't written with a tax number. */
  readonly employer?: (document: Document) => Employer | null;
  readonly net: (document: Document) => number | null;
  readonly ral: (document: Document) => number | null;
  readonly salaries: (document: Document) => number | null;
  readonly yearlyBonus?: number;
  readonly leave: (document: Document) => number | null;
  /** Whether it says that the job ended, when there may be no TFR to tell it. */
  readonly ended?: (document: Document) => boolean;
  readonly taxable: (document: Document) => number | null;
  readonly boxes?: (document: Document) => ReadonlyArray<Part>;
}

const PERIOD = new RegExp(`(${MONTHS.join("|")})\\s+(20\\d\\d)`, "i");
const period = (document: Document) => {
  const [, month, year] = document.text.match(PERIOD) ?? [];
  return month === undefined
    ? undefined
    : { year: Number(year), month: MONTHS.indexOf(month.toLowerCase()) + 1 };
};

const yearly = (monthly: number | null) =>
  monthly === null ? null : round(monthly * SALARIES_PER_YEAR);

const teamsystem: Layout = {
  line: /^(\d{3,5})\s+(\D.*)$/,
  infoEdge: 340,
  isPay: (x) => x < 410,
  period,
  net: (document) => find(document, /NETTO BUSTA\s+([\d.]+,\d\d)/),
  ral: (document) => yearly(find(document, /RETR\. DI FATTO\s+([\d.]+,\d\d)/)),
  salaries: () => SALARIES_PER_YEAR,
  leave: ({ rows }) => {
    const row = rows.find((row) => lineOf(row).startsWith("FERIE"));
    const amounts = row?.tokens.filter((token) => isAmount(token.text) && token.x1 < 262);
    return amounts === undefined ? null : toNumber(amounts.at(-2)?.text ?? "0");
  },
  taxable: () => null,
};

const HOURS = /^\d+[ ,]\d{5}$/;
/** Where the column of what's left starts, after what was there, earned and taken. */
const BALANCE = 300;

/** The year's running totals are either four names then four amounts, or in pairs. */
const TAXABLE = /Imp\. IRPEF\s+(?:IRPEF pagata\s+[\d.]+,\d\d\s+[\d.]+,\d\d\s+)?([\d.]+,\d\d)/;

const zucchetti: Layout = {
  line: /^(?:\*\s*)*([ZF]\d{5}|ZP\d{4}|0\d{5})\s+(.*)$/,
  infoEdge: 330,
  isPay: (x) => x > 530,
  period,
  net: (document) => {
    const printed = document.rows.findLast((row) => lineOf(row).endsWith("€"))?.tokens.at(-1);
    return printed === undefined ? null : toNumber(printed.text.replace("€", "").trim());
  },
  ral: (document) => yearly(find(document, /TOTALE\s+([\d.]+,\d{5})/, 5)),
  salaries: () => SALARIES_PER_YEAR,
  leave: ({ rows }) => {
    for (const row of rows) {
      const line = lineOf(row);
      const unit = row.tokens.findIndex((token) => token.text.endsWith("ORE"));
      if (unit <= 0 || /Perm/.test(line) || zucchetti.line.test(line)) continue;
      const hours = row.tokens.slice(0, unit).filter((token) => HOURS.test(token.text));
      if (hours.length < 2) continue;
      // It's left empty when nothing is left.
      const balance = hours.find((token) => token.x0 > BALANCE);
      return balance === undefined ? 0 : round(toNumber(balance.text, 5));
    }
    return null;
  },
  taxable: (document) => find(document, TAXABLE),
};

const layoutOf = (document: Document) =>
  isSap(document)
    ? sap
    : isTim(document)
      ? { ...tim, period }
      : /Teamsystem/i.test(document.text)
        ? teamsystem
        : zucchetti;

/** The line's name, without its code and its figures. */
const labelOf = (tokens: ReadonlyArray<Token>, code: string) =>
  tokens
    .map((token) => token.text)
    .filter(
      (text, i) =>
        i === 0 ||
        !(isAmount(text) || /^[\d.,\s]*%$|ORE$|GG$|^\($|^\d\d\/\d\d$|^X( X)?$/.test(text)),
    )
    .join(" ")
    .replace(/^[*\s]+/, "")
    .slice(code.length)
    .replace(/\s+Residuo$/, "")
    .replace(/\s+[\d.,]+\s*\)$/, "")
    .trim();

/** With all of its decimals, as commas can be lost. */
const RATE = /^([\d.,\s]*\d{5})\s*%$/;
/** A fund can have a line for each part of a share, such as the basic one and the rest. */
const added = (rates: ReadonlyMap<string, number>) =>
  rates.size === 0 ? null : sum([...rates.values()]);

/** An Italian company's tax number. A person's has letters. */
const TAX_NUMBER = /\b\d{11}\b/;

/** Reads an Italian payslip, or returns `undefined` when the PDF isn't one. */
export const readItalian = (document: Document): Reading | undefined => {
  const layout = layoutOf(document);
  const period = layout.period(document);
  if (period === undefined) return undefined;

  const items: Array<Item> = [];
  const unknown: Array<string> = [];
  const names: Array<string | null> = [];
  const rates = { fund: new Map(), memoEmployer: new Map(), memoTfr: new Map() } satisfies Record<
    FundLine["category"],
    Map<string, number>
  >;

  for (const row of layout.rows?.(document) ?? document.rows) {
    const line = lineOf(row);
    const code = line.match(layout.line)?.[1];
    const last = row.tokens.at(-1);
    if (code === undefined || last === undefined) continue;

    // Figures in brackets are for information, such as the employer's share.
    const memo = line.endsWith(")");
    const printed = memo
      ? last.text.replace(/[()]/g, "").trim() || (row.tokens.at(-2)?.text ?? "")
      : last.text;
    if (!isAmount(printed)) continue;

    const { fund: paid, kind: matched } = recognise(line);
    const isMemo = matched === "memoTfr" || matched === "memoEmployer";
    if (matched === "memo" || (!isMemo && (memo || last.x1 < layout.infoEdge))) continue;

    if (paid !== undefined) {
      names.push(paid.name);
      const rate = row.tokens.map((token) => token.text.match(RATE)?.[1]).find(Boolean);
      if (rate !== undefined) rates[paid.category].set(code, toNumber(rate, 5));
    }
    const label = labelOf(row.tokens, code);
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
  for (const { category, ...part } of layout.boxes?.(document) ?? []) {
    if (category === undefined) unknown.push(part.label);
    items.push({ ...part, code: "", category: category ?? "other" });
  }

  const ended = layout.ended?.(document) === true || endedIn(items);
  const sorted = closed(items, ended);

  return {
    ...period,
    employer: layout.employer ? layout.employer(document) : employerOf(document, TAX_NUMBER),
    items: sorted,
    unknown,
    net: layout.net(document),
    ral: layout.ral(document),
    salaries: layout.salaries(document),
    yearlyBonus: layout.yearlyBonus ?? null,
    leave: layout.leave(document),
    ended,
    fund: sorted.some((item) => item.category in rates)
      ? {
          name: names.find((name) => name !== null) ?? null,
          rate: added(rates.fund),
          employerRate: added(rates.memoEmployer),
          tfrRate: added(rates.memoTfr),
        }
      : null,
    taxable: layout.taxable(document),
    taxRate: null,
  };
};
