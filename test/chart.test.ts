import { describe, expect, test } from "bun:test";
import { flagPlaces, inShares, wholeOf } from "../src/app/Charts.ts";
import { marksOf } from "../src/app/Overview.ts";
import { nextChange } from "../src/domain/Forecast.ts";
import { yearSoFar } from "../src/domain/Recap.ts";
import { monthsOf, read, trend } from "../src/domain/Analysis.ts";
import type { Employer, Payslip } from "../src/domain/Payslip.ts";
import { moments, recap } from "../src/domain/Recap.ts";
import { simple } from "./fixtures.ts";

const FIRST: Employer = { id: "1", name: "Prima" };
const SECOND: Employer = { id: "2", name: "Seconda" };
const [base] = read([simple("Gennaio 2026")], []).payslips as [Payslip];

/** A payslip of 1.000 € with 200 € of tax, in another month. */
const at = (key: string, changes: Partial<Payslip> = {}): Payslip => {
  const [year = 0, month = 0] = key.split("-").map(Number);
  return { ...base, key, year, month, employer: FIRST, ...changes };
};

describe("a month with two payslips", () => {
  const second = { ...at("2026-02", { employer: SECOND, net: 500 }), key: "2026-02-2" };
  const all = [at("2026-01"), at("2026-02"), second, at("2026-03")];

  test("is one month, with both of them", () => {
    expect(
      monthsOf(all).map(({ key, payslips }) => [key, payslips.map((slip) => slip.key)]),
    ).toEqual([
      ["2026-01", ["2026-01"]],
      ["2026-02", ["2026-02", "2026-02-2"]],
      ["2026-03", ["2026-03"]],
    ]);
    expect(monthsOf([])).toEqual([]);
  });

  test("is one point of an amount over time", () => {
    const points = (pace: "month" | "total") =>
      trend(all, "net", pace).map(({ count, month, months, value }) => [
        month.key,
        value,
        count,
        months,
      ]);
    expect(points("month")).toEqual([
      ["2026-01", 800, 1, 1],
      ["2026-02", 1300, 2, 1],
      ["2026-03", 800, 1, 1],
    ]);
    expect(points("total").at(-1)).toEqual(["2026-03", 2900, 4, 3]);
    // Its share is of both payslips together: 1.300 € of net, and 400 € that are taken.
    expect(inShares(trend(all, "net", "month"), "month")[1]?.value).toBe(76.47);
  });
});

describe("shares", () => {
  test("are of what a payslip is made of: the net and what is taken", () => {
    expect(wholeOf(base)).toBe(1000);
    const richer = at("2026-02", { net: 1800, items: [...base.items, { ...pay(), amount: 1000 }] });
    const net = (pace: "month" | "total") => inShares(trend([base, richer], "net", pace), pace);
    expect(net("month").map(({ value }) => value)).toEqual([80, 90]);
    // Of everything so far: 2.600 € of 3.000 €.
    expect(net("total").map(({ value }) => value)).toEqual([80, 86.67]);
    const taxes = inShares(trend([base, richer], "irpef", "month"), "month");
    expect(taxes.map(({ value }) => value)).toEqual([20, 10]);
  });

  test("are nothing of a payslip that pays nothing", () => {
    const empty = at("2026-03", { net: 0, items: [] });
    expect(inShares(trend([empty], "net", "month"), "month")[0]?.value).toBe(0);
  });
});

const pay = () => base.items.find((item) => item.category === "pay") as Payslip["items"][number];

describe("the first figures of the overview", () => {
  /** The first months of a year, with the same net. */
  const months = (year: number, count: number, net = 1000) =>
    Array.from({ length: count }, (_, i) =>
      at(`${year}-${String(i + 1).padStart(2, "0")}`, { net }),
    );
  const soFar = (all: ReadonlyArray<Payslip>) => {
    const found = recap(all, 2026);
    if (found === undefined) throw new Error("no payslips of 2026");
    return yearSoFar(found);
  };

  test("compare the year so far with the same months of the one before", () => {
    const last = months(2025, 12);
    expect(soFar([...last, ...months(2026, 12, 1100)])).toEqual({
      note: "+1.200,00 € sul 2025",
      effect: 1200,
    });
    // A year that isn't over is only like the part of the last one that was.
    expect(soFar([...last, ...months(2026, 3, 900)])).toEqual({
      note: "−300,00 € su gen–mar 2025",
      effect: -300,
    });
    expect(soFar([...last, ...months(2026, 11)]).note).toBe("0,00 € su gen–nov 2025");
    expect(soFar([...last, ...months(2026, 1)]).note).toBe("0,00 € su gennaio 2025");
    // Months that aren't the first ones of the year have no such name.
    const [, ...afterJanuary] = months(2026, 3, 1100);
    expect(soFar([...last, ...afterJanuary]).note).toBe("+200,00 € su 2 mesi del 2025");
    expect(soFar([...last, ...afterJanuary.slice(1)]).note).toBe("+100,00 € su marzo 2025");
    // Without those months there is nothing to compare, only how long the year has been.
    expect(soFar(months(2026, 3))).toEqual({ note: "in 3 mesi", effect: 0 });
    expect(soFar([...months(2025, 2), ...months(2026, 3)]).note).toBe("in 3 mesi");
    expect(soFar(months(2026, 1)).note).toBe("in 1 mese");
  });

  test("say how the next payslip should differ from the latest, to the euro", () => {
    const latest = at("2026-11", { net: 1000 });
    const next = (net: number) => at("2026-12", { net });
    expect(nextChange(next(1850.4), latest)).toEqual({ note: "+850 € su novembre", effect: 850 });
    expect(nextChange(next(982.6), latest)).toEqual({ note: "−17 € su novembre", effect: -17 });
    // Less than a euro is no difference, on either side, even when it rounds to one.
    for (const net of [1000.4, 1000.75, 999.25, 1000.99]) {
      expect(nextChange(next(net), latest)).toEqual({ note: "come a novembre", effect: 0 });
    }
    expect(nextChange(next(1001), latest).note).toBe("+1 € su novembre");
    expect(nextChange(next(999), latest).note).toBe("−1 € su novembre");
    // A euro is one even when the cents don't subtract exactly.
    expect(2048.14 - 2047.14).toBeLessThan(1);
    const odd = at("2026-11", { net: 2047.14 });
    expect(nextChange(next(2048.14), odd).note).toBe("+1 € su novembre");
    expect(nextChange(at("2026-12", { net: 2047.14 }), at("2026-11", { net: 2048.14 })).note).toBe(
      "−1 € su novembre",
    );
    expect(nextChange(at("2026-09"), at("2026-08")).note).toBe("come ad agosto");
    // The latest payslip is beside it, so its employer isn't said again.
    expect(nextChange(next(1100), { ...latest, tag: "Seconda" }).note).toBe("+100 € su novembre");
  });
});

describe("what happened, above a chart", () => {
  const abroad = { employer: SECOND, country: "es", fund: null } as const;
  const labels = (all: ReadonlyArray<Payslip>, shown = all) =>
    [...marksOf(all, shown)].map(([key, { label }]) => [key, label]);

  test("is a change of job when one ends as another starts", () => {
    const ending = at("2026-02", { ended: true });
    const starting = { ...at("2026-02", abroad), key: "2026-02-2" };
    const all = [at("2026-01"), ending, starting, at("2026-03", abroad)];
    // Both are in February, which is one column.
    expect(labels(all)).toEqual([["2026-02", "Nuovo lavoro in Spagna"]]);
    // Hovering still tells both.
    const { note = "" } = marksOf(all, all).get("2026-02") ?? {};
    expect(note).toStartWith("È finito il lavoro con Prima. Hai iniziato a lavorare per Seconda");
    // The month beside it too, whichever comes first.
    const later = at("2026-03", abroad);
    expect(labels([at("2026-01"), ending, later]).map(([, label]) => label)).toEqual([
      null,
      "Nuovo lavoro in Spagna",
    ]);
    const overlap = [at("2026-01"), starting, at("2026-03", { ended: true })];
    expect(labels(overlap).map(([, label]) => label)).toEqual(["Nuovo lavoro in Spagna", null]);
  });

  test("tells the end of a job that nothing follows", () => {
    expect(labels([at("2026-01"), at("2026-02", { ended: true })])).toEqual([
      ["2026-02", "Fine lavoro"],
    ]);
    const months = [at("2026-01"), at("2026-02", { ended: true }), at("2026-05", abroad)];
    expect(labels(months).map(([, label]) => label)).toEqual([
      "Fine lavoro",
      "Nuovo lavoro in Spagna",
    ]);
  });

  test("keeps the end of a job when no new one is there to tell it", () => {
    const all = [at("2025-11"), at("2025-12", { ended: true }), at("2026-01", abroad)];
    const only = (shown: ReadonlyArray<Payslip>) => labels(all, shown).map(([, label]) => label);
    expect(only(all)).toEqual([null, "Nuovo lavoro in Spagna"]);
    // A chart of 2025 alone doesn't have January.
    expect(only(all.slice(0, 2))).toEqual(["Fine lavoro"]);
    // A job of one payslip starts and ends there: it isn't the job that comes after itself.
    const short = at("2026-02", { employer: SECOND, ended: true });
    expect(labels([at("2026-01"), short]).map(([, label]) => label)).toEqual([
      "Nuovo lavoro · Fine lavoro",
    ]);
  });

  test("puts together what a payslip has, and leaves out the ones that aren't shown", () => {
    const fund = { name: "Cometa", rate: 2, employerRate: null, tfrRate: null };
    const all = [at("2026-01"), at("2026-02", { employer: SECOND, fund, ral: 20_000 })];
    expect(labels(all)).toEqual([["2026-02", "Nuovo lavoro · Fondo pensione"]]);
    expect(labels(all, all.slice(0, 1))).toEqual([]);
    // Every moment has its kind, and the ones for a chart a few words.
    expect(moments(all).map(({ kind, title }) => [kind, title])).toEqual([
      ["started", "Nuovo lavoro"],
      ["fund", "Fondo pensione"],
    ]);
    const raises = [at("2026-01"), at("2026-02", { ral: 20_000 }), at("2026-03", { ral: 15_000 })];
    expect(moments(raises).map(({ title }) => title)).toEqual(["Aumento", "RAL più bassa"]);
  });

  test("has its labels where no line runs through a text", () => {
    const places = (columns: number, ...flagged: ReadonlyArray<readonly [number, string]>) =>
      flagPlaces(
        flagged.map(([column, label]) => ({ at: column, label })),
        columns,
      ).map(({ right, row }) => (right ? -row - 1 : row));
    // Far apart, they are all on the first row.
    expect(places(28, [2, "Aumento"], [12, "Aumento"], [20, "Aumento"])).toEqual([0, 0, 0]);
    // Close ones go up towards the start: each line passes under the texts before it.
    expect(places(28, [4, "Aumento"], [5, "Aumento"], [6, "Aumento"])).toEqual([2, 1, 0]);
    // At the end the text is on the left of its line, and they go up towards the end.
    expect(places(28, [25, "Fine lavoro"], [26, "Nuovo lavoro in Spagna"])).toEqual([-1, -2]);
    expect(places(13, [3, "Aumento"], [11, "Nuovo lavoro in Spagna"])).toEqual([0, -1]);
    // With few columns half of one is a lot: the text starts from the middle of its column.
    expect(places(5, [4, "Nuovo lavoro in Spagna"])).toEqual([-1]);
  });
});
