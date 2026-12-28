import { netOf } from "./Analysis.ts";
import {
  forecastItaly,
  italianCost,
  type ItalianProfile,
  italianProfile,
} from "./ForecastItaly.ts";
import {
  forecastSpain,
  spanishCost,
  type SpanishProfile,
  spanishProfile,
} from "./ForecastSpain.ts";
import type { After } from "./Expected.ts";
import { type Country, type Payslip, salaried, sum } from "./Payslip.ts";

// What the next payslips should say, worked out the way each country's payroll does it.

export type Profile = ItalianProfile | SpanishProfile;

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
    ? b.country === "it" && a.fonteRate === b.fonteRate && a.place?.id === b.place?.id
    : b.country === "es" && a.regime === b.regime;
};

const run = (
  payslips: ReadonlyArray<Payslip>,
  after: After,
  profile: Profile,
  months: number,
): ReadonlyArray<Payslip> => {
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
): ReadonlyArray<Payslip> => {
  const last = payslips.at(-1);
  if (last === undefined) return [];
  if (last.country === profile.country) {
    return run(from(payslips, profile.country), last, profile, months);
  }
  const settling = SETTLING_YEARS * 12 + last.month;
  const start = { year: last.year - SETTLING_YEARS - 1, month: 12 };
  return run([], start, profile, settling + months).slice(settling);
};

/** What the company spends in the months of a forecast: the pay, its own contributions and,
 * in Italy, the TFR and its share of Fon.Te. */
export const companyCost = (profile: Profile, months: ReadonlyArray<Payslip>) =>
  sum(
    months.map(({ year }) =>
      profile.country === "it" ? italianCost(profile) / 12 : spanishCost(profile, year),
    ),
  );

/** The yearly salary, to the euro, that costs the company as much in the same months. */
export const salaryCosting = (cost: number, profile: Profile, months: ReadonlyArray<Payslip>) => {
  // The cost always grows with the salary, and is always higher.
  let [low, high] = [0, Math.ceil(cost)];
  while (high - low > 0.01) {
    const ral = (low + high) / 2;
    if (companyCost({ ...profile, ral }, months) < cost) low = ral;
    else high = ral;
  }
  return Math.round(high);
};

export const netTotal = (payslips: ReadonlyArray<Payslip>) => sum(payslips.map(netOf));
