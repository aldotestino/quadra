import { Schema } from "effect";
import { PageSize } from "./Pdf.ts";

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

/** Whose rules a payslip follows. */
export const Country = Schema.Literals(["it", "es"]);
export type Country = typeof Country.Type;

export const Payslip = Schema.Struct({
  country: Country,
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

export const round = (n: number) => Math.round(n * 100) / 100;
export const sum = (values: ReadonlyArray<number>) => round(values.reduce((a, b) => a + b, 0));
