import { netOf } from "./Analysis.ts";
import { forecastItaly, type ItalianProfile, italianProfile } from "./ForecastItaly.ts";
import { forecastSpain, type SpanishProfile, spanishProfile } from "./ForecastSpain.ts";
import type { After, Expected } from "./Expected.ts";
import { euroRounded, monthOnly } from "./Format.ts";
import { type Country, type Payslip, round, salaried, sum } from "./Payslip.ts";

// What the next payslips should say, worked out the way each country's payroll does it.

export type Profile = ItalianProfile | SpanishProfile;

/** The years whose rules the forecast has. Later ones go on with the last. */
interface Rules {
  readonly first: number;
  readonly last: number;
  /** The last year whose rules are final. After it they come from a draft. */
  readonly final: number;
}
export const RULES: Readonly<Record<Country, Rules>> = {
  it: { first: 2026, last: 2027, final: 2027 },
  es: { first: 2026, last: 2027, final: 2026 },
};

const from = (payslips: ReadonlyArray<Payslip>, country: Country) =>
  payslips.filter((slip) => slip.country === country);

/** What the payslips say about a job: the latest one, or the same salary in another
 * country. Undefined until the latest employer's payslips tell the salary. */
export const profileOf = (
  payslips: ReadonlyArray<Payslip>,
  country = payslips.at(-1)?.country,
): Profile | undefined => {
  const last = payslips.at(-1);
  if (last === undefined || country === undefined) return undefined;
  const ral = salaried(payslips)?.ral;
  if (ral == null) return undefined;
  const own = from(payslips, country);
  switch (country) {
    case "it":
      return italianProfile(ral, own);
    case "es":
      return spanishProfile(ral, own);
  }
};

/** Whether two profiles come to the same payslips. */
export const sameProfile = (a: Profile, b: Profile): boolean => {
  if (Math.round(a.ral) !== Math.round(b.ral)) return false;
  return a.country === "it"
    ? b.country === "it" && a.fund.rate === b.fund.rate && a.place?.id === b.place?.id
    : b.country === "es" && a.regime === b.regime;
};

const run = (
  payslips: ReadonlyArray<Payslip>,
  after: After,
  profile: Profile,
  months: number,
): ReadonlyArray<Expected> => {
  switch (profile.country) {
    case "it":
      return forecastItaly(payslips, after, profile, months);
    case "es":
      return forecastSpain(payslips, after, profile, months);
  }
};

/** Italian surtaxes and their advance take two years to settle. */
const SETTLING_YEARS = 2;

/** The payslips after the last one, for as many months. In a country that isn't the last
 * payslip's, they are what the same job would give to someone who has long been there. */
export const forecast = (
  payslips: ReadonlyArray<Payslip>,
  profile: Profile,
  months = 12,
): ReadonlyArray<Expected> => {
  const last = payslips.at(-1);
  if (last === undefined) return [];
  if (last.country === profile.country) {
    return run(from(payslips, profile.country), last, profile, months);
  }
  const settling = SETTLING_YEARS * 12 + last.month;
  const start = { year: last.year - SETTLING_YEARS - 1, month: 12 };
  return run([], start, profile, settling + months).slice(settling);
};

/** The payslip that should come next, as the payslips alone tell it. There is none after a
 * job's last payslip, nor until they tell the salary. */
export const upcoming = (payslips: ReadonlyArray<Payslip>): Expected | undefined => {
  const own = profileOf(payslips);
  return own === undefined || payslips.at(-1)?.ended ? undefined : forecast(payslips, own)[0];
};

/** How the payslip that should come next differs from the latest. A forecast is to the
 * euro, so the difference is too, and less than a euro is none. */
export const nextChange = (next: Payslip, latest: Payslip) => {
  // To the cent before it is weighed: 75 cents aren't a euro more, and a euro is one even
  // when the subtraction leaves 0,9999….
  const by = round(netOf(next) - netOf(latest));
  const effect = Math.abs(by) < 1 ? 0 : Math.round(by);
  // Without the employer that tells a month's payslips apart: the latest is beside it.
  const month = monthOnly({ year: latest.year, month: latest.month });
  const note =
    effect === 0
      ? `come ${month.startsWith("a") ? "ad" : "a"} ${month}`
      : `${effect > 0 ? "+" : ""}${euroRounded(effect)} su ${month}`;
  return { note, effect };
};

export const costTotal = (months: ReadonlyArray<Expected>) => sum(months.map(({ cost }) => cost));

/** The yearly salary, to the euro, that costs the company as much in the same months. */
export const salaryCosting = (cost: number, payslips: ReadonlyArray<Payslip>, profile: Profile) => {
  let ral = cost;
  // The cost is almost proportional to the salary, so a few steps come close.
  for (let step = 0; step < 20; step++) {
    const found = costTotal(forecast(payslips, { ...profile, ral }));
    if (found === 0 || Math.abs(found - cost) < 0.1) break;
    ral *= cost / found;
  }
  return Math.round(ral);
};

export const netTotal = (payslips: ReadonlyArray<Payslip>) => sum(payslips.map(netOf));

/** The highest yearly salary that anyone is taken to mean. */
export const MOST_SALARY = 1_000_000;

/** The lowest yearly salary, to the euro, that gives at least this net in the same months.
 * Undefined when not even the highest does. Unlike the cost, the net is far from
 * proportional to the salary, so this halves the range it can be in: it takes a higher
 * salary to give a higher net. */
export const salaryGiving = (net: number, payslips: ReadonlyArray<Payslip>, profile: Profile) => {
  const gives = (ral: number) => netTotal(forecast(payslips, { ...profile, ral })) >= net;
  if (gives(0)) return 0;
  if (!gives(MOST_SALARY)) return undefined;
  let [low, high] = [0, MOST_SALARY];
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (gives(middle)) high = middle;
    else low = middle;
  }
  return high;
};
