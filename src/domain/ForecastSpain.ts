import { Schema } from "effect";
import { total } from "./Analysis.ts";
import { TELEWORK } from "./Countries.ts";
import { type After, expected, monthAfter } from "./Expected.ts";
import { type Payslip, round, sum } from "./Payslip.ts";
import { progressive } from "./Places.ts";

// The rules are for an employee with a permanent contract, anywhere but in the Basque
// Country and Navarra, which have their own taxes. Every year they come from:
// - the "Orden de cotización" for contributions: PJC/297/2026 for 2026, and for 2027
//   the ministry's draft, which follows Real Decreto-ley 46/2026
// - the Agencia Tributaria's "Algoritmo de cálculo del tipo de retención"

/** How the income is taxed. The special one is for who moves to Spain to work: the
 * "régimen de impatriados", or Beckham law (article 93 of the income tax law). */
export const Regime = Schema.Literals(["ordinary", "special"]);
export type Regime = typeof Regime.Type;

export interface SpanishProfile {
  readonly country: "es";
  /** Yearly gross salary. */
  readonly ral: number;
  readonly regime: Regime;
  /** Monthly allowance for working from home, taxed but not part of the salary. */
  readonly telework: number;
}

/** What one side pays, in percent. */
interface Share {
  /** Contingencias comunes, equidad intergeneracional, formación and desempleo. The
   * employer also pays FOGASA, and accidentes de trabajo at the rate for office work. */
  readonly rates: ReadonlyArray<number>;
  /** Solidaridad: on what goes over the cap by up to 10%, by up to 50%, and by more. */
  readonly solidarity: readonly [number, number, number];
}

interface Contributions {
  /** The highest monthly pay they are due on. */
  readonly cap: number;
  readonly employee: Share;
  readonly employer: Share;
}

const CONTRIBUTIONS_2026: Contributions = {
  cap: 5101.2,
  employee: { rates: [4.7, 0.15, 0.1, 1.55], solidarity: [0.19, 0.21, 0.24] },
  employer: { rates: [23.6, 0.75, 0.6, 5.5, 0.2, 1.5], solidarity: [0.96, 1.04, 1.22] },
};
const CONTRIBUTIONS_2027: Contributions = {
  cap: 5341.2,
  employee: { rates: [4.7, 0.17, 0.1, 1.55], solidarity: [0.23, 0.25, 0.29] },
  employer: { rates: [23.6, 0.83, 0.6, 5.5, 0.2, 1.5], solidarity: [1.15, 1.25, 1.46] },
};

/** A month's contributions. */
export const contributions = (
  pay: number,
  year: number,
  side: "employee" | "employer" = "employee",
) => {
  const { cap, [side]: share } = year <= 2026 ? CONTRIBUTIONS_2026 : CONTRIBUTIONS_2027;
  const { rates, solidarity } = share;
  const [low, middle, high] = solidarity;
  const over = progressive(Math.max(0, pay - cap), [
    [cap * 0.1, low],
    [cap * 0.5, middle],
    [Infinity, high],
  ]);
  const base = Math.min(pay, cap);
  // Payroll rounds each one.
  return sum([...rates.map((rate) => round((base * rate) / 100)), round(over)]);
};

const SPECIAL_RATE = 24;
const HIGHEST_RATE = 47;
/** Over 600,000 a year from one employer, the special regime takes the highest rate. */
const SPECIAL_RATES = [SPECIAL_RATE, HIGHEST_RATE];

/** The special regime's tax on what one employer pays in a year. */
const specialTax = (paid: number) =>
  progressive(paid, [
    [600_000, SPECIAL_RATE],
    [Infinity, HIGHEST_RATE],
  ]);

const BRACKETS = [
  [12_450, 19],
  [20_200, 24],
  [35_200, 30],
  [60_000, 37],
  [300_000, 45],
  [Infinity, HIGHEST_RATE],
] as const;
/** Mínimo personal, under 65 and without children. */
const PERSONAL = 5550;
/** Every employee's "otros gastos". */
const EXPENSES = 2000;
/** Below this, who has no children pays nothing. */
const EXEMPT = 15_876;

/** Reducción por obtención de rendimientos del trabajo. */
const reduction = (income: number) =>
  income <= 14_852
    ? 7302
    : income <= 17_673.52
      ? 7302 - 1.75 * (income - 14_852)
      : income < 19_747.5
        ? 2364.34 - 1.14 * (income - 17_673.52)
        : 0;

/** What keeps the minimum wage untaxed, from 2027. */
const minimumWage = (gross: number, year: number) =>
  year < 2027 ? 0 : Math.max(0, 1033.58 - 0.2 * Math.max(0, gross - 18_004));

/** The ordinary tax withheld from a whole year's gross. */
const ordinaryTax = (gross: number, social: number, year: number) => {
  if (gross <= EXEMPT) return 0;
  const income = Math.max(0, gross - social);
  const base = Math.max(0, income - EXPENSES - round(reduction(income)));
  const tax =
    progressive(base, BRACKETS) - progressive(PERSONAL, BRACKETS) - minimumWage(gross, year);
  const most = gross <= 35_200 ? (gross - EXEMPT) * 0.43 : Infinity;
  return Math.max(0, Math.min(tax, most));
};

/** What the last Spanish payslips say, if any. */
export const spanishProfile = (ral: number, payslips: ReadonlyArray<Payslip>): SpanishProfile => ({
  country: "es",
  ral,
  // The ordinary rate depends on the income. It's hardly ever 24%, and then both come to
  // the same, and it's always under the highest one.
  regime: SPECIAL_RATES.includes(payslips.findLast((slip) => slip.taxRate !== null)?.taxRate ?? 0)
    ? "special"
    : "ordinary",
  telework: sum(
    (payslips.at(-1)?.items ?? [])
      .filter((item) => item.category === "pay" && TELEWORK.test(item.label))
      .map((item) => item.amount),
  ),
});

const monthlyPay = ({ ral, telework }: SpanishProfile) => round(ral / 12 + telework);

/** What the company spends in a month, the "coste empresa". */
export const spanishCost = (profile: SpanishProfile, year: number) => {
  const pay = monthlyPay(profile);
  return pay + contributions(pay, year, "employer");
};

/** Overtime, bonuses and refunds of expenses aren't known in advance, so they're not
 * there. Neither is the yearly tax return, which isn't in Spanish payslips. */
export const forecastSpain = (
  payslips: ReadonlyArray<Payslip>,
  after: After,
  profile: SpanishProfile,
  months: number,
): ReadonlyArray<Payslip> => {
  const { ral, regime, telework } = profile;
  const pay = monthlyPay(profile);
  const thisYear = payslips.filter((slip) => slip.year === after.year);
  let year = {
    paid: sum(thisYear.map((slip) => total(slip, "pay"))),
    social: -sum(thisYear.map((slip) => total(slip, "social"))),
    tax: -sum(thisYear.map((slip) => total(slip, "irpef"))),
  };
  const last = payslips.at(-1);
  // Payroll knows more than this forecast, such as the children, so its rate stays
  // until the end of the year if nothing changes.
  let rate =
    last !== undefined &&
    last.taxRate !== null &&
    spanishProfile(ral, payslips).regime === regime &&
    Math.abs(total(last, "pay") - pay) < 1
      ? last.taxRate
      : undefined;

  return Array.from({ length: months }, (_, i): Payslip => {
    const { month, year: calendar } = monthAfter(after, i + 1);
    if (month === 1) {
      year = { paid: 0, social: 0, tax: 0 };
      rate = undefined;
    }
    const social = contributions(pay, calendar);
    const left = 13 - month;
    if (rate === undefined) {
      const due =
        ordinaryTax(year.paid + pay * left, year.social + social * left, calendar) - year.tax;
      // The rate loses its other decimals, it isn't rounded.
      const exact = pay === 0 ? 0 : (due / (pay * left)) * 100;
      rate = Math.floor(Math.min(HIGHEST_RATE, Math.max(0, exact)) * 100 + 1e-6) / 100;
    }
    const special = regime === "special";
    const tax = round(
      special ? specialTax(year.paid + pay) - specialTax(year.paid) : (pay * rate) / 100,
    );
    year = { paid: year.paid + pay, social: year.social + social, tax: year.tax + tax };
    return expected(
      {
        country: "es",
        year: calendar,
        month,
        ral,
        taxRate: special ? (pay === 0 ? null : round((tax / pay) * 100)) : rate,
      },
      [
        ["pay", "Salario", ral / 12],
        ["pay", "Gastos teletrabajo", telework],
        ["social", "Cotizaciones", -social],
        ["irpef", "Tributación IRPF", -tax],
      ],
    );
  });
};
