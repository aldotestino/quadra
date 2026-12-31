import { deductibleLimit, total } from "./Analysis.ts";
import { bonusBack } from "./BonusBack.ts";
import { type After, type Expected, expected, monthAfter } from "./Expected.ts";
import { fundTitle, hasLimit, toFund } from "./Funds.ts";
import { SALARIES_PER_YEAR } from "./Italy.ts";
import { monthsIn, type Payslip, round, salaried, sameEmployer, sum } from "./Payslip.ts";
import { type Place, placeNamed, progressive } from "./Places.ts";

// The rules are those of 2026 and 2027, for an employee under the Terziario contract in a
// company with more than 200 people. Later years go on with the last ones.

/** A pension fund, with the shares of the gross salary that go to it, in percent. */
export interface PlannedFund {
  /** Null when the payslips don't name one. */
  readonly name: string | null;
  readonly rate: number;
  /** What the employer adds when the employee pays too. */
  readonly employerRate: number;
  /** How much of the TFR goes to the fund, then. */
  readonly tfrRate: number;
  /** The same when the employee pays nothing: some contracts have the employer pay anyway,
   * and the TFR can go to a fund by itself. */
  readonly alone: { readonly employerRate: number; readonly tfrRate: number };
}

export interface ItalianProfile {
  readonly country: "it";
  /** Yearly gross salary. */
  readonly ral: number;
  /** How many salaries it's made of. The two after the 12th are paid a bit every month,
   * and a single one in December. */
  readonly salaries: number;
  /** What December adds on top of them, the same for any salary. */
  readonly yearlyBonus?: number;
  readonly fund: PlannedFund;
  /** Null when no payslip names a town yet: then there are no surtaxes. */
  readonly place: Place | null;
}

const IVS = 0.0919;
/** On what goes over the first threshold. This and the ceiling are 2026's: INPS gives a
 * year's own at its start, so 2027 goes on with them until then. */
const IVS_EXTRA = 0.01;
const THRESHOLD = 56_224;
/** No pension contributions above this, for who started working after 1995. */
const CEILING = 122_295;
/** CIGS and FIS. */
const FUNDS = 0.003 + 0.0026667;
const EST = 2;
/** What the employer gives to Fon.Te., the fund of the "terziario", in percent. It's for
 * payslips that don't tell another fund's share. */
const EMPLOYER_RATE = 1.55;
/** The employer's IVS, up to the ceiling: 33% less the employee's. */
const EMPLOYER_IVS = 0.2381;
/** The employer's other contributions, in the "terziario": NASpI, illness, maternity,
 * CUAF, and two thirds of FIS and CIGS. They come from INPS circulars 50 and 53 of 2024. */
const EMPLOYER_OTHERS = 0.0131 + 0.003 + 0.0244 + 0.0024 + 0.0068 + 0.0053333 + 0.006;
/** What large companies save because the TFR leaves them, for a fund or for INPS. They
 * don't pay the TFR's "fondo di garanzia" either: INPS circular 12 of 2026. */
const TFR_RELIEF = 0.0028;
/** INAIL for office work in the "terziario", from its circular 38 of 2025. */
const INAIL = 0.004;
const EST_EMPLOYER = 13;
/** The "contributo di solidarietà" on what the employer gives to pension and health
 * funds, but not on the TFR: INPS circular 98 of 2007. */
const FUNDS_LEVY = 0.1;
const REGIONAL_RATES = 11;
const ADVANCE_RATES = 9;
const ADVANCE_FROM = 3;
const ADVANCE = 0.3;

/** Where the second bracket ends in 2027 only: article 11, comma 5-bis, of the income tax
 * code (D.Lgs. 117/2026), which article 1, comma 29, of the budget law for 2027 added. */
const SECOND_2027 = 55_000;

/** The income tax's rates for each bracket of a year's income. The second one was 35% until
 * the budget law for 2026. */
export const bracketsOf = (year: number) =>
  [
    [28_000, 23],
    [year === 2027 ? SECOND_2027 : 50_000, year < 2026 ? 35 : 33],
    [Infinity, 43],
  ] as const;

/** What an employee's yearly IRPEF is lowered by: article 13 of the code. Its own 50.000 €
 * stay where they are in 2027 too. */
const credit = (income: number) => {
  const base =
    income <= 15_000
      ? 1955
      : income <= 28_000
        ? 1910 + (1190 * (28_000 - income)) / 13_000
        : income <= 50_000
          ? (1910 * (50_000 - income)) / 22_000
          : 0;
  const middle = income > 25_000 && income <= 35_000 ? 65 : 0;
  const wedge =
    income > 20_000 && income <= 32_000
      ? 1000
      : income > 32_000 && income <= 40_000
        ? (1000 * (40_000 - income)) / 8000
        : 0;
  return base + middle + wedge;
};

/** What a low income gets on top, untaxed, in a year. */
const bonus = (income: number, year: number) => {
  const rate = income <= 8500 ? 0.071 : income <= 15_000 ? 0.053 : income <= 20_000 ? 0.048 : 0;
  const taxed = progressive(income, bracketsOf(year)) > 1955 - 75;
  return income * rate + (income <= 15_000 && taxed ? 1200 : 0);
};

/** IRPEF for a part of a year, when `income` is the whole year's. */
const irpef = (taxable: number, income: number, part: number, year: number) => {
  const brackets = bracketsOf(year).map(([top, rate]) => [top * part, rate] as const);
  return Math.max(0, progressive(taxable, brackets) - credit(income) * part);
};

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const named = (slips: ReadonlyArray<Payslip>, pattern: RegExp) =>
  sum(
    slips
      .flatMap((slip) => slip.items.filter((item) => pattern.test(item.label)))
      .map((item) => item.amount),
  );

export const incomeOf = (slips: ReadonlyArray<Payslip>) =>
  sum(slips.map((slip) => total(slip, "pay", "holiday", "social", "fund")));

/** The year's income subject to IRPEF so far, as printed or nearly so. */
const taxableOf = (slips: ReadonlyArray<Payslip>) => slips.at(-1)?.taxable ?? incomeOf(slips);

/** The year's payslips that the last employer counts: its own, or the earlier job's too
 * when it was given that job's CU. Then the printed income includes both. */
const countedBy = (last: Payslip, payslips: ReadonlyArray<Payslip>, year: number) => {
  const all = payslips.filter((slip) => slip.year === year);
  const own = all.filter((slip) => sameEmployer(slip, last));
  const printed = own.at(-1)?.taxable ?? 0;
  return printed > (incomeOf(own) + incomeOf(all)) / 2 ? all : own;
};

/** Where the payslips say their owner lives, from the surtaxes: the last ones, or the ones on
 * a year's income, with that year's rates. */
export const placeOf = (payslips: ReadonlyArray<Payslip>, year?: number): Place | null => {
  const last = (kind: string) => {
    const pattern = new RegExp(`^Addizionale ${kind}\\s+${year ?? "\\d{4}"}\\s+(.+)$`, "i");
    for (const slip of payslips.toReversed()) {
      const found = slip.items.map((item) => item.label.match(pattern)?.[1]).find(Boolean);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const town = last("comunale");
  return town === undefined ? null : (placeNamed(town, last("regionale") ?? "", year) ?? null);
};

/** What is set aside for the end of the job, on some gross pay. */
export const tfrOn = (gross: number, base = gross) => gross / 13.5 - base * 0.005;

/** What joining a fund costs, to the employee and the employer. It's paid once. */
const JOINING = /\biscriz/i;

/** The fund on the last payslip. Shares that aren't printed come from the amounts. */
const plannedFund = (last: Payslip | undefined): PlannedFund => {
  if (last === undefined || last.fund === null) {
    const alone = { employerRate: 0, tfrRate: 0 };
    return { name: null, rate: 0, employerRate: EMPLOYER_RATE, tfrRate: 100, alone };
  }
  const { fund } = last;
  const pay = total(last, "pay");
  const shareOf = (amount: number, whole = pay) =>
    whole > 0 ? Math.max(0, round((amount / whole) * 100)) : 0;
  const monthly = { ...last, items: last.items.filter(({ label }) => !JOINING.test(label)) };
  const rate = fund.rate ?? shareOf(-total(monthly, "fund"));
  const employerRate = fund.employerRate ?? shareOf(total(monthly, "memoEmployer"));
  // The TFR's base isn't quite the pay.
  const tfrRate = Math.min(
    100,
    fund.tfrRate ?? Math.round(shareOf(total(last, "memoTfr"), tfrOn(pay))),
  );
  return rate > 0
    ? { name: fund.name, rate, employerRate, tfrRate, alone: { employerRate: 0, tfrRate } }
    : {
        name: fund.name,
        rate,
        employerRate: employerRate > 0 ? employerRate : EMPLOYER_RATE,
        tfrRate,
        alone: { employerRate, tfrRate },
      };
};

/** What the last Italian payslips say, if any. */
export const italianProfile = (ral: number, payslips: ReadonlyArray<Payslip>): ItalianProfile => ({
  country: "it",
  ral,
  salaries: salaried(payslips)?.salaries ?? SALARIES_PER_YEAR,
  yearlyBonus: salaried(payslips)?.yearlyBonus ?? 0,
  fund: plannedFund(payslips.at(-1)),
  place: placeOf(payslips),
});

/** What a month pays, and what December adds to it. */
export const paydays = ({
  ral,
  salaries,
  yearlyBonus = 0,
}: Pick<ItalianProfile, "ral" | "salaries" | "yearlyBonus">) => {
  const once = Math.min(yearlyBonus, ral);
  const month = (ral - once) / (salaries === SALARIES_PER_YEAR ? 12 : salaries);
  return { month, december: salaries === SALARIES_PER_YEAR ? once : ral - month * 12 };
};

/** What the year has added up to. */
interface Year {
  readonly months: number;
  readonly gross: number;
  readonly extra: number;
  readonly taxable: number;
  readonly tax: number;
  /** What went to a pension fund and counts towards the deductible limit. */
  readonly fund: number;
  readonly advance: number;
}

const EMPTY: Year = { months: 0, gross: 0, extra: 0, taxable: 0, tax: 0, fund: 0, advance: 0 };

/** Taxes that aren't part of the year's settlement: the TFR's, and the substitute ones. */
const APART = /T\.?F\.?R\b|rivalut|Imposta sost/i;
/** The year's income tax. By category, because each plugin's payslips have their own words. */
export const taxOn = (slips: ReadonlyArray<Payslip>) =>
  sum(
    slips
      .flatMap(({ items }) => items)
      .filter(({ category }) => category === "irpef" || category === "yearEnd")
      .filter(({ label }) => !APART.test(label))
      .map(({ amount }) => amount),
  );

const yearSoFar = (slips: ReadonlyArray<Payslip>): Year => ({
  months: monthsIn(slips),
  gross: sum(slips.map((slip) => total(slip, "pay", "holiday"))),
  extra: -named(slips, /IVS agg/i),
  taxable: taxableOf(slips),
  tax: -taxOn(slips),
  fund: sum(
    slips
      .filter((slip) => hasLimit(slip.fund?.name ?? null))
      .map((slip) => total(slip, "memoEmployer") - total(slip, "fund")),
  ),
  advance: -named(slips, /^Acconto addiz/i),
});

/** Holidays, refunds of expenses and the tax return aren't known in advance, so
 * they're not there. */
export const forecastItaly = (
  payslips: ReadonlyArray<Payslip>,
  after: After,
  profile: ItalianProfile,
  months: number,
): ReadonlyArray<Expected> => {
  const last = payslips.at(-1);
  const { fund, place, ral, salaries, yearlyBonus = 0 } = profile;
  const usual = paydays(profile);
  const spread = salaries === SALARIES_PER_YEAR;
  const salary = (ral - Math.min(yearlyBonus, ral)) / salaries;
  /** What December adds, as a number of months. */
  const added = usual.month > 0 ? usual.december / usual.month : 0;
  const inYear = (year: number) => (last === undefined ? [] : countedBy(last, payslips, year));
  // Without a former employer's payslips: it takes all of its surtaxes, the current
  // year's too, with the last one. The new employer has nothing left to take for them.
  const before = inYear(after.year - 1);
  let past = { taxable: taxableOf(before), advance: yearSoFar(before).advance };
  let year = yearSoFar(inYear(after.year));
  // The surtaxes being paid now go on as they are, until the last rate in November.
  const running =
    last !== undefined &&
    after.month >= ADVANCE_FROM &&
    place !== null &&
    place.id === placeOf(payslips)?.id
      ? -total(last, "local")
      : undefined;
  const back = bonusBack(payslips);

  return Array.from({ length: months }, (_, i): Expected => {
    const { month, year: calendar } = monthAfter(after, i + 1);
    if (month === 1) {
      past = { taxable: year.taxable, advance: year.advance };
      year = EMPTY;
    }

    const gross = usual.month + (month === 12 ? usual.december : 0);
    const once = month === 12 ? Math.min(yearlyBonus, ral) : 0;
    const base = Math.round(gross);
    const pensionable = Math.min(base, Math.max(0, CEILING - year.gross));
    let extra = Math.min(pensionable, Math.max(0, base - Math.floor(THRESHOLD / 12))) * IVS_EXTRA;
    if (month === 12) {
      const whole = Math.min(CEILING, year.gross + base);
      extra = Math.max(0, whole - THRESHOLD) * IVS_EXTRA - year.extra;
    }
    const social = round(pensionable * IVS + extra + base * FUNDS + EST);

    const own = round((gross * fund.rate) / 100);
    const given = fund.rate > 0 ? fund : fund.alone;
    const employer = round((gross * given.employerRate) / 100);
    const tfr = round((tfrOn(gross, base) * given.tfrRate) / 100);
    const cost =
      gross +
      Math.min(gross, Math.max(0, CEILING - year.gross)) * EMPLOYER_IVS +
      gross * (EMPLOYER_OTHERS - TFR_RELIEF + INAIL) +
      (EST_EMPLOYER + employer) * (1 + FUNDS_LEVY) +
      tfrOn(gross);
    const paid = year.fund + (hasLimit(fund.name) ? own + employer : 0);
    const limit = deductibleLimit(calendar);
    // Over the limit both shares are taxed, the employer's too.
    const over = Math.max(0, paid - limit) - Math.max(0, year.fund - limit);

    const taxable = gross - social - own + over;
    const left = 13 - month + (month === 12 ? 0 : added);
    const income = year.taxable + taxable * left;
    const days = (DAYS[month - 1] ?? 30) / 365;
    const worked = year.months + 1;
    // Brackets are split in twelfths, and the credit by days.
    const withheld = irpef(taxable, Infinity, 1 / 12, calendar);
    const tax = round(Math.max(0, withheld - credit(income) * days));
    const settled =
      month === 12
        ? round(
            Math.max(
              0,
              progressive(income, bracketsOf(calendar)) - (credit(income) * worked) / 12,
            ) -
              year.tax -
              tax,
          )
        : 0;

    let local = 0;
    let advance = 0;
    if (month <= REGIONAL_RATES && place !== null) {
      const municipal = place.municipal(past.taxable);
      if (month >= ADVANCE_FROM) advance = (municipal * ADVANCE) / ADVANCE_RATES;
      const due = place.regional(past.taxable) + Math.max(0, municipal - past.advance);
      local =
        running !== undefined && calendar === after.year ? running : due / REGIONAL_RATES + advance;
    }

    year = {
      months: worked,
      gross: year.gross + base,
      extra: year.extra + extra,
      taxable: year.taxable + taxable,
      tax: year.tax + tax,
      fund: paid,
      advance: year.advance + advance,
    };

    return expected(
      {
        country: "it",
        year: calendar,
        month,
        ral,
        salaries,
        yearlyBonus,
        fund:
          own + employer + tfr === 0
            ? null
            : {
                name: fund.name,
                rate: fund.rate,
                employerRate: given.employerRate,
                tfrRate: given.tfrRate,
              },
        taxable: round(year.taxable),
        cost,
      },
      [
        ["pay", "Stipendio", salary],
        ["pay", spread ? "13ma e 14ma Mensilita'" : "13ma Mensilita'", gross - salary - once],
        ["pay", "Premio annuo", once],
        ["bonus", "Bonus fiscali", bonus(income, calendar) * days],
        [
          "bonus",
          "Rata dei bonus da restituire",
          -sum(back.filter(({ left }) => i < left).map(({ amount }) => amount)),
        ],
        ["social", "Contributi INPS e fondo EST", -social],
        ["fund", fundTitle(fund.name), -own],
        ["irpef", "IRPEF", -tax],
        ["yearEnd", "Conguaglio IRPEF", -settled],
        ["local", "Addizionali", -local],
        ["memoEmployer", `${fundTitle(fund.name)}, quota dell'azienda`, employer],
        ["memoTfr", `TFR ${toFund(fund.name)}`, tfr],
      ],
    );
  });
};
