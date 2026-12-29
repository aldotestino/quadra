import { before, causeOf, type Change, compare } from "./Analysis.ts";
import { type Expected, monthAfter } from "./Expected.ts";
import { forecast, profileOf, RULES } from "./Forecast.ts";
import { monthKey, type Payslip, sameEmployer, sum } from "./Payslip.ts";

// How a payslip compares with what the ones before it said to expect.

/** What to expect of a payslip, from the ones before it. Undefined when they can't tell: it's
 * older than the rules of the forecast, the first one of a job, or the month before is missing.
 * Neither when the lines don't add up to the net, because then some weren't read. */
export const foreseen = (payslips: ReadonlyArray<Payslip>, slip: Payslip): Expected | undefined => {
  const last = before(payslips, slip);
  if (
    last === undefined ||
    slip.year < RULES[slip.country].first ||
    !slip.reconciles ||
    !last.reconciles ||
    !sameEmployer(last, slip) ||
    monthKey(monthAfter(last, 1)) !== monthKey(slip)
  ) {
    return undefined;
  }
  const known = payslips.slice(0, payslips.indexOf(last) + 1);
  const profile = profileOf(known);
  return profile && forecast(known, profile, 1)[0];
};

/** Below this, in euros, a difference isn't worth a line: the forecast isn't that exact. */
export const SMALL = 5;

/** What the forecast leaves out, because nothing tells it in advance. */
const UNKNOWABLE = ["holiday", "expenses", "tax730"];
const BONUS_BACK = "Ne restituisci una parte, perché non ti spettava.";
const GROSS = ["pay", "holiday"];
/** What depends on the gross pay, and the most of a difference in it that each one takes. */
const ON_GROSS: Readonly<Record<string, number>> = { social: 0.12, irpef: 0.5 };

export interface Surprise {
  readonly netBefore: number;
  readonly netAfter: number;
  readonly effect: number;
  readonly changes: ReadonlyArray<Change>;
  /** What the differences too small for a line add up to. */
  readonly rest: number;
  /** Why it's different, in Italian, when the payslips say it. */
  readonly notes: ReadonlyArray<string>;
}

/** Whether the rules for a year may not be the ones that payroll follows. A year after
 * the last one isn't worked out with that year's rules: what a law gives to one year
 * only, such as Italy's bracket of 2027, is over. */
const doubt = ({ country, year }: Payslip) => {
  const { final, last } = RULES[country];
  if (year > last) {
    return [
      `La previsione conosce le regole fino al ${last}. Quelle del ${year} possono spiegare una parte della differenza.`,
    ];
  }
  return year > final
    ? [
        `Le regole del ${year} vengono da una bozza. Quelle definitive possono spiegare una parte della differenza.`,
      ]
    : [];
};

/** Where a payslip differs from the expected one. `earlier` is how the month before did. */
export const surprise = (
  expected: Expected,
  slip: Payslip,
  earlier: ReadonlyArray<Change> = [],
): Surprise => {
  const { changes: all, effect, netAfter, netBefore } = compare(expected, slip);
  const changes = all.filter((change) => Math.abs(change.effect) >= SMALL);
  const labels = (some: ReadonlyArray<Change>) => some.map(({ label }) => label).join(", ");

  const unknowable = changes.filter(({ category }) => UNKNOWABLE.includes(category));
  const gross = sum(
    all.filter(({ category }) => GROSS.includes(category)).map((change) => change.effect),
  );
  const causes = changes.flatMap((change) => {
    const { after, category } = change;
    const cause =
      category === "bonus" && after < 0 ? BONUS_BACK : causeOf(category, expected, slip);
    return cause === "" ? [] : [{ change, cause }];
  });
  const explained = [...unknowable, ...causes.map(({ change }) => change)];
  // Such as a tax that the forecast doesn't know. It would look new every month.
  const repeated = changes.filter(
    (change) =>
      !explained.includes(change) &&
      earlier.some(
        ({ category, effect }) =>
          category === change.category &&
          Math.abs(effect) >= SMALL &&
          Math.abs(effect - change.effect) < SMALL,
      ),
  );
  const following = changes.filter((change) => {
    const share = ON_GROSS[change.category];
    return (
      share !== undefined &&
      !repeated.includes(change) &&
      change.effect * gross < 0 &&
      Math.abs(change.effect) <= Math.abs(gross) * share
    );
  });
  return {
    netBefore,
    netAfter,
    effect,
    changes,
    rest: sum([effect, ...changes.map((change) => -change.effect)]),
    notes: [
      ...causes.map(({ cause, change }) => `${change.label}. ${cause}`),
      ...(following.length > 0
        ? [`${labels(following)}. Si calcolano sul lordo, quindi cambiano insieme al lordo.`]
        : []),
      ...(unknowable.length > 0
        ? [
            `${labels(unknowable)}. Non si possono sapere prima, quindi nella previsione non ci sono.`,
          ]
        : []),
      ...(repeated.length > 0
        ? [`${labels(repeated)}. Il mese prima la differenza era quasi uguale, quindi non è nuova.`]
        : []),
      ...(changes.length > 0 ? doubt(slip) : []),
    ],
  };
};

/** Where a payslip differs from what the ones before it said to expect, if they can tell. */
export const against = (payslips: ReadonlyArray<Payslip>, slip: Payslip): Surprise | undefined => {
  const expected = foreseen(payslips, slip);
  if (expected === undefined) return undefined;
  const last = before(payslips, slip);
  const then = last && foreseen(payslips, last);
  return surprise(expected, slip, last && then ? compare(then, last).changes : []);
};
