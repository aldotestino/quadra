import { grossOf, measure, monthsOf, netOf, total } from "./Analysis.ts";
import { COUNTRIES } from "./Countries.ts";
import { euro, euroRounded, euroSigned, fromTo, MONTHS, months, percent } from "./Format.ts";
import { toFund } from "./Funds.ts";
import { monthsIn, type Payslip, round, sameEmployer, sum } from "./Payslip.ts";

// A year on one page: what came in and where it went, against the year before, and what
// happened along the way.

/** Something that happened, in words, and the payslip that says so. */
export interface Moment {
  readonly slip: Payslip;
  readonly kind: "ended" | "started" | "salary" | "raise" | "fund";
  /** A few words for a chart. Null when the chart wouldn't show a change there. */
  readonly title: string | null;
  readonly text: string;
}
type News = Omit<Moment, "slip">;

export interface Totals {
  readonly net: number;
  readonly gross: number;
  /** Taxes and contributions. What goes to a pension fund isn't one of them. */
  readonly taxes: number;
}

export interface MonthNet {
  readonly year: number;
  readonly month: number;
  /** Of all the month's payslips. */
  readonly net: number;
}

export interface Recap extends Totals {
  readonly year: number;
  readonly payslips: ReadonlyArray<Payslip>;
  /** How many months they are about. */
  readonly months: number;
  /** The same months of the year before, when it has them all. A year that isn't over
   * yet is only like the part of the last one that was. */
  readonly before: Totals | undefined;
  /** The months with the lowest and the highest net, when they differ. */
  readonly range: readonly [lowest: MonthNet, highest: MonthNet] | undefined;
  readonly moments: ReadonlyArray<Moment>;
}

const totalsOf = (payslips: ReadonlyArray<Payslip>): Totals => ({
  net: sum(payslips.map(netOf)),
  gross: sum(payslips.map(grossOf)),
  taxes: sum(payslips.map((slip) => measure(slip, "taxes"))),
});

/** A yearly salary that differs by less is the same one, worked out from other amounts. */
const RAISE = 0.01;

const called = (slip: Payslip) => slip.employer?.name ?? null;

/** Some names end with a full stop of their own, such as Fon.Te. */
const sentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

/** What a payslip says that the ones before it didn't. */
const newsIn = (slip: Payslip, earlier: ReadonlyArray<Payslip>): ReadonlyArray<News> => {
  const own = earlier.filter((other) => sameEmployer(other, slip));
  const previous = earlier.at(-1);
  const name = called(slip);
  const news: Array<News> = [];

  const { fund, ral } = slip;
  const last = own.findLast((other) => other.ral !== null)?.ral ?? null;
  // The salary of a job, the first time a payslip tells it, beside the one of the job before.
  const other = earlier.findLast((one) => !sameEmployer(one, slip) && one.ral !== null);
  const first =
    ral === null || last !== null || other === undefined || other.ral === null
      ? undefined
      : {
          ral: euroRounded(ral),
          was: `${called(other) === null ? "prima" : `con ${called(other)}`} era di ${euroRounded(other.ral)}`,
        };
  // The first payslip of all doesn't say when its job began.
  if (own.length === 0 && previous !== undefined) {
    const there = previous.country === slip.country ? null : COUNTRIES[slip.country].name;
    const abroad = there === null ? "" : `, in ${there}`;
    const job =
      name === null ? "Hai iniziato un nuovo lavoro" : `Hai iniziato a lavorare per ${name}`;
    const salary = first === undefined ? "" : `, con una RAL di ${first.ral}: ${first.was}`;
    news.push({
      kind: "started",
      title: there === null ? "Nuovo lavoro" : `Nuovo lavoro in ${there}`,
      text: sentence(`${job}${abroad}${salary}`),
    });
  } else if (first !== undefined) {
    // A month that isn't whole may not tell the salary, so it comes later.
    const here = name === null ? "Nel nuovo lavoro la" : `Con ${name} la`;
    news.push({
      kind: "salary",
      title: null,
      text: `${here} RAL è di ${first.ral}: ${first.was}.`,
    });
  }
  if (ral !== null && last !== null && Math.abs(ral - last) >= last * RAISE) {
    news.push({
      kind: "raise",
      title: ral > last ? "Aumento" : "RAL più bassa",
      text: `La RAL è passata da ${euroRounded(last)} a ${euroRounded(ral)}.`,
    });
  }

  if (fund !== null && previous !== undefined) {
    // A new job is compared with the ones before it, but a share only with its own.
    const funded = (own.length > 0 ? own : earlier).filter((other) => other.fund !== null);
    const rate = own.findLast((other) => other.fund?.rate != null)?.fund?.rate ?? null;
    if (funded.length === 0) {
      news.push({
        kind: "fund",
        title: "Fondo pensione",
        text: sentence(`Sono iniziati i versamenti ${toFund(fund.name)}`),
      });
    } else if (fund.rate !== null && rate !== null && fund.rate !== rate) {
      const shares = fromTo(percent(rate), percent(fund.rate));
      news.push({
        kind: "fund",
        title: "Quota al fondo",
        text: `La tua quota ${toFund(fund.name)} è passata ${shares}.`,
      });
    }
  }
  // After what else its payslip tells: a job of one payslip starts before it ends.
  if (slip.ended) {
    const tfr = total(slip, "tfr");
    const paid = tfr > 0 ? ` L'ultima busta paga ha liquidato ${euro(tfr)} lordi di TFR.` : "";
    const text = `${sentence(`È finito il lavoro${name === null ? "" : ` con ${name}`}`)}${paid}`;
    news.push({ kind: "ended", title: "Fine lavoro", text });
  }
  return news;
};

/** What happened in these payslips, in their order. */
export const moments = (all: ReadonlyArray<Payslip>): ReadonlyArray<Moment> =>
  all.flatMap((slip, i) => newsIn(slip, all.slice(0, i)).map((news) => ({ slip, ...news })));

const rangeOf = (payslips: ReadonlyArray<Payslip>): Recap["range"] => {
  const months = monthsOf(payslips).map(({ month, payslips: own, year }): MonthNet => ({
    year,
    month,
    net: sum(own.map(netOf)),
  }));
  const [first, ...others] = months;
  if (first === undefined) return undefined;
  let [lowest, highest] = [first, first];
  for (const month of others) {
    if (month.net < lowest.net) lowest = month;
    if (month.net > highest.net) highest = month;
  }
  return lowest.net < highest.net ? [lowest, highest] : undefined;
};

/** A year of these payslips. Undefined when it has none. */
export const recap = (all: ReadonlyArray<Payslip>, year: number): Recap | undefined => {
  const payslips = all.filter((slip) => slip.year === year);
  if (payslips.length === 0) return undefined;
  const months = new Set(payslips.map((slip) => slip.month));
  const same = all.filter((slip) => slip.year === year - 1 && months.has(slip.month));
  return {
    year,
    payslips,
    months: months.size,
    ...totalsOf(payslips),
    before: monthsIn(same) === months.size ? totalsOf(same) : undefined,
    range: rangeOf(payslips),
    moments: moments(all).filter(({ slip }) => slip.year === year),
  };
};

/** How a year so far compares with the one before, or with the same months of it while
 * the year isn't over: `+1.200,00 € su gen–nov 2025`. Without them, how long the year has
 * been. It has to fit under a figure, so it's short. */
export const yearSoFar = ({ before: last, months: count, net, payslips, year }: Recap) => {
  if (last === undefined) return { note: `in ${months(count)}`, effect: 0 };
  const effect = round(net - last.net);
  const latest = Math.max(...payslips.map((slip) => slip.month));
  const short = (month: number) => (MONTHS[month - 1] ?? "").slice(0, 3);
  const than =
    count === 12
      ? `sul ${year - 1}`
      : count === 1
        ? `su ${MONTHS[latest - 1]} ${year - 1}`
        : // Every month from January, as in a year that is going on.
          latest === count
          ? `su ${short(1)}–${short(latest)} ${year - 1}`
          : `su ${count} mesi del ${year - 1}`;
  return { note: `${euroSigned(effect)} ${than}`, effect };
};
