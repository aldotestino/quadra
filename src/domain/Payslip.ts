import { Schema } from "effect";
import { PageSize } from "./Pdf.ts";

export const Category = Schema.Literals([
  "pay",
  "holiday",
  "expenses",
  "tfr",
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

export const Employer = Schema.Struct({
  /** Its tax number. */
  id: Schema.String,
  name: Schema.NullOr(Schema.String),
});
export type Employer = typeof Employer.Type;

export const Payslip = Schema.Struct({
  country: Country,
  /** `YYYY-MM`. Other payslips of the same month are `YYYY-MM-2` and so on. */
  key: Schema.String,
  year: Schema.Number,
  month: Schema.Number,
  file: Schema.String,
  path: Schema.String,
  hash: Schema.String,
  pages: Schema.Array(PageSize),
  /** Null when the payslip doesn't say it where expected. */
  employer: Schema.NullOr(Employer),
  /** What tells it apart from the others of its month. Null when it's the only one. */
  tag: Schema.NullOr(Schema.String),
  items: Schema.Array(Item),
  /** Lines with an amount that no rule recognises. They count as "other". */
  unknown: Schema.Array(Schema.String),
  net: Schema.NullOr(Schema.Number),
  computedNet: Schema.Number,
  /** Whether the lines add up to the printed net. */
  reconciles: Schema.Boolean,
  /** Yearly gross salary. */
  ral: Schema.NullOr(Schema.Number),
  /** How many salaries it's made of, in Italy: the 12 months and the extra ones. */
  salaries: Schema.NullOr(Schema.Number),
  /** Holiday hours left. */
  leave: Schema.NullOr(Schema.Number),
  /** The employee's Fon.Te. contribution, in percent. */
  fonteRate: Schema.NullOr(Schema.Number),
  /** Income subject to IRPEF since January. Teamsystem's payslips don't have it. */
  taxable: Schema.NullOr(Schema.Number),
  /** The income tax rate, in percent, where a single one covers the whole pay. */
  taxRate: Schema.NullOr(Schema.Number),
});
export type Payslip = typeof Payslip.Type;

/** `YYYY-MM`, the same for every payslip of a month. */
export const monthKey = ({ month, year }: Pick<Payslip, "month" | "year">) =>
  `${year}-${String(month).padStart(2, "0")}`;

/** How many months these payslips are about. */
export const monthsIn = (payslips: ReadonlyArray<Payslip>) => new Set(payslips.map(monthKey)).size;

/** Whether two payslips come from the same employer, as far as they say. */
export const sameEmployer = (a: Payslip, b: Payslip) =>
  a.country === b.country &&
  (a.employer === null || b.employer === null || a.employer.id === b.employer.id);

/** The last payslip that tells the salary of the last job. Undefined when only another
 * employer's does, such as after a first month that isn't whole. */
export const salaried = (payslips: ReadonlyArray<Payslip>) => {
  const last = payslips.at(-1);
  return last && payslips.findLast((slip) => slip.ral !== null && sameEmployer(slip, last));
};

/** Whether two payslips are the same one, such as a copy or a corrected version. */
export const isSame = (a: Payslip, b: Payslip) => monthKey(a) === monthKey(b) && sameEmployer(a, b);

export const round = (n: number) => Math.round(n * 100) / 100;
export const sum = (values: ReadonlyArray<number>) => round(values.reduce((a, b) => a + b, 0));
