import { type After, monthAfter } from "./Expected.ts";
import { monthsIn, type Payslip, sameEmployer, sum } from "./Payslip.ts";

// Fiscal bonuses are paid during the year, and checked when it's settled. What wasn't due is
// taken back in equal installments, "a partire dalla retribuzione che sconta gli effetti del
// conguaglio", and all at once up to 60 €. Payslips don't say how many are left.

const KINDS = [
  // The "trattamento integrativo": article 1, comma 3, of DL 3/2020, which became L.21/2020.
  { old: true, installments: 8 },
  // The sum and the deduction of article 1, commi 4 and 6, of L.207/2024: its comma 7.
  { old: false, installments: 10 },
] as const;
const OLD = /L\.21\/2020|DL 3\/20|Bonus 100/i;
const AT_ONCE = 60;

/** A year is settled in December, or by the end of February. */
const SETTLED = [12, 1, 2];

/** Installments that go on after the last payslip. */
export interface BonusBack {
  readonly amount: number;
  /** How many are left. */
  readonly left: number;
}

const monthsBetween = (a: After, b: After) => (b.year - a.year) * 12 + b.month - a.month;

/** What the last payslip's employer is still taking back. */
export const bonusBack = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<BonusBack> => {
  const last = payslips.at(-1);
  // When a job ends, its last payslip takes all that is left.
  if (last === undefined || last.ended) return [];
  const december: After = { year: last.month === 12 ? last.year : last.year - 1, month: 12 };
  /** The employer's payslips since the year was settled. */
  const since = payslips.filter(
    (slip) => sameEmployer(slip, last) && monthsBetween(december, slip) >= 0,
  );

  return KINDS.flatMap(({ installments, old }): ReadonlyArray<BonusBack> => {
    const amounts = (slip: Payslip) =>
      slip.items
        .filter((item) => item.category === "bonus" && OLD.test(item.label) === old)
        .map(({ amount }) => amount);
    const taken = (slip: Payslip) => -sum(amounts(slip).filter((amount) => amount < 0));

    const amount = taken(last);
    // Months without a payslip count as paid, and so does December if it isn't there.
    const clear = since.findLast((slip) => taken(slip) === 0);
    const start = clear === undefined ? december : monthAfter(clear, 1);
    const paid = monthsBetween(start, last) + 1;
    const left = installments - paid;
    if (amount * installments <= AT_ONCE || left <= 0 || !SETTLED.includes(start.month)) return [];

    if (paid === 1) {
      const whole = amount * installments;
      const settled = payslips.filter((slip) => slip.year === december.year);
      const paidBy = (slips: ReadonlyArray<Payslip>) =>
        sum(slips.flatMap(amounts).filter((value) => value > 0));
      const received = paidBy(settled);
      const own = paidBy(settled.filter((slip) => sameEmployer(slip, last)));
      // A small amount can also be all there is to take back. The next payslip will tell, but
      // it's an installment already if they add up to the bonus.
      const exact = [received, own].some((bonus) => Math.abs(whole - bonus) < 1);
      // They can't be more than the bonus, when the whole year is there to say how much it was.
      const tooMuch = monthsIn(settled) === 12 && received > 0 && whole > received;
      if (!exact && (amount <= AT_ONCE || tooMuch)) return [];
    }
    // Not every last payslip says that it is, but it can take all that is left.
    const previous = since.at(-2);
    if (previous && taken(previous) > 0 && amount >= taken(previous) * (left + 1) - 1) return [];
    return [{ amount, left }];
  });
};

/** The month of the last installment, when there are any left. */
export const bonusBackEnds = (payslips: ReadonlyArray<Payslip>): After | undefined => {
  const last = payslips.at(-1);
  const left = Math.max(0, ...bonusBack(payslips).map((back) => back.left));
  return last && left > 0 ? monthAfter(last, left) : undefined;
};
