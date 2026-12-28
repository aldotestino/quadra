import { type Category, type Item, monthKey, type Payslip, round, sum } from "./Payslip.ts";

/** A month that a forecast starts after. */
export type After = Pick<Payslip, "year" | "month">;

/** The month that comes `by` months after another. */
export const monthAfter = ({ month, year }: After, by: number): After => ({
  year: year + Math.floor((month - 1 + by) / 12),
  month: ((month - 1 + by) % 12) + 1,
});

/** A payslip that isn't there yet, from what its lines should add up to. */
export const expected = (
  known: Pick<Payslip, "country" | "year" | "month" | "ral"> &
    Partial<Pick<Payslip, "fonteRate" | "salaries" | "taxable" | "taxRate">>,
  lines: ReadonlyArray<readonly [Category, string, number]>,
): Payslip => {
  const items = lines
    .map(([category, label, amount]): Item => ({
      code: "",
      label,
      category,
      amount: round(amount),
      page: 0,
      y: 0,
    }))
    .filter((item) => item.amount !== 0);
  const net = sum(
    items.filter((item) => !item.category.startsWith("memo")).map((item) => item.amount),
  );
  return {
    salaries: null,
    fonteRate: null,
    taxable: null,
    taxRate: null,
    ...known,
    key: monthKey(known),
    file: "",
    path: "",
    hash: "",
    pages: [],
    employer: null,
    tag: null,
    items,
    unknown: [],
    net,
    computedNet: net,
    reconciles: true,
    leave: null,
  };
};
