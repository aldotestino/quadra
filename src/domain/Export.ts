import { categoriesOf, netOf, total } from "./Analysis.ts";
import { COUNTRIES } from "./Countries.ts";
import { fundOf, fundTitle, toFund } from "./Funds.ts";
import type { Category, Payslip } from "./Payslip.ts";

// Payslips as tables, for a spreadsheet.

/** Text, an amount, or nothing. */
export type Cell = string | number | null;
export type Table = ReadonlyArray<ReadonlyArray<Cell>>;

const yes = (so: boolean) => (so ? "sì" : "no");

/** What tells a payslip from the others, at the start of its rows. Two of a month can have
 * the same employer's name, or none, so the PDF's name is there too: a spreadsheet would
 * take a key such as `2026-11-2` for a date. */
const PERIOD = ["Anno", "Mese", "Paese", "Datore di lavoro", "File"];
const periodOf = (slip: Payslip): ReadonlyArray<Cell> => [
  String(slip.year),
  String(slip.month),
  COUNTRIES[slip.country].name,
  slip.employer?.name ?? "",
  slip.file,
];

/** What the employer gives to a pension fund. It isn't part of the net. */
const memos = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<readonly [Category, string]> => {
  const fund = fundOf(payslips);
  return [
    ["memoEmployer", `${fundTitle(fund)} dall'azienda`],
    ["memoTfr", `TFR ${toFund(fund)}`],
  ];
};

/** One row for each line of each payslip. The groups have the same names in all of them,
 * so that they add up together. */
export const lineRows = (payslips: ReadonlyArray<Payslip>): Table => {
  const groups = new Map([...categoriesOf(payslips), ...memos(payslips)]);
  return [
    [...PERIOD, "Gruppo", "Codice", "Voce", "Importo", "Nel netto"],
    ...payslips.flatMap((slip) =>
      slip.items.map((item) => [
        ...periodOf(slip),
        groups.get(item.category) ?? "",
        item.code,
        item.label,
        item.amount,
        yes(!item.category.startsWith("memo")),
      ]),
    ),
  ];
};

/** One row for each payslip, with what its lines add up to in each group. Only the groups
 * that some payslip has. */
export const payslipRows = (payslips: ReadonlyArray<Payslip>): Table => {
  const used = [...categoriesOf(payslips), ...memos(payslips)].filter(([category]) =>
    payslips.some((slip) => total(slip, category) !== 0),
  );
  const inNet = used.filter(([category]) => !category.startsWith("memo"));
  const outside = used.filter(([category]) => category.startsWith("memo"));
  const names = (groups: typeof used) => groups.map(([, name]) => name);
  const totals = (slip: Payslip, groups: typeof used) =>
    groups.map(([category]) => total(slip, category));
  return [
    [
      ...PERIOD,
      ...names(inNet),
      "Netto",
      ...names(outside),
      "RAL",
      "Ore di ferie residue",
      "Le voci tornano",
    ],
    ...payslips.map((slip) => [
      ...periodOf(slip),
      ...totals(slip, inNet),
      netOf(slip),
      ...totals(slip, outside),
      slip.ral,
      slip.leave,
      yes(slip.reconciles),
    ]),
  ];
};

/** Text that a spreadsheet would take for a formula. It comes from a PDF, so it could be
 * anything. */
const FORMULA = /^[=+\-@\t\r]/;

const written = (cell: Cell, english: boolean) => {
  if (cell === null) return "";
  if (typeof cell === "number") {
    const amount = cell.toFixed(2);
    return english ? amount : amount.replace(".", ",");
  }
  const text = FORMULA.test(cell) ? `'${cell}` : cell;
  return /[";,\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** A table as CSV, the way a spreadsheet set to Italian or Spanish reads it: semicolons
 * between the columns, and commas in the amounts. `english` has commas and points. */
export const csv = (table: Table, english = false) =>
  table
    .map((row) => row.map((cell) => written(cell, english)).join(english ? "," : ";"))
    .join("\n");

/** What a CSV file has inside. Excel only reads accents in one that starts with this mark. */
export const csvFile = (table: Table, english = false) => `\uFEFF${csv(table, english)}\n`;
