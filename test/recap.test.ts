import { describe, expect, test } from "bun:test";
import { read } from "../src/domain/Analysis.ts";
import { brief, briefOf } from "../src/domain/Brief.ts";
import { fromTo } from "../src/domain/Format.ts";
import type { Document } from "../src/domain/Pdf.ts";
import type { Employer, Payslip } from "../src/domain/Payslip.ts";
import { recap } from "../src/domain/Recap.ts";
import { irpef, irpf, pagaExtra, pay, simple, spanish, spanishPay, zucchetti } from "./fixtures.ts";

const slipsOf = (...documents: ReadonlyArray<Document>) => read(documents, []).payslips;

const FIRST: Employer = { id: "1", name: "Prima" };
const SECOND: Employer = { id: "2", name: "Seconda" };
const [base] = slipsOf(simple("Gennaio 2026")) as [Payslip];

/** A payslip like January's, of 1.000 € with 800 € of net, in another month. */
const at = (key: string, changes: Partial<Payslip> = {}): Payslip => {
  const [year = 0, month = 0] = key.split("-").map(Number);
  return { ...base, key, year, month, employer: FIRST, ...changes };
};

describe("a year in a few lines", () => {
  const bonus = (amount: string, at: "pay" | "deduction") => ({
    code: "Z50000",
    label: "Tratt. integrativo L.21/2020",
    amount,
    at,
  });
  const lines = (short: ReturnType<typeof brief>["added"]) =>
    short.map(({ amount, count, name }) => [name, amount, count]);

  test("adds up like its months, and what one of them takes back cancels out", () => {
    const [january, february] = slipsOf(
      zucchetti({
        month: "Gennaio 2026",
        lines: [pay("1.000,00"), bonus("100,00", "pay"), irpef("200,00")],
        net: "900,00",
      }),
      zucchetti({
        month: "Febbraio 2026",
        lines: [pay("1.000,00"), bonus("40,00", "deduction"), irpef("200,00")],
        net: "760,00",
      }),
    ) as [Payslip, Payslip];
    expect([january.reconciles, february.reconciles]).toEqual([true, true]);
    // By itself, February gives a bonus back.
    expect(lines(brief(february).taken)[0]).toEqual(["Bonus restituito", -40, 1]);

    const year = briefOf([january, february]);
    expect(lines(year.added)).toEqual([
      ["Stipendio", 2000, 2],
      ["Bonus fiscali", 60, 2],
    ]);
    expect(lines(year.taken)).toEqual([["IRPEF", -400, 2]]);
    expect(year).toMatchObject({ start: 2060, net: 1660, count: 6, cancelled: [] });
    // One payslip is a year of one.
    expect(briefOf([january])).toEqual(brief(january));
  });

  test("keeps two countries' lines apart, and adds up the ones they share", () => {
    const december = spanish({
      month: "Diciembre 2026",
      lines: [
        spanishPay("1000 00"),
        pagaExtra,
        { label: "Cotización Desempleo(1.55%)", amount: "15,50", at: "deduction" },
        irpf("200,00", "18.18"),
      ],
      net: "884,50",
    });
    const year = briefOf(slipsOf(simple("Novembre 2026"), december));
    expect(lines(year.added)).toEqual([
      ["Stipendio", 2000, 2],
      ["Paghe extra", 100, 1],
    ]);
    // In the order of a payslip, whatever the country.
    expect(lines(year.taken)).toEqual([
      ["Contributi alla Seguridad Social", -15.5, 1],
      ["IRPEF", -200, 1],
      ["IRPF", -200, 1],
    ]);
    expect(year).toMatchObject({ start: 2100, net: 1684.5 });
  });
});

describe("a year's recap", () => {
  test("is compared with the same months of the year before, if it has them all", () => {
    const all = [
      at("2025-01"),
      at("2025-02"),
      at("2025-03", { net: 500 }),
      at("2026-01"),
      at("2026-02", { net: 900 }),
    ];
    expect(recap(all, 2026)).toMatchObject({
      months: 2,
      net: 1700,
      gross: 2000,
      taxes: 400,
      // Without March.
      before: { net: 1600, gross: 2000, taxes: 400 },
    });
    expect(recap(all, 2025)).toMatchObject({ months: 3, net: 2100, before: undefined });
    const [january, , ...others] = all;
    expect(recap([january as Payslip, ...others], 2026)?.before).toBeUndefined();
    expect(recap(all, 2027)).toBeUndefined();
  });

  test("finds the months with the lowest and the highest net", () => {
    const second = { ...at("2026-03", { employer: SECOND, net: 900 }), key: "2026-03-2" };
    const year = [at("2026-01"), at("2026-02", { net: 300 }), at("2026-03"), second];
    expect(recap(year, 2026)?.range).toEqual([
      { year: 2026, month: 2, net: 300, payslips: 1 },
      // Both of March's payslips.
      { year: 2026, month: 3, net: 1700, payslips: 2 },
    ]);
    expect(recap([at("2026-01"), at("2026-02")], 2026)?.range).toBeUndefined();
  });

  test("tells what happened", () => {
    const fund = (rate: number) => ({ name: "Fon.Te.", rate, employerRate: null, tfrRate: null });
    const tfr = {
      code: "",
      label: "Liquidazione TFR",
      category: "tfr",
      amount: 500,
      page: 0,
      y: 0,
    };
    const abroad = { employer: SECOND, country: "es", fund: null } as const;
    const story = [
      at("2025-12"),
      at("2026-01", { fund: fund(1) }),
      // Too little to be a raise.
      at("2026-02", { fund: fund(8), ral: 14_050 }),
      at("2026-03", { fund: fund(8), ral: 20_000 }),
      at("2026-04", {
        fund: fund(8),
        ral: 20_000,
        ended: true,
        items: [...base.items, tfr as Payslip["items"][number]],
      }),
      // A month that isn't whole doesn't tell the salary.
      { ...at("2026-04", { ...abroad, ral: null }), key: "2026-04-2" },
      at("2026-05", { ...abroad, ral: 30_000 }),
      at("2026-06", { ...abroad, ral: 30_000 }),
    ];
    const told = (payslips: ReadonlyArray<Payslip>, year: number) =>
      recap(payslips, year)?.moments.map(({ slip, text }) => [slip.key, text]);
    expect(told(story, 2026)).toEqual([
      ["2026-01", "Sono iniziati i versamenti a Fon.Te."],
      ["2026-02", "La tua quota a Fon.Te. è passata dall'1% all'8%."],
      ["2026-03", "La RAL è passata da 14.050 € a 20.000 €."],
      [
        "2026-04",
        "È finito il lavoro con Prima. L'ultima busta paga ha liquidato 500,00 € lordi di TFR.",
      ],
      ["2026-04-2", "Hai iniziato a lavorare per Seconda, in Spagna."],
      ["2026-05", "Con Seconda la RAL è di 30.000 €: con Prima era di 20.000 €."],
    ]);
    // The first payslip of all doesn't say when its job began.
    expect(told(story, 2025)).toEqual([]);

    // A fund can come with a new job, unless the one before had a fund too.
    const funded = at("2026-02", { employer: SECOND, fund: fund(2) });
    const job =
      "Hai iniziato a lavorare per Seconda, con una RAL di 14.000 €: con Prima era di 14.000 €.";
    expect(told([at("2026-01"), funded], 2026)).toEqual([
      ["2026-02", job],
      ["2026-02", "Sono iniziati i versamenti a Fon.Te."],
    ]);
    expect(told([at("2026-01", { fund: fund(1) }), funded], 2026)).toEqual([["2026-02", job]]);

    const unnamed = (id: string) => ({ employer: { id, name: null } });
    const jobs = [at("2026-01", unnamed("1")), at("2026-02", { ...unnamed("2"), ral: 20_000 })];
    expect(told(jobs, 2026)).toEqual([
      ["2026-02", "Hai iniziato un nuovo lavoro, con una RAL di 20.000 €: prima era di 14.000 €."],
    ]);
  });
});

test("numbers take the article that they have in Italian", () => {
  expect(fromTo("5,45%", "10%")).toBe("dal 5,45% al 10%");
  expect(fromTo("1%", "8%")).toBe("dall'1% all'8%");
  expect(fromTo("11%", "1,5%")).toBe("dall'11% all'1,5%");
  expect(fromTo("0,5%", "100%")).toBe("dallo 0,5% al 100%");
  // "Diciotto" and "mille" don't start with a vowel, "ottanta" and "undicimila" do.
  expect(fromTo("18%", "1.000")).toBe("dal 18% al 1.000");
  expect(fromTo("80", "11.000")).toBe("dall'80 all'11.000");
});
