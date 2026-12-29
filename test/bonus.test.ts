import { describe, expect, test } from "bun:test";
import { read, total } from "../src/domain/Analysis.ts";
import { bonusBack, bonusBackEnds } from "../src/domain/BonusBack.ts";
import { forecast, profileOf } from "../src/domain/Forecast.ts";
import { against } from "../src/domain/Foreseen.ts";
import { type Employer, type Payslip, sum } from "../src/domain/Payslip.ts";
import { simple } from "./fixtures.ts";

const OLD = "Rata tratt. integ. L.21/2020";
const NEW = "Rata indennità L.207/24";
const FIRST: Employer = { id: "1", name: "Prima" };
const SECOND: Employer = { id: "2", name: "Seconda" };

const [base] = read([simple("Dicembre 2026")], []).payslips as [Payslip];

/** A payslip with these bonuses, such as `slip("2026-12", { [NEW]: -30 })`. */
const slip = (
  key: string,
  bonuses: Readonly<Record<string, number>> = {},
  employer: Employer = FIRST,
): Payslip => {
  const items = [
    ...base.items,
    ...Object.entries(bonuses).map(([label, amount]) => ({
      code: "",
      label,
      category: "bonus" as const,
      amount,
      page: 0,
      y: 0,
    })),
  ];
  const net = sum(items.map(({ amount }) => amount));
  const [year = 0, month = 0] = key.split("-").map(Number);
  return { ...base, key, year, month, employer, items, net, computedNet: net };
};
const left = (...payslips: ReadonlyArray<Payslip>) =>
  bonusBack(payslips).map((back) => [back.amount, back.left]);

describe("bonuses taken back in installments", () => {
  test("go on for as many as the law says", () => {
    const paid = slip("2026-06", { "Bonus 100€ mensile": 800, "SOMMA ART.1 C.4 L.207/24": 300 });
    const settled = slip("2026-12", { "REC. TRATTAMENTO DL 3/20": -100, [NEW]: -30 });
    const payslips = [paid, slip("2026-11"), settled];
    expect(left(...payslips)).toEqual([
      [100, 7],
      [30, 9],
    ]);
    expect(bonusBackEnds(payslips)).toEqual({ year: 2027, month: 9 });

    const profile = profileOf(payslips);
    if (profile === undefined) throw new Error("no profile");
    const without = forecast([paid, slip("2026-11"), slip("2026-12")], profile);
    const months = forecast(payslips, profile);
    const less = months.map((month, i) =>
      sum([total(without[i] as Payslip, "bonus"), -total(month, "bonus")]),
    );
    expect(less).toEqual([130, 130, 130, 130, 130, 130, 130, 30, 30, 0, 0, 0]);
    // Nothing else changes.
    const others = (month: Payslip) => month.items.filter(({ category }) => category !== "bonus");
    expect(months.map(others)).toEqual(without.map(others));
  });

  test("are no news when they arrive", () => {
    const payslips = [slip("2026-11", { [OLD]: 800 }), slip("2026-12", { [OLD]: -100 })];
    const profile = profileOf(payslips);
    const next = profile && forecast(payslips, profile, 1)[0];
    if (next === undefined) throw new Error("no forecast");
    expect(against([...payslips, next], next)?.changes).toEqual([]);
  });

  test("are counted from the payslip that settled the year", () => {
    const take = (key: string) => slip(key, { [NEW]: -30 });
    expect(left(slip("2026-12"), take("2027-01"), take("2027-02"))).toEqual([[30, 8]]);
    expect(left(slip("2026-12"), slip("2027-01"), take("2027-02"))).toEqual([]);
    expect(left(slip("2027-01"), take("2027-02"), take("2027-03"))).toEqual([[30, 8]]);
    // December, when it isn't there. A missing month was paid too.
    expect(left(take("2027-03"))).toEqual([[30, 6]]);
    expect(left(slip("2026-11"), take("2026-12"), take("2027-04"))).toEqual([[30, 5]]);
    // The last one, and the one before.
    expect(left(take("2026-12"), take("2027-08"))).toEqual([[30, 1]]);
    expect(left(take("2026-12"), take("2027-09"))).toEqual([]);
    expect(bonusBackEnds([take("2026-12"), take("2027-09")])).toBeUndefined();
  });

  test("aren't what is taken all at once", () => {
    const months = (paid: number, ...taken: ReadonlyArray<number>) => [
      slip("2026-11", { [NEW]: paid }),
      ...taken.map((amount, i) => slip(i === 0 ? "2026-12" : `2027-0${i}`, { [NEW]: -amount })),
    ];
    // Up to 60 €, it could be all there is. The next payslip tells.
    expect(left(...months(900, 45))).toEqual([]);
    expect(left(...months(900, 45, 45))).toEqual([[45, 8]]);
    expect(left(...months(450, 45))).toEqual([[45, 9]]);
    // More than that is always in installments, unless they would be more than the bonus. Only
    // a whole year says how much it was.
    expect(left(...months(900, 61))).toEqual([[61, 9]]);
    expect(left(...months(300, 300))).toEqual([[300, 9]]);
    const earlier = Array.from({ length: 10 }, (_, i) =>
      slip(`2026-${String(i + 1).padStart(2, "0")}`),
    );
    expect(left(...earlier, ...months(300, 300))).toEqual([]);
    expect(left(...earlier, ...months(900, 61))).toEqual([[61, 9]]);
    expect(left(...earlier.slice(1), ...months(300, 300))).toEqual([[300, 9]]);
    // Too little to be split.
    expect(left(...months(60, 6, 6))).toEqual([]);
    // The rest of it, when a job ends.
    expect(left(...months(900, 70, 70, 560))).toEqual([]);
    expect(left(...months(900, 40, 70))).toEqual([[70, 8]]);
  });

  test("end with the job", () => {
    const paid = slip("2026-11", { [NEW]: 300, [OLD]: 100 });
    const taken = slip("2026-12", { [NEW]: -300, [OLD]: -100 });
    // Without the whole year, only the payslip can tell the whole debt from an installment.
    expect(left(paid, taken)).toEqual([
      [100, 7],
      [300, 9],
    ]);
    expect(left(paid, { ...taken, ended: true })).toEqual([]);
    expect(bonusBackEnds([paid, { ...taken, ended: true }])).toBeUndefined();
    // An earlier job's end doesn't matter.
    const before = { ...slip("2026-10", {}, SECOND), ended: true };
    expect(left(before, paid, taken)).toHaveLength(2);
  });

  test("aren't a correction in another month", () => {
    expect(left(slip("2027-05"), slip("2027-06", { [NEW]: -80 }))).toEqual([]);
    expect(left(slip("2026-12", { [NEW]: -30 }), slip("2027-01"))).toEqual([]);
  });

  test("belong to the employer that takes them", () => {
    const taking = slip("2026-12", { [NEW]: -30 }, FIRST);
    expect(left(taking, slip("2027-01", {}, SECOND))).toEqual([]);
    // A second job doesn't stop them.
    const again = slip("2027-02", { [NEW]: -30 }, FIRST);
    expect(left(taking, slip("2027-01", {}, SECOND), again)).toEqual([[30, 7]]);
    // It takes back what another one paid, too.
    const paid = slip("2026-07", { [OLD]: 400 }, FIRST);
    const taken = slip("2026-12", { [OLD]: -50 }, SECOND);
    expect(left(paid, slip("2026-11", {}, SECOND), taken)).toEqual([[50, 7]]);
    // Its own is enough, when each settles what it paid.
    const both = [slip("2026-07", { [NEW]: 500 }), slip("2026-11", { [NEW]: 300 }, SECOND)];
    expect(left(...both, slip("2026-12", { [NEW]: -30 }, SECOND))).toEqual([[30, 9]]);
  });
});
