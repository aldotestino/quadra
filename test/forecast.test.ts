import { describe, expect, test } from "bun:test";
import { flowLayout } from "../src/app/Charts.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { read, total } from "../src/domain/Analysis.ts";
import { brief } from "../src/domain/Brief.ts";
import {
  costTotal,
  forecast,
  netTotal,
  profileOf,
  salaryGiving,
  upcoming,
} from "../src/domain/Forecast.ts";
import type { ItalianProfile } from "../src/domain/ForecastItaly.ts";
import { number } from "../src/domain/Format.ts";
import { stepsOf } from "./drawn.ts";
import { type Category, type Payslip, round } from "../src/domain/Payslip.ts";
import { placeById, placeNamed, searchPlaces } from "../src/domain/Places.ts";
import { fonte, irpef, pay, zucchetti } from "./fixtures.ts";

const at = (label: string, amount: string, side: "pay" | "deduction") =>
  ({ code: "Z00001", label, amount, at: side }) as const;

describe("brief", () => {
  test("adds up advances with their recoveries, and keeps the net", () => {
    const [slip] = read(
      [
        zucchetti({
          month: "Dicembre 2026",
          lines: [
            at("Anticipo Retribuzione", "1.000,00", "pay"),
            at("Recupero Anticipo MP", "1.000,00", "deduction"),
            pay("1.000,00"),
            at("13ma Mensilita'", "80,00", "pay"),
            at("Recupero Anticipo Fest. MP", "40,00", "deduction"),
            at("Festivita' non godute MP", "40,00", "pay"),
            irpef("200,00"),
          ],
          net: "880,00",
        }),
      ],
      [],
    ).payslips;
    if (slip === undefined) throw new Error("not a payslip");
    const short = brief(slip);
    const amounts = (lines: typeof short.added) =>
      lines.map(({ amount, count }) => [amount, count]);
    expect(amounts(short.added)).toEqual([
      [1000, 3],
      [80, 1],
    ]);
    expect(amounts(short.taken)).toEqual([[-200, 1]]);
    expect(short.cancelled).toMatchObject([{ category: "holiday", amount: 0, count: 2 }]);
    expect(short).toMatchObject({ start: 1080, net: 880, count: 7 });
  });
});

test("the diagram gives every euro a place", () => {
  const line = { category: "pay", note: "", count: 1 } as const;
  const { height, incoming, middle, outgoing } = flowLayout({
    added: [
      { ...line, name: "a", amount: 990 },
      { ...line, name: "b", amount: 10 },
    ],
    taken: [
      { ...line, name: "c", category: "irpef", amount: -300 },
      { ...line, name: "d", category: "local", amount: -5 },
    ],
    cancelled: [],
    start: 1000,
    net: 695,
    count: 4,
  });
  const whole = height - 2 * middle;
  for (const side of [incoming, outgoing]) {
    // Bands fill the middle without overlapping, and names never do.
    expect(side.reduce((size, node) => size + node.size, 0)).toBeCloseTo(whole);
    side.slice(1).forEach((node, i) => {
      const before = side[i];
      if (before === undefined) return;
      expect(node.joins).toBeCloseTo(before.joins + before.size);
      expect(node.slot.top).toBeGreaterThanOrEqual(before.slot.top + before.slot.height);
    });
    expect(side[0]?.slot.top).toBeGreaterThanOrEqual(0);
  }
  expect(outgoing.map((node) => node.amount)).toEqual([695, 300, 5]);
});

describe("places", () => {
  test("knows each town's surtaxes", () => {
    // By brackets, at a flat rate above an exemption, and with a region's own rule.
    const torino = placeById("TORINO;TO");
    expect(torino?.regional(30_000)).toBeCloseTo(243 + 348.4 + 66.2);
    expect(torino?.municipal(30_000)).toBeCloseTo(224 + 22);
    const roma = placeById("ROMA;RM");
    expect(roma?.municipal(14_000)).toBe(0);
    expect(roma?.municipal(20_000)).toBeCloseTo(180);
    expect(roma?.regional(28_000)).toBeCloseTo(484.4);
    expect(placeById("TRENTO;TN")?.regional(30_000)).toBe(0);
    expect(placeById("BOLZANO;BZ")?.regional(20_000)).toBe(0);
  });

  test("finds towns by name, and tells apart those that share it", () => {
    expect(searchPlaces("milano")[0]).toMatchObject({ town: "Milano", region: "Lombardia" });
    expect(searchPlaces("Forlì (FC)")[0]).toMatchObject({ province: "FC" });
    expect(searchPlaces("  ")).toEqual([]);
    expect(placeNamed("SAMONE", "PIEMONTE")?.province).toBe("TO");
    expect(placeNamed("SAMONE", "TRENTO")?.province).toBe("TN");
  });
});

/** A payslip of 35,000 a year, in a town with known surtaxes. */
const december = zucchetti({
  month: "Dicembre 2026",
  lines: [
    pay("2.916,67"),
    fonte("50,00", "2,00000"),
    irpef("400,00"),
    at("Addizionale comunale 2025 MILANO", "10,00", "deduction"),
    at("Addizionale regionale 2025 LOMBARDIA", "20,00", "deduction"),
  ],
  net: "2.436,67",
});
const printed = { ...december, text: `${december.text}\nImp. IRPEF\n30.000,00` };
const { payslips } = read([printed], []);

type Lines = Parameters<typeof zucchetti>[0]["lines"];

/** Someone who pays this much to a fund, under the "terziario" contract. */
const fund = (rate: number) => ({
  name: null,
  rate,
  employerRate: 1.55,
  tfrRate: 100,
  alone: { employerRate: 0, tfrRate: 0 },
});

describe("forecast", () => {
  const profile = (changes: Partial<ItalianProfile>): ItalianProfile => ({
    country: "it",
    ral: 42_000,
    salaries: 14,
    fund: fund(0),
    place: null,
    ...changes,
  });

  test("starts from what the payslips say", () => {
    expect(payslips[0]?.taxable).toBe(30_000);
    expect(profileOf(payslips)).toMatchObject({
      ral: 14_000,
      fund: { name: "Fon.Te.", rate: 2 },
      place: { id: "MILANO;MI" },
    });
  });

  test("pays last year's surtaxes in 11 rates, and the town's advance from March", () => {
    const months = forecast(payslips, profile({ place: placeById("MILANO;MI") ?? null }));
    expect(months.map((slip) => slip.key).slice(0, 2)).toEqual(["2027-01", "2027-02"]);
    const local = months.map((slip) => 0 - total(slip, "local"));
    // 424.30 to the region and 240 to the town, then 30% of the town's again.
    expect(local.slice(0, 3)).toEqual([60.39, 60.39, 68.39]);
    expect(local.at(-1)).toBe(0);
  });

  test("withholds in a year what the year's income owes", () => {
    const months = forecast(payslips, profile({}));
    const last = months.at(-1);
    const income = last?.taxable ?? 0;
    const due = 28_000 * 0.23 + (income - 28_000) * 0.33 - (1910 * (50_000 - income)) / 22_000;
    const wedge = (1000 * Math.max(0, 40_000 - income)) / 8000;
    const paid = months.reduce((sum, slip) => sum - total(slip, "irpef", "yearEnd"), 0);
    expect(paid).toBeCloseTo(due - wedge, 1);
    expect(months.every((slip) => slip.computedNet === slip.net)).toBe(true);
  });

  /** Payslips of 28,000 a year with these lines too, and what they plan. */
  const paidTo = (...lines: Lines) => {
    const known = read(
      [zucchetti({ month: "Dicembre 2026", lines: [pay("2.000,00"), ...lines], net: "0,00" })],
      [],
    ).payslips;
    const planned = profileOf(known);
    if (planned?.country !== "it") throw new Error("no profile");
    return { known, planned };
  };

  test("gives the payslip that should come next, unless the job is over", () => {
    const { known, planned } = paidTo();
    const [last] = known as [Payslip];
    // The first month of "Previsione", as long as nothing is changed there.
    expect(upcoming(known)).toEqual(forecast(known, planned)[0]);
    expect(upcoming(known)).toMatchObject({ year: 2027, month: 1 });
    expect(upcoming([{ ...last, ended: true }])).toBeUndefined();
    // Nothing tells the salary.
    expect(upcoming([{ ...last, ral: null }])).toBeUndefined();
    expect(upcoming([])).toBeUndefined();
  });

  test("goes on with the payslip's own fund, and its employer's share", () => {
    const { known, planned } = paidTo(
      { ...at("Contr. COMETA su retr.TFR", "24,00", "deduction"), extra: ["1,20000 %"] },
      { ...at("Contr. COMETA su retr.TFR C/Ditta", "( 44,00 )", "pay"), extra: ["2,20000 %"] },
      { ...at("T.F.R. trasferito COMETA", "( 69,07 )", "pay"), extra: ["50,00000 %"] },
    );
    const shares = {
      name: "Cometa",
      rate: 1.2,
      employerRate: 2.2,
      tfrRate: 50,
      alone: { employerRate: 0, tfrRate: 50 },
    };
    expect(planned.fund).toEqual(shares);
    const [january] = forecast(known, { ...planned, ral: 28_000 }, 1);
    expect(january?.items.map(({ amount, label }) => [label, amount])).toEqual(
      expect.arrayContaining([
        ["Cometa", -28],
        ["Cometa, quota dell'azienda", 51.33],
        ["TFR a Cometa", 80.59],
      ]),
    );
    expect(known.flatMap((slip) => brief(slip).taken).map(({ name }) => name)).toEqual(["Cometa"]);

    // Without printed rates, they come from the amounts.
    const bare = paidTo(
      at("Contributo COMETA c/dip", "24,00", "deduction"),
      at("Contributo COMETA c/ditta", "( 44,00 )", "pay"),
      at("T.F.R. trasferito COMETA", "( 69,07 )", "pay"),
    );
    expect(bare.planned.fund).toEqual(shares);
  });

  test("goes on with what reaches a fund without the employee", () => {
    const next = (...lines: Lines) => {
      const { known, planned } = paidTo(...lines);
      const [january] = forecast(known, { ...planned, ral: 28_000 }, 1);
      if (january === undefined) throw new Error("no forecast");
      const { cost } = january;
      return {
        planned,
        cost,
        paid: ["fund", "memoEmployer", "memoTfr"].map((category) =>
          total(january, category as Category),
        ),
      };
    };
    // Some contracts have the employer pay in any case.
    const employer = next(at("Contributo PREVEDI c/ditta", "( 20,00 )", "pay"));
    expect(employer.paid).toEqual([0, 23.33, 0]);
    expect(employer.planned.fund.employerRate).toBe(1);
    // Nothing tells what the employer would add to the TFR, so it's Fon.Te.'s share.
    const tfr = next(at("T.F.R. trasferito COMETA", "( 138,15 )", "pay"));
    expect(tfr.paid).toEqual([0, 0, 161.17]);
    expect(tfr.planned.fund.employerRate).toBe(1.55);
    // With the 10% that the employer pays to INPS on its share.
    expect(employer.cost - tfr.cost).toBeCloseTo(23.33 * 1.1, 2);
  });

  test("doesn't tax a fund without a limit", () => {
    const taxes = (name: string | null) =>
      forecast(payslips, profile({ ral: 75_000, fund: { ...fund(10), name } })).map(
        (slip) => -total(slip, "irpef"),
      );
    expect(taxes(null)[8]).toBeGreaterThan(taxes(null)[0] ?? 0);
    expect(new Set(taxes("Mario Negri").slice(0, 11)).size).toBe(1);
  });

  test("taxes the pension fund once it's over the limit", () => {
    const months = forecast(payslips, profile({ ral: 75_000, fund: fund(10) }));
    const tax = months.map((slip) => -total(slip, "irpef"));
    expect(tax[6]).toBe(tax[0] ?? 0);
    expect(tax[7]).toBeGreaterThan(tax[6] ?? 0);
    expect(tax[8]).toBeGreaterThan(tax[7] ?? 0);
  });

  test("adds up what the company spends", () => {
    const spent = (changes: Partial<ItalianProfile>, slips = payslips) =>
      costTotal(forecast(slips, profile(changes)));
    // 29.633% of contributions, 0.4% to INAIL, 14.30 a month for EST, and the TFR less 0.5%.
    const cost = (ral: number) =>
      ral * (1 + 0.2963333 + 0.004) + 14.3 * 12 + ral / 13.5 - ral * 0.005;
    expect(spent({ ral: 42_000 })).toBeCloseTo(cost(42_000), 1);
    // The company's 1.55% costs a tenth more.
    expect(spent({ ral: 42_000, fund: fund(2) })).toBeCloseTo(cost(42_000) + 651 * 1.1, 1);
    // Over the ceiling the company pays no more for the pension, until January.
    const without = (over: number) => cost(240_000) - over * 0.2381;
    expect(spent({ ral: 240_000 })).toBeCloseTo(without(240_000 - 122_295), 1);
    const june = read([{ ...printed, text: printed.text.replace("Dicembre", "Giugno") }], []);
    expect(spent({ ral: 240_000 }, june.payslips)).toBeCloseTo(
      without(120_000 - (122_295 - 2916.67)),
      1,
    );
  });

  test("finds the salary that gives a net", () => {
    const net = (ral: number) => netTotal(forecast(payslips, profile({ ral })));
    for (const ral of [9000, 21_000, 42_000, 130_000]) {
      const found = salaryGiving(net(ral), payslips, profile({}));
      if (found === undefined) throw new Error("no salary");
      // The lowest one that does, which is the one it came from.
      expect(net(found)).toBeGreaterThanOrEqual(net(ral));
      expect(net(found - 1)).toBeLessThan(net(ral));
      expect(Math.abs(found - ral)).toBeLessThanOrEqual(1);
    }
    expect(salaryGiving(2_000_000, payslips, profile({}))).toBeUndefined();
    expect(salaryGiving(-1000, payslips, profile({}))).toBe(0);
  });

  test("has the second bracket of 2027, which ends at 55.000 € for that year alone", () => {
    /** The income tax of the whole year after a December. */
    const taxOf = (december: number, ral: number) => {
      const before = { ...printed, text: printed.text.replace("2026", String(december)) };
      const months = forecast(read([before], []).payslips, profile({ ral }));
      expect(months.map((slip) => slip.year)).toEqual(Array(12).fill(december + 1));
      return {
        taxable: months.at(-1)?.taxable ?? 0,
        tax: months.reduce((sum, slip) => sum - total(slip, "irpef", "yearEnd"), 0),
        january: 0 - total(months[0] as Payslip, "irpef"),
      };
    };
    // Over 55.000 €, 5.000 € are taxed at 33% and not at 43%. The year after, 43% again.
    const high = {
      2026: taxOf(2025, 90_000),
      2027: taxOf(2026, 90_000),
      2028: taxOf(2027, 90_000),
    };
    expect(high[2027].taxable).toBeGreaterThan(55_000);
    expect(high[2027].tax - high[2026].tax).toBeCloseTo(-500, 1);
    expect(high[2028].tax).toBeCloseTo(high[2026].tax, 1);
    // Every month has a twelfth of it, without waiting for December.
    expect(high[2027].january - high[2026].january).toBeCloseTo(-500 / 12, 1);
    // Between the two, only what is over 50.000 €.
    const [was, is] = [taxOf(2025, 60_000), taxOf(2026, 60_000)];
    expect(is.taxable).toBeGreaterThan(50_000);
    expect(is.taxable).toBeLessThan(55_000);
    expect(is.tax - was.tax).toBeCloseTo(-(is.taxable - 50_000) * 0.1, 1);
    // Under 50.000 € nothing changes.
    expect(taxOf(2026, 42_000).tax).toBeCloseTo(taxOf(2025, 42_000).tax, 1);
  });

  test("goes on into the next year", () => {
    const months = forecast(
      read([{ ...printed, text: printed.text.replace("Dicembre", "Ottobre") }], []).payslips,
      profile({}),
    );
    expect(months.map((slip) => slip.key).slice(0, 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(months).toHaveLength(12);
  });
});

describe("the plan on screen", () => {
  const model: Model = { ...initial, loaded: true, payslips, view: "forecast" };
  const plan = (changes: Partial<Model["plan"]>) =>
    State.planned({ ...model, plan: { ...model.plan, ...changes } });

  test("changes only with sensible values", () => {
    expect(plan({})).toMatchObject({ changed: false, wrong: { ral: false, fundRate: false } });
    expect(plan({ ral: "50.000", fundRate: "2,5" })).toMatchObject({
      changed: true,
      profile: { ral: 50_000, fund: { rate: 2.5 } },
    });
    expect(plan({ ral: "", fundRate: "90" })).toMatchObject({
      changed: false,
      wrong: { ral: true, fundRate: true },
      profile: { ral: 14_000, fund: { rate: 2 } },
    });
    expect(plan({ town: "ROMA;RM" })).toMatchObject({ changed: true });
  });

  test("steps its numbers from what the fields show", () => {
    const step = (field: "ral" | "net" | "fundRate", ...by: ReadonlyArray<number>) =>
      by.reduce((now, one) => State.stepPlan(now, field, one), model).plan;
    expect(step("ral", 1000, 1000).ral).toBe("16.000");
    expect(step("ral", 1000, -100).ral).toBe("14.900");
    expect(step("fundRate", 1, 0.1).fundRate).toBe("3,1");
    // Never out of what the field takes.
    expect(step("fundRate", -1, -1, -1).fundRate).toBe("0");
    expect(step("fundRate", 49, 1).fundRate).toBe("50");
    // The net follows the salary, and the other way round.
    const shown = Math.round(netTotal(plan({})?.months ?? []) / 12);
    expect(step("net", 1000)).toMatchObject({ net: number(shown + 1000, 0), ral: null });
  });

  test("goes by an amount that suits each field, and by none while figures are hidden", () => {
    const page = { ...model, view: "forecast" as const };
    expect(stepsOf(page)).toEqual({
      RAL: 1000,
      "Netto al mese": 100,
      "Costo per l'azienda": 1000,
      "La tua quota a Fon.Te.": 1,
    });
    expect(stepsOf({ ...page, hideAmounts: true })).toEqual({});
  });

  test("finds the salary that costs the company what is typed", () => {
    const found = plan({ cost: "60.000" });
    expect(found).toMatchObject({ changed: true, profile: { country: "it" } });
    expect(costTotal(found?.months ?? [])).toBeCloseTo(60_000, -1);
    expect(plan({ cost: "tanto" })).toMatchObject({ changed: false, wrong: { cost: true } });
    // Any other way to say the salary takes its place.
    const typed = State.salaryFrom(model, { cost: "60.000" });
    expect(State.salaryFrom(typed, { ral: "50.000" }).plan.cost).toBeNull();
    expect(State.stepPlan(typed, "cost", 1000).plan).toMatchObject({ cost: "61.000", ral: null });
  });

  test("finds the salary for the net that is asked for", () => {
    const average = (changes: Partial<Model["plan"]>) => {
      const months = plan(changes)?.months ?? [];
      return netTotal(months) / months.length;
    };
    const asked = plan({ net: "1.500" });
    expect(asked).toMatchObject({ changed: true, wrong: { net: false, reach: false } });
    expect(asked?.profile.ral).toBeGreaterThan(14_000);
    // To the euro of salary, so a little more than the net.
    expect(average({ net: "1.500" })).toBeGreaterThanOrEqual(1500);
    expect(average({ net: "1.500" })).toBeLessThan(1500.1);
    // It's the average of the months, as on screen.
    const today = Math.ceil(average({}));
    expect(plan({ net: String(today) })?.profile.ral).toBeGreaterThanOrEqual(14_000);
    expect(plan({ net: String(today) })?.profile.ral).toBeLessThan(14_030);

    expect(plan({ net: "tanto" })).toMatchObject({
      changed: false,
      wrong: { net: true, reach: false },
    });
    // More than any salary gives.
    expect(plan({ net: "900.000" })).toMatchObject({
      changed: false,
      wrong: { net: false, reach: true },
      profile: { ral: 14_000 },
    });
  });

  test("takes the salary from one thing at a time", () => {
    const typed = State.salaryFrom(model, { ral: "50.000" });
    expect(typed.plan).toMatchObject({ ral: "50.000", net: null, keeps: null });
    const asked = State.salaryFrom(typed, { net: "1.500" });
    expect(asked.plan).toMatchObject({ ral: null, net: "1.500", keeps: null });
    const kept = State.salaryFrom(asked, { keeps: "net" });
    expect(kept.plan).toMatchObject({ ral: null, net: null, keeps: "net" });
    // The rest of the plan stays.
    const elsewhere = State.salaryFrom({ ...model, plan: { ...model.plan, town: "ROMA;RM" } }, {});
    expect(elsewhere.plan.town).toBe("ROMA;RM");
  });

  test("says what is left of a raise", () => {
    const raise = plan({})?.raise;
    const net = (ral: string) => netTotal(plan({ ral })?.months ?? []);
    expect(raise).toMatchObject({ by: 1000, net: round(net("15.000") - net("14.000")) });
    expect(raise?.net).toBeGreaterThan(0);
    expect(raise?.net).toBeLessThan(1000);
    // 2% of it goes to the pension fund, rounded month by month.
    expect(raise?.fund).toBeCloseTo(20, 1);
    expect(plan({ fundRate: "0" })?.raise.fund).toBe(0);
  });

  test("the arrows move through its months", () => {
    const next = State.stepMonth(model, 1);
    expect(next).toMatchObject({ view: "forecast", ahead: "2027-02" });
    expect(State.stepMonth(next, -1).ahead).toBe("2027-01");
  });

  test("a month in brief stays in brief when another is chosen", () => {
    expect(State.select({ ...model, view: "summary" }, "2026-12").view).toBe("summary");
    expect(State.select(model, "2026-12").view).toBe("changes");
  });
});
