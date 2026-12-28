import type { Layout, Part } from "./Italy.ts";
import type { Category } from "./Payslip.ts";
import { round, sum } from "./Payslip.ts";
import type { Document, Row } from "./Pdf.ts";
import { find, isAmount, lineOf, toNumber } from "./Reading.ts";

// SAP's "Libro unico del lavoro". Its lines leave out contributions and taxes: they are
// in boxes below, with a row for the month, one for the year and one for the settlement.

export const isSap = (document: Document) => /ARR\.MESE PREC/.test(document.text);

/** How many salaries a year has. Other contracts have 12 or 14, and aren't known here. */
const SALARIES: ReadonlyArray<readonly [RegExp, number]> = [[/C\.C\.N\.L\.\s+Metalmeccanico/i, 13]];

/** The rows between the one with a box's name and the next box. */
const box = ({ rows }: Document, name: RegExp, next: RegExp) => {
  const start = rows.findIndex((row) => name.test(lineOf(row)));
  if (start < 0) return [];
  const below = rows.slice(start + 1);
  const end = below.findIndex((row) => next.test(lineOf(row)));
  return end < 0 ? below : below.slice(0, end);
};

const contributions = (document: Document) => box(document, /Ctr IVS 1%/, /Prev\.Comp\.C\/Dip/);
const funds = (document: Document) => box(document, /Prev\.Comp\.C\/Dip/, /Imp\. IRPEF/);
const incomeTax = (document: Document) => box(document, /Imp\. IRPEF/, /Add\.Reg\.AP/);
const surtaxes = (document: Document) => box(document, /Add\.Reg\.AP/, /^IBAN|ARR\.MESE PREC/);

/** The month's row, the year's or the settlement's. The box's name runs down beside them. */
const only = (rows: ReadonlyArray<Row>, kind: "M" | "A" | "C") =>
  rows.filter((row) => row.tokens[0]?.text.match(/^(?:[A-Z] )?([MAC])(?=\s|$)/)?.[1] === kind);

/** The first amount that ends between two edges. */
const cell = (rows: ReadonlyArray<Row>, from: number, to: number) => {
  for (const { page, tokens, y } of rows) {
    for (const { text, x1 } of tokens) {
      // A long amount touches the name of its row.
      const printed = text.replace(/^[A-Z ]+(?=\d)/, "");
      if (x1 > from && x1 <= to && isAmount(printed)) return { page, y, amount: toNumber(printed) };
    }
  }
  return undefined;
};
type Cell = ReturnType<typeof cell>;

const SUBTOTAL = [440, 485] as const;
const NET_TAX = [290, 340] as const;
const TFR_TAX = [380, 425] as const;
/** What goes to a pension fund, which isn't named: no example has any of these yet. The
 * edges are those of the columns' names. */
const FUND = { employee: [30, 100], employer: [100, 172], tfr: [172, 245] } as const;
/** Their group already says that they are surtaxes. */
const SURTAXES = [
  ["Regionale, anno prima", 40, 80],
  ["Regionale, anno in corso", 80, 132],
  ["Comunale, anno prima", 132, 185],
  ["Comunale, anno in corso", 185, 238],
] as const;

/** Contributions, taxes and rounding. */
const boxes = (document: Document): ReadonlyArray<Part> => {
  const taken = (category: Category | undefined, label: string, found: Cell) =>
    found === undefined || found.amount === 0
      ? []
      : [{ category, label, page: found.page, y: found.y, amount: -found.amount }];

  const taxes = [
    ...taken("irpef", "IRPEF netta", cell(only(incomeTax(document), "M"), ...NET_TAX)),
    ...taken("irpef", "IRPEF sul TFR", cell(only(funds(document), "M"), ...TFR_TAX)),
    ...SURTAXES.flatMap(([label, from, to]) =>
      taken("local", label, cell(only(surtaxes(document), "M"), from, to)),
    ),
  ];
  // The settlement's sign isn't clear, so it's what the box's total has on top of the rest.
  const total = cell(incomeTax(document), ...SUBTOTAL);
  const rest = total && {
    ...total,
    amount: round(total.amount + sum(taxes.map((tax) => tax.amount))),
  };
  const settled = cell(only(incomeTax(document), "C"), ...NET_TAX);
  const isSettlement =
    rest !== undefined &&
    settled !== undefined &&
    Math.abs(rest.amount) === Math.abs(settled.amount);

  // The month's share is the whole deduction, or something else is in there too.
  const paid = (edges: readonly [number, number]) => cell(only(funds(document), "M"), ...edges);
  const held = cell(funds(document), ...SUBTOTAL);
  const isFund = held !== undefined && held.amount === paid(FUND.employee)?.amount;

  const rounding = box(document, /ARR\.MESE PREC/, /^SPETT\./);
  const given = (category: Category, label: string, found: Cell) =>
    taken(category, label, found).map((part) => ({ ...part, amount: -part.amount }));
  const rounded = (label: string, from: number, to: number) =>
    given("other", label, cell(rounding, from, to));

  return [
    ...taken("social", "Contributi INPS", cell(contributions(document), ...SUBTOTAL)),
    ...(isFund
      ? taken("fund", "Previdenza complementare", held)
      : taken(undefined, "Trattenute fondi", held)),
    ...taxes,
    ...(isSettlement
      ? taken("yearEnd", "Conguaglio IRPEF", { ...rest, page: settled.page, y: settled.y })
      : taken(undefined, "Altre trattenute fiscali", rest)),
    ...given("memoEmployer", "Previdenza complementare, quota dell'azienda", paid(FUND.employer)),
    ...given("memoTfr", "TFR alla previdenza complementare", paid(FUND.tfr)),
    ...rounded("Arrotondamento del mese prima", 440, 485),
    ...rounded("Arrotondamento del mese", 485, 545),
  ];
};

const salariesOf = (document: Document) =>
  SALARIES.find(([contract]) => contract.test(document.text))?.[1] ?? null;

export const sap: Layout = {
  line: /^(\d[\dA-Z]{3})\s+(.*)$/,
  infoEdge: 425,
  isPay: (x) => x > 490,
  period: (document) => {
    const [, month, year] = document.text.match(/PERIODO\s+(\d\d)\/(20\d\d)\b/) ?? [];
    return month === undefined ? undefined : { year: Number(year), month: Number(month) };
  },
  net: (document) => find(document, /NETTO A PAGARE\s+([\d.]+,\d\d)/),
  ral: (document) => {
    const monthly = find(document, /RETRIBUZIONE MENSILE\s+([\d.]+,\d\d)/);
    const salaries = salariesOf(document);
    return monthly === null || salaries === null ? null : round(monthly * salaries);
  },
  salaries: salariesOf,
  leave: (document) => {
    // Holidays are the first column after the names, in hours.
    const hours = box(document, /^SPETT\./, /^M = Mensile/).flatMap(({ tokens }) => {
      const [name = "", merged] = tokens[0]?.text.split(/\s+(?=-?\d+,\d\d-?$)/) ?? [];
      const text = merged ?? tokens.slice(1).find((token) => token.x1 < 95)?.text;
      return text !== undefined && isAmount(text) ? [{ name, value: toNumber(text) }] : [];
    });
    // An empty balance is zero, once there is something else in the column.
    return hours.length === 0 ? null : (hours.find(({ name }) => name === "Residuo")?.value ?? 0);
  },
  taxable: (document) => cell(only(incomeTax(document), "A"), 0, 80)?.amount ?? null,
  boxes,
};
