import { describe, expect, test } from "bun:test";
import { rangeOf, salaryNote } from "../src/app/Forecast.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { compare, read, split, total, years } from "../src/domain/Analysis.ts";
import { brief } from "../src/domain/Brief.ts";
import { costTotal, netTotal } from "../src/domain/Forecast.ts";
import { contributions, forecastSpain } from "../src/domain/ForecastSpain.ts";
import { parse } from "../src/domain/Parse.ts";
import { type Payslip, round, sum } from "../src/domain/Payslip.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { placeById } from "../src/domain/Places.ts";
import {
  fonte,
  irpef,
  irpf,
  pagaExtra,
  pay,
  simple,
  simpleSpanish,
  spanish,
  spanishPay,
  zucchetti,
} from "./fixtures.ts";

const slipOf = (document: Document): Payslip => {
  const slip = parse(document);
  if (slip === undefined) throw new Error("not a payslip");
  return slip;
};

describe("parse", () => {
  test("reads a Spanish payslip, following its own marks", () => {
    const slip = slipOf(
      spanish({
        month: "Enero 2027",
        lines: [
          spanishPay("1000 00"),
          pagaExtra,
          { label: "*Gastos teletrabajo", amount: "50 00", at: "pay" },
          { label: "-Dietas", amount: "30 00", at: "pay" },
          { label: "**Seguro", amount: "70 00", at: "pay" },
          { label: "Cotización Desempleo(1.55%)", amount: "15,50", at: "deduction" },
          irpf("200,00", "17.39"),
        ],
        net: "964,50",
      }),
    );
    expect(slip).toMatchObject({
      country: "es",
      key: "2027-01",
      net: 964.5,
      reconciles: true,
      unknown: [],
      // The telework allowance and the refund aren't salary.
      ral: 13_200,
      taxRate: 17.39,
    });
    expect(slip.items.map(({ amount, category, code, label }) => [category, code, label, amount]))
      // Without rates, and without the line that is only for information.
      .toEqual([
        ["pay", "7", "Salario Base", 1000],
        ["pay", "7", "Paga Extra 1", 100],
        ["pay", "7", "Gastos teletrabajo", 50],
        ["expenses", "7", "Dietas", 30],
        ["social", "", "Desempleo", -15.5],
        ["irpef", "", "Tributación IRPF", -200],
      ]);
    expect(brief(slip)).toMatchObject({
      added: [
        { name: "Stipendio", amount: 1000 },
        { name: "Paghe extra", amount: 100 },
        { name: "Telelavoro", amount: 50 },
        { name: "Rimborsi spese", amount: 30 },
      ],
      taken: [{ name: "Contributi alla Seguridad Social" }, { name: "IRPF" }],
      net: 964.5,
    });
  });

  test("tells a Spanish month from an Italian one with the same name", () => {
    expect(slipOf(simpleSpanish("Marzo 2027"))).toMatchObject({ country: "es", key: "2027-03" });
    expect(slipOf(simple("Marzo 2027"))).toMatchObject({ country: "it", key: "2027-03" });
  });

  test("ignores a Spanish payslip in a layout it doesn't know", () => {
    expect(parse({ ...simpleSpanish("Marzo 2027"), rows: [] })).toBeUndefined();
  });

  test("reports a deduction it doesn't know", () => {
    const document = spanish({
      month: "Enero 2027",
      lines: [spanishPay("1000 00"), { label: "Embargo", amount: "100,00", at: "deduction" }],
      net: "900,00",
    });
    expect(slipOf(document)).toMatchObject({ reconciles: true, unknown: ["Embargo"] });
  });

  test("doesn't guess the yearly salary", () => {
    const partial = [spanishPay("500 00", "15 00"), pagaExtra];
    const apart = [spanishPay("1000 00")];
    for (const lines of [partial, apart]) {
      expect(slipOf(spanish({ month: "Enero 2027", lines, net: "0,00" })).ral).toBeNull();
    }
  });
});

test("uses names that fit the payslips together", () => {
  const { payslips } = read([simple("Ottobre 2026"), simpleSpanish("Noviembre 2026")], []);
  const [before, after] = payslips;
  if (before === undefined || after === undefined) throw new Error("not payslips");
  const names = (a: Payslip, b: Payslip) => compare(a, b).changes.map((change) => change.label);
  expect(names(before, before)).toEqual(["Stipendio, con 13ª e 14ª", "IRPEF"]);
  expect(names(after, after)).toEqual(["Stipendio, con le paghe extra", "IRPF"]);
  expect(names(before, after)).toEqual(["Stipendio, con le mensilità extra", "IRPEF"]);
  expect(years(payslips)).toMatchObject([{ year: 2026, months: 2, net: 1700 }]);
});

test("splits a year between countries, each with what it has", () => {
  const italian = zucchetti({
    month: "Ottobre 2026",
    lines: [
      pay("1.000,00"),
      irpef("200,00"),
      fonte("100,00", "10,00000"),
      { code: "Z20001", label: "FONTE C/Ditta", amount: "15,00", at: "info" },
    ],
    net: "700,00",
  });
  const documents = [simple("Dicembre 2025"), italian, simpleSpanish("Noviembre 2026")];
  const [before, year] = years(read(documents, []).payslips);
  if (before === undefined || year === undefined) throw new Error("not two years");
  expect(year.employers).toMatchObject([
    // It pays into Fon.Te., but the TFR stays out of it.
    { country: "it", months: 1, net: 700, fundEmployer: 15, fundTfr: null },
    { country: "es", months: 1, net: 900, fundEmployer: null, fundTfr: null },
  ]);
  // The rows that only one has keep its name for them.
  expect(split(year)).toEqual([
    { label: "Stipendio, con le mensilità extra", amounts: [1000, 1100, 2100] },
    { label: "Fon.Te., quota tua", amounts: [-100, null, -100] },
    { label: "IRPEF", amounts: [-200, -200, -400] },
  ]);
  expect(split(before).map(({ label }) => label)).toEqual(["Stipendio, con 13ª e 14ª", "IRPEF"]);
});

/** 72,000 a year, over the contributions' cap, with 60 a month for working from home. */
const nomina = (month: string, tax: string, rate: string, pay = "5900 00") =>
  spanish({
    month,
    lines: [
      spanishPay(pay),
      pagaExtra,
      { label: "*Gastos teletrabajo", amount: "60 00", at: "pay" },
      irpf(tax, rate),
    ],
    net: "0,00",
  });

describe("forecast", () => {
  const load = (...documents: ReadonlyArray<Document>): Model => ({
    ...State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error: null }),
    view: "forecast",
  });
  const plan = (model: Model, changes: Partial<Model["plan"]> = {}) => {
    const planned = State.planned({ ...model, plan: { ...model.plan, ...changes } });
    if (planned === undefined) throw new Error("no forecast");
    return planned;
  };
  const taxes = (slips: ReadonlyArray<Payslip>) => slips.map((slip) => 0 - total(slip, "irpef"));
  const italian = simple("Ottobre 2026");
  const special = nomina("Diciembre 2026", "1454,40", "24.00");

  test("takes the contributions of each year, rounded one by one", () => {
    // Under the cap: 6.50% in 2026 and 6.52% in 2027.
    expect(contributions(2000, 2026)).toBe(94 + 3 + 2 + 31);
    expect(contributions(2000, 2027)).toBe(94 + 3.4 + 2 + 31);
    // 5,101.20 of 6,060, then 510.12 at 0.19% and the rest at 0.21%.
    expect(contributions(6060, 2026)).toBe(round(239.76 + 7.65 + 5.1 + 79.07 + 1.91));
    // 5,341.20 of 9,000, then 534.12, 2,136.48 and 988.20 at 0.23%, 0.25% and 0.29%.
    expect(contributions(9000, 2027)).toBe(round(251.04 + 9.08 + 5.34 + 82.79 + 9.44));
  });

  test("takes the employer's contributions, as payslips print them", () => {
    // 5,101.20 at 23.60%, 0.75%, 0.60%, 5.50%, 0.20% and 1.50%, then 0.96% and 1.04%.
    expect(contributions(6060, 2026, "employer")).toBe(
      round(1203.88 + 38.26 + 30.61 + 280.57 + 10.2 + 76.52 + 9.56),
    );
    // 5,341.20 of 9,000, then 534.12, 2,136.48 and 988.20 at 1.15%, 1.25% and 1.46%.
    expect(contributions(9000, 2027, "employer")).toBe(
      round(1260.52 + 44.33 + 32.05 + 293.77 + 10.68 + 80.12 + 47.28),
    );
  });

  test("follows the country of the latest payslip", () => {
    const { changed, months, own } = plan(load(italian, special));
    expect(own).toEqual({ country: "es", ral: 72_000, regime: "special", telework: 60 });
    expect(changed).toBe(false);
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ country: "es", key: "2027-01", taxRate: 24 });
    expect(taxes(months)).toEqual(Array(12).fill(1454.4));
    expect(months.every((slip) => slip.computedNet === slip.net)).toBe(true);
    expect(brief(months[0] as Payslip)).toMatchObject({
      added: [
        { name: "Stipendio", amount: 6000 },
        { name: "Telelavoro", amount: 60 },
      ],
      taken: [{ name: "Contributi alla Seguridad Social" }, { name: "IRPF" }],
    });
  });

  test("taxes the special regime more over 600,000 a year", () => {
    const { months } = plan(load(special), { ral: "720.000" });
    const [october, november] = taxes(months).slice(9, 11);
    // 60,060 a month: 59,460 of October's are under the limit.
    expect(october).toBeCloseTo(59_460 * 0.24 + 600 * 0.47, 2);
    expect(november).toBeCloseTo(60_060 * 0.47, 2);
  });

  test("knows the special regime by its higher rate too", () => {
    const { months, own } = plan(load(nomina("Diciembre 2026", "2848,20", "47.00")));
    expect(own).toMatchObject({ regime: "special" });
    // The limit starts again in January.
    expect(months[0]?.taxRate).toBe(24);
  });

  test("works out the ordinary rate like the tax agency", () => {
    const rate = (ral: number) => {
      const slips = plan(load(nomina("Diciembre 2026", "1000,00", "20.00")), {
        ral: String(ral),
      }).months;
      return new Set(slips.map((slip) => slip.taxRate));
    };
    // 72,720 with telework, less 4,199.88 of contributions and 2,000 of expenses.
    const base = 72_720 - contributions(6060, 2027) * 12 - 2000;
    const due = 17_901.5 + (base - 60_000) * 0.45 - 5550 * 0.19;
    expect(rate(72_000)).toEqual(new Set([Math.floor((due / 72_720) * 10_000) / 100]));
    // The minimum wage pays nothing in 2027.
    expect(rate(15_000)).toEqual(new Set([0]));
  });

  test("lowers the ordinary rate for low salaries", () => {
    // Worked out apart from the app, from the tax agency's algorithm for 2027.
    const known = [
      [18_500, 1.84],
      [25_000, 14.08],
      [40_000, 19.35],
      [100_000, 32.02],
    ] as const;
    for (const [ral, taxRate] of known) {
      const profile = { country: "es", ral, regime: "ordinary", telework: 0 } as const;
      expect(forecastSpain([], { year: 2026, month: 12 }, profile, 1)).toMatchObject([{ taxRate }]);
    }
  });

  test("keeps payroll's own rate until December, unless something changes", () => {
    const model = load(nomina("Octubre 2026", "1212,00", "20.00"));
    const rates = (changes: Partial<Model["plan"]> = {}) =>
      plan(model, changes).months.map((slip) => slip.taxRate);
    expect(rates().slice(0, 2)).toEqual([20, 20]);
    expect(rates()[2]).toBeGreaterThan(20);
    // Three months of a year are too little to be taxed.
    expect(rates({ ral: "60.000" }).slice(0, 2)).toEqual([0, 0]);
  });

  test("goes back and forth between regimes", () => {
    const model = load(italian, special);
    const ordinary = plan(model, { regime: "ordinary" });
    expect(ordinary.changed).toBe(true);
    expect(ordinary.months[0]?.taxRate).toBeGreaterThan(24);
    expect(plan(model, { regime: "special" }).changed).toBe(false);
  });

  test("follows the payslips again after going back to what they say", () => {
    const before = load(italian);
    const there = State.chooseCountry(before, "es");
    expect(there.plan.country).toBe("es");
    const back = State.chooseCountry(there, "it");
    expect(back.plan).toEqual(before.plan);
    // So the first Spanish payslip changes the country.
    expect(State.planned({ ...load(italian, special), plan: back.plan })?.profile).toMatchObject({
      country: "es",
      regime: "special",
    });

    const model = load(italian, special);
    const ordinary = State.chooseRegime(model, "ordinary");
    expect(ordinary.plan.regime).toBe("ordinary");
    expect(State.chooseRegime(ordinary, "special").plan).toEqual(model.plan);
  });

  test("only calls the months equal when they are", () => {
    expect(rangeOf([1870.1, 1870.1])).toBe("uguale ogni mese");
    expect(rangeOf([1870.1, 1870.4])).toBe("quasi uguale ogni mese");
    expect(rangeOf([1870.1, 1990.4])).toBe("da 1.870 € a 1.990 €");
  });

  test("moves the same salary to the other country", () => {
    const model = load(italian, special);
    const { changed, months, own, profile, unchanged } = plan(model, { country: "it" });
    expect(changed).toBe(true);
    expect(own.country).toBe("es");
    expect(profile).toMatchObject({ country: "it", ral: 72_000, fund: { rate: 0 } });
    expect(unchanged).toEqual(plan(model).months);
    expect(months.map((slip) => slip.key)).toEqual(unchanged.map((slip) => slip.key));
    expect(new Set(months.map((slip) => slip.country))).toEqual(new Set(["it"]));
    expect(plan(model, { country: "es" }).changed).toBe(false);
  });

  test("moves the job to the other country at the same cost for the company", () => {
    const model = load(italian, special);
    const cost = (changes: Partial<Model["plan"]>) => costTotal(plan(model, changes).months);
    const today = cost({});
    expect(today).toBe(round((6060 + contributions(6060, 2027, "employer")) * 12));
    expect(plan(model, { country: "it" }).profile.ral).toBe(72_000);
    expect(cost({ country: "it" })).toBeGreaterThan(today);
    const equal = { country: "it", keeps: "cost" } as const;
    expect(Math.abs(cost(equal) - today)).toBeLessThan(1);
    // The company adds to the pension fund, so there is less left for the salary.
    const fund = { ...equal, fundRate: "1" };
    expect(Math.abs(cost(fund) - today)).toBeLessThan(1);
    const { ral } = plan(model, equal).profile;
    expect(ral).toBeLessThan(72_000);
    expect(plan(model, fund).profile.ral).toBeLessThan(ral);
    // At home it's today's job.
    expect(plan(model, { keeps: "cost" }).changed).toBe(false);
  });

  test("moves the job to the other country with the same net", () => {
    const model = load(italian, special);
    const net = (changes: Partial<Model["plan"]>) => netTotal(plan(model, changes).months);
    const today = net({});
    const equal = { country: "it", keeps: "net" } as const;
    // The same salary gives less there, so it takes a higher one.
    expect(net({ country: "it" })).toBeLessThan(today);
    expect(plan(model, equal).profile.ral).toBeGreaterThan(72_000);
    expect(net(equal)).toBeGreaterThanOrEqual(today);
    expect(net(equal) - today).toBeLessThan(1);
    expect(plan(model, equal).wrong.reach).toBe(false);
    // A net that is typed is asked of the other country too.
    const asked = plan(model, { country: "it", net: "3.000" });
    expect(netTotal(asked.months) / asked.months.length).toBeGreaterThanOrEqual(3000);
    expect(netTotal(asked.months) / asked.months.length).toBeLessThan(3000.1);
    // At home it's today's job.
    expect(plan(model, { keeps: "net" }).changed).toBe(false);
  });

  test("says where the other country's salary comes from, and only what is true", () => {
    const model = load(italian, special);
    const note = (changes: Partial<Model["plan"]>) => {
      const there = { country: "it", ...changes } as const;
      return salaryNote({ ...model.plan, ...there }, plan(model, there).wrong);
    };
    expect(note({})).toBe("La RAL resta quella di oggi");
    expect(note({ ral: "50.000" })).toBe("La RAL è quella che hai scritto");
    expect(note({ keeps: "cost" })).toBe("L'azienda spende come oggi, la RAL cambia");
    // A salary found for a net can give more than it.
    expect(note({ keeps: "net" })).toBe("La RAL cambia, per dare almeno il netto di oggi");
    expect(note({ net: "3.000" })).toBe("La RAL è quella che dà almeno il netto che hai scritto");
    // What makes no sense, or no salary gives, changes nothing.
    for (const typed of [{ net: "900.000" }, { net: "tanto" }, { ral: "tanto" }]) {
      expect(note(typed)).toBe("La RAL resta quella di oggi");
      expect(plan(model, { country: "it", ...typed }).profile.ral).toBe(72_000);
    }
  });

  test("gives the other country's surtaxes as if they had always been there", () => {
    const { months } = plan(load(special), { country: "it", town: "MILANO;MI" });
    const income = months.at(-1)?.taxable ?? 0;
    const milano = placeById("MILANO;MI");
    if (milano === undefined) throw new Error("no such town");
    expect(-sum(months.map((slip) => total(slip, "local")))).toBeCloseTo(
      milano.regional(income) + milano.municipal(income),
      0,
    );
  });

  test("doesn't take another country's salary for this one's", () => {
    const partial = spanish({
      month: "Noviembre 2026",
      lines: [spanishPay("500 00", "15 00"), pagaExtra],
      net: "600,00",
    });
    const model = load(italian, partial);
    expect(State.planned(model)).toBeUndefined();
    expect(State.stepMonth(model, 1).ahead).toBeNull();
  });

  test("starts only from the payslips of its country", () => {
    const december = simple("Dicembre 2026");
    expect(plan(load(simpleSpanish("Noviembre 2026"), december)).months).toEqual(
      plan(load(december)).months,
    );
  });
});
