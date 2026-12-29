import { monthAfter } from "../src/domain/Expected.ts";
import { forecastItaly, type ItalianProfile } from "../src/domain/ForecastItaly.ts";
import { number } from "../src/domain/Format.ts";
import { type Category, type Item, type Payslip, round, sum } from "../src/domain/Payslip.ts";
import { placeById } from "../src/domain/Places.ts";

// Two years of made-up payslips, for the site and its pictures of the app. Nobody earns
// these: the amounts come from the app's own forecast, so they add up as real ones do.

/** Surtaxes are about the year before, so the story starts earlier than its payslips, which
 * go from January 2025 to December 2026. */
const START = { year: 2022, month: 12 };
const EARLIER = 24;
const MONTHS = 24;

const OLD = "Esempio S.r.l.";
const NEW = "Fantasia S.p.A.";
export const TAX_NUMBERS = { [OLD]: "01234567890", [NEW]: "09876543210" };

export interface Job {
  readonly employer: typeof OLD | typeof NEW;
  readonly ral: number;
  /** The employee's share of the pension fund, in percent. */
  readonly fund: number;
}
/** From which payslip each one starts. */
const JOBS: ReadonlyArray<readonly [number, Job]> = [
  [-EARLIER, { employer: OLD, ral: 29_400, fund: 0 }],
  [3, { employer: OLD, ral: 29_400, fund: 1 }],
  [8, { employer: OLD, ral: 32_200, fund: 1 }],
  [16, { employer: NEW, ral: 38_500, fund: 3 }],
];

/** What a forecast can't know, by payslip. */
const EXTRAS: Readonly<
  Record<number, readonly [code: string, label: string, amount: number, category: Category]>
> = {
  6: ["F09110", "Credito 730 IRPEF", 286, "tax730"],
  10: ["Z50000", "Rimborso spese trasferta", 94.6, "expenses"],
  18: ["F09110", "Credito 730 IRPEF", 412, "tax730"],
  21: ["Z50000", "Rimborso spese trasferta", 138.2, "expenses"],
};

/** A line as it is printed. */
export interface Printed extends Item {
  /** Printed between the name and the amount. */
  readonly rate?: string;
}

const share = (value: number) => `${number(value, 5, true)} %`;

type Named = Pick<Printed, "code" | "label" | "amount" | "rate">;

/** One line of the forecast as the lines that a payslip has for it. */
const named = (item: Item, slip: Payslip, base: number): ReadonlyArray<Named> => {
  const { amount, category, label } = item;
  switch (category) {
    case "pay": {
      if (!/13ma/.test(label)) return [{ code: "Z00001", label: "Retribuzione Ordinaria", amount }];
      const half = round(amount / 2);
      return [
        { code: "Z50022", label: "Rateo 13ma Mensilita'", amount: half },
        { code: "Z50023", label: "Rateo 14ma Mensilita'", amount: round(amount - half) },
      ];
    }
    case "social": {
      const cigs = -round(base * 0.003);
      const fis = -round(base * 0.0026667);
      return [
        { code: "Z00000", label: "Contributo IVS", amount: round(amount - cigs - fis + 2) },
        { code: "Z00054", label: "Contributo CIGS", amount: cigs },
        { code: "Z00076", label: "Contributo FIS", amount: fis },
        { code: "Z31000", label: "CONTR. EST C/DIP", amount: -2 },
      ];
    }
    case "fund":
      return [
        {
          code: "Z20003",
          label: "Contr. vol. FONTE su retr.TFR",
          amount,
          rate: share(slip.fund?.rate ?? 0),
        },
      ];
    case "memoEmployer":
      return [
        {
          code: "Z20001",
          label: "Contr. FONTE C/Azienda",
          amount,
          rate: share(slip.fund?.employerRate ?? 0),
        },
      ];
    case "memoTfr":
      return [{ code: "Z20010", label: "T.F.R. trasferito FONTE", amount }];
    case "irpef":
      return [{ code: "F03020", label: "Ritenute IRPEF", amount }];
    case "yearEnd":
      return [{ code: "F02500", label: "Conguaglio IRPEF", amount }];
    case "local": {
      const regional = round(amount * 0.62);
      return [
        {
          code: "F09100",
          label: `Addizionale regionale ${slip.year - 1} LOMBARDIA`,
          amount: regional,
        },
        {
          code: "F09130",
          label: `Addizionale comunale ${slip.year - 1} MILANO`,
          amount: round(amount - regional),
        },
      ];
    }
    default:
      return [{ code: "Z99999", label, amount }];
  }
};

const printed = (slip: Payslip, base: number): ReadonlyArray<Printed> =>
  slip.items.flatMap((item) => named(item, slip, base).map((one) => ({ ...item, ...one })));

export interface Demo {
  readonly job: Job;
  readonly slip: Payslip;
  readonly lines: ReadonlyArray<Printed>;
  /** Holiday hours: there, earned, taken and left. */
  readonly hours: readonly [number, number, number, number];
}

const EARNED = 14.66667;
/** Holiday hours taken, by month. */
const TAKEN: Readonly<Record<number, number>> = { 4: 16, 8: 88, 12: 32 };

const all = (): ReadonlyArray<Demo> => {
  const place = placeById("MILANO;MI") ?? null;
  const known: Array<Payslip> = [];
  const found: Array<Demo> = [];
  let left = 60;
  for (let i = -EARLIER; i < MONTHS; i++) {
    const job = JOBS.findLast(([from]) => i >= from)?.[1];
    if (job === undefined) continue;
    const { employer, fund, ral } = job;
    const profile: ItalianProfile = {
      country: "it",
      ral,
      salaries: 14,
      place,
      fund: {
        name: "Fon.Te.",
        rate: fund,
        employerRate: 1.55,
        tfrRate: 100,
        alone: { employerRate: 0, tfrRate: 0 },
      },
    };
    const [next] = forecastItaly(known, monthAfter(START, i + EARLIER), profile, 1);
    if (next === undefined) continue;
    const usual = printed(next, Math.round(ral / 12));
    // What the next month is worked out from: the town is in the surtaxes' names.
    known.push({ ...next, items: usual });
    if (i < 0) continue;

    const extra = EXTRAS[i];
    const lines =
      extra === undefined
        ? usual
        : [
            ...usual,
            {
              code: extra[0],
              label: extra[1],
              amount: extra[2],
              category: extra[3],
              page: 0,
              y: 0,
            },
          ];
    const net = sum(
      lines.filter(({ category }) => !category.startsWith("memo")).map(({ amount }) => amount),
    );
    const taken = TAKEN[next.month] ?? 0;
    const hours = [left, EARNED, taken, left + EARNED - taken] as const;
    left = hours[3];
    const slip: Payslip = {
      ...next,
      items: lines,
      net,
      computedNet: net,
      leave: round(left),
      employer: { id: TAX_NUMBERS[employer], name: employer.replace(/ S\..*/, "") },
    };
    found.push({ job, slip, lines, hours });
  }
  return found;
};

export const DEMO = all();
