import { describe, expect, test } from "bun:test";
import {
  compare,
  fundYear,
  type Measure,
  type Pace,
  read,
  rowsOf,
  trend,
  years,
} from "../src/domain/Analysis.ts";
import {
  days,
  euro,
  euroSigned,
  hours,
  inMonth,
  number,
  withHidden,
} from "../src/domain/Format.ts";
import { plan } from "../src/domain/Import.ts";
import { parse } from "../src/domain/Parse.ts";
import type { Payslip } from "../src/domain/Payslip.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { fonte, irpef, pay, simple, teamsystem, zucchetti } from "./fixtures.ts";

const slipOf = (document: Document): Payslip => {
  const slip = parse(document);
  if (slip === undefined) throw new Error("not a payslip");
  return slip;
};

describe("format", () => {
  test("writes Italian amounts", () => {
    expect(euro(1234567.5)).toBe("1.234.567,50 €");
    expect(euro(-0.001)).toBe("0,00 €");
    expect(euroSigned(-12.3)).toBe("−12,30 €");
    expect(euroSigned(12.3)).toBe("+12,30 €");
    expect(number(13.5)).toBe("13,5");
    expect(number(100, 0)).toBe("100");
  });

  test("uses `ad` before a vowel", () => {
    expect(inMonth({ month: 8, year: 2026 })).toBe("ad agosto 2026");
    expect(inMonth({ month: 9, year: 2026 })).toBe("a settembre 2026");
  });

  test("counts one hour and one day in the singular", () => {
    expect([0, 1, 2, 151].map(hours)).toEqual(["0 ore", "1 ora", "2 ore", "151 ore"]);
    // By the number as it is written: 1,4 hours are written as one.
    expect([0.4, 0.6, 1.4, 1.5].map(hours)).toEqual(["0 ore", "1 ora", "1 ora", "2 ore"]);
    expect([0, 1, 1.04, 1.6, 21.6].map(days)).toEqual([
      "0 giorni",
      "1 giorno",
      "1 giorno",
      "1,6 giorni",
      "21,6 giorni",
    ]);
    // Hidden, neither says how many.
    expect(withHidden(true, () => [hours(1), days(1)])).toEqual(["••• ore", "••• giorni"]);
  });
});

describe("parse", () => {
  test("reads a Zucchetti payslip", () => {
    const slip = slipOf(
      zucchetti({
        month: "Gennaio 2027",
        lines: [
          pay("1.000,00"),
          fonte("54,50", "5,45000"),
          irpef("200,00"),
          { code: "F02000", label: "Imponibile IRPEF", amount: "945,50", at: "info" },
          { code: "Z20000", label: "FONTE C/Ditta", amount: "( 15,50 )", at: "pay" },
        ],
        net: "745,50",
      }),
    );
    expect(slip).toMatchObject({
      key: "2027-01",
      net: 745.5,
      reconciles: true,
      fund: { name: "Fon.Te.", rate: 5.45, employerRate: null, tfrRate: null },
      ral: 14_000,
      unknown: [],
    });
    expect(slip.items.map((item) => [item.category, item.amount])).toEqual([
      ["pay", 1000],
      ["fund", -54.5],
      ["irpef", -200],
      ["memoEmployer", 15.5],
    ]);
  });

  test("reads a Teamsystem payslip, whose columns are the other way round", () => {
    const slip = slipOf(
      teamsystem({
        month: "Luglio 2025",
        lines: [
          { code: "0001", label: "LAVORO ORDINARIO", amount: "1.000,00", at: "pay" },
          { code: "9001", label: "CONTRIBUTI INPS", amount: "91,90", at: "deduction" },
        ],
        net: "908,10",
      }),
    );
    expect(slip).toMatchObject({ key: "2025-07", net: 908.1, reconciles: true });
  });

  test("counts an unknown line and reports it", () => {
    const line = {
      code: "Z99999",
      label: "Premio misterioso",
      amount: "50,00",
      at: "pay",
    } as const;
    const document = zucchetti({
      month: "Marzo 2027",
      lines: [pay("1.000,00"), line],
      net: "1.050,00",
    });
    expect(slipOf(document)).toMatchObject({
      reconciles: true,
      unknown: ["Z99999 Premio misterioso"],
    });
    expect(read([document], []).problems).toHaveLength(1);
  });

  test("notices when the lines don't add up to the printed net", () => {
    const document = zucchetti({ month: "Marzo 2027", lines: [pay("1.000,00")], net: "900,00" });
    expect(slipOf(document).reconciles).toBe(false);
    expect(read([document], []).problems[0]).toContain("non sono affidabili");
  });

  test("ignores a PDF that isn't a payslip", () => {
    expect(parse({ ...simple("Marzo 2027"), text: "Bolletta della luce" })).toBeUndefined();
  });
});

describe("analysis", () => {
  test("orders months and reports gaps, duplicates and unreadable files", () => {
    const library = read(
      [simple("Aprile 2027"), simple("Gennaio 2027"), simple("Gennaio 2027", "x", "copia.pdf")],
      ["rotto.pdf"],
    );
    expect(library.payslips.map((slip) => slip.key)).toEqual(["2027-01", "2027-04"]);
    expect(library.problems).toEqual([
      "rotto.pdf: non è un PDF leggibile.",
      "copia.pdf: stesso mese di cedolino.pdf, quindi è stato ignorato.",
      "Mancano buste paga tra gennaio 2027 e aprile 2027.",
    ]);
  });

  test("lists what to check with its payslip, and the PDFs left out for one reason together", () => {
    const bill = (file: string): Document => ({
      ...simple("Marzo 2027", file, file),
      text: "Bolletta della luce",
    });
    const copy = (file: string) => simple("Gennaio 2027", file, file);
    const { checks, problems } = read(
      [
        simple("Gennaio 2027"),
        copy("copia.pdf"),
        bill("luce.pdf"),
        zucchetti({ month: "Marzo 2027", lines: [pay("1.000,00")], net: "900,00" }),
        bill("gas.pdf"),
      ],
      ["rotto.pdf"],
    );
    // The command line and the assistants go on getting one sentence for each.
    expect(problems).toEqual(checks.map(({ text }) => text));
    expect(problems).toHaveLength(6);
    const refused = "non è una busta paga che l'app sa leggere senza un plugin";
    expect(problems).toContain(`gas.pdf: ${refused}, quindi è stato ignorato.`);
    // What is wrong in the payslips comes first, then what isn't among them.
    expect(rowsOf(checks)).toEqual([
      { text: expect.stringContaining("Marzo 2027: la somma"), files: [], key: "2027-03" },
      { text: "Mancano buste paga tra gennaio 2027 e marzo 2027.", files: [], key: null },
      { text: "rotto.pdf: non è un PDF leggibile.", files: ["rotto.pdf"], key: null },
      {
        text: "copia.pdf: stesso mese di cedolino.pdf, quindi è stato ignorato.",
        files: ["copia.pdf"],
        key: null,
      },
      {
        text: "2 PDF ignorati: non sono buste paga che l'app sa leggere senza un plugin.",
        files: ["luce.pdf", "gas.pdf"],
        key: null,
      },
    ]);
    // One alone keeps its own sentence.
    expect(rowsOf(checks.filter(({ left }) => left?.file !== "gas.pdf")).at(-1)).toEqual({
      text: `luce.pdf: ${refused}, quindi è stato ignorato.`,
      files: ["luce.pdf"],
      key: null,
    });
    // Each reason has its own words for several.
    expect(rowsOf(read([], ["a.pdf", "b.pdf"]).checks)).toEqual([
      { text: "2 PDF ignorati: non sono PDF leggibili.", files: ["a.pdf", "b.pdf"], key: null },
    ]);
    const copies = read([simple("Gennaio 2027"), copy("una.pdf"), copy("due.pdf")], []);
    expect(rowsOf(copies.checks)).toEqual([
      {
        text: "2 PDF ignorati: sono dello stesso mese di cedolino.pdf.",
        files: ["una.pdf", "due.pdf"],
        key: null,
      },
    ]);
  });

  test("explains a change, and its steps add up", () => {
    const before = slipOf(
      zucchetti({
        month: "Dicembre 2026",
        lines: [pay("1.000,00"), fonte("100,00", "10,00000")],
        net: "900,00",
      }),
    );
    const after = slipOf(
      zucchetti({
        month: "Gennaio 2027",
        lines: [pay("1.000,00"), fonte("60,00", "6,00000")],
        net: "940,00",
      }),
    );
    const { changes, effect, reasons } = compare(before, after);
    expect(effect).toBe(40);
    expect(changes.reduce((total, change) => total + change.effect, 0)).toBe(effect);
    expect(reasons.map((reason) => reason.text)).toEqual([
      "100,00 € a dicembre 2026, 60,00 € a gennaio 2027. La tua quota è passata dal 10% al 6%.",
    ]);
  });

  test("doesn't count a fund without a limit towards the others'", () => {
    const month = (name: string, label: string) =>
      zucchetti({
        month: `${name} 2027`,
        lines: [pay("9.000,00"), { code: "Z20003", label, amount: "3.000,00", at: "deduction" }],
        net: "6.000,00",
      });
    const negri = month("Febbraio", "Contributo M.NEGRI c/dip");
    const alone = fundYear(read([negri, month("Marzo", "Contributo M.NEGRI")], []).payslips, 2027);
    expect(alone).toMatchObject({ fund: "Mario Negri", limit: null, over: null, paid: 6000 });
    const both = read([month("Gennaio", "Contributo FONTE"), negri], []).payslips;
    expect(fundYear(both, 2027)).toMatchObject({
      fund: null,
      limit: 5300,
      paid: 6000,
      counted: 3000,
      over: -2300,
    });
  });

  test("adds up a year and its pension fund's limit", () => {
    const big = zucchetti({
      month: "Gennaio 2027",
      lines: [pay("9.000,00"), fonte("5.400,00", "60,00000")],
      net: "3.600,00",
    });
    const { payslips } = read([big, simple("Febbraio 2027")], []);
    expect(fundYear(payslips, 2027)).toMatchObject({
      fund: "Fon.Te.",
      limit: 5300,
      paid: 5400,
      over: 100,
    });
    expect(years(payslips)).toMatchObject([{ year: 2027, months: 2, net: 4400 }]);
  });
});

test("follows the net and the taxes by month and in total", () => {
  const refund = zucchetti({
    month: "Gennaio 2027",
    lines: [pay("1.000,00"), { ...irpef("50,00"), at: "pay" }, fonte("100,00", "10,00000")],
    net: "950,00",
  });
  const { payslips } = read([simple("Novembre 2026"), simple("Dicembre 2026"), refund], []);
  const values = (measure: Measure, pace: Pace) =>
    trend(payslips, measure, pace).map(({ months, value }) => [months, value]);
  expect(values("net", "month")).toEqual([
    [1, 800],
    [1, 800],
    [1, 950],
  ]);
  expect(values("net", "total")).toEqual([
    [1, 800],
    [2, 1600],
    [3, 2550],
  ]);
  // A pension fund isn't a tax, and a refund lowers the total.
  expect(values("taxes", "month")).toEqual([
    [1, 200],
    [1, 200],
    [1, -50],
  ]);
  expect(values("irpef", "total").at(-1)).toEqual([3, 350]);
  expect(values("local", "total").at(-1)).toEqual([3, 0]);
});

test("plans which files to copy", () => {
  const { payslips } = read([simple("Gennaio 2027", "a", "vecchio nome.pdf")], []);
  const files = [
    simple("Gennaio 2027", "a"),
    simple("Gennaio 2027", "b", "corretto.pdf"),
    simple("Febbraio 2027"),
    simple("Febbraio 2027", "other", "doppio.pdf"),
    { ...simple("Marzo 2027"), text: "altro", file: "bolletta.pdf" },
  ];
  // The first file is identical to the one there; the second replaces it.
  expect(plan(payslips, { documents: files.slice(1), unreadable: ["rotto.pdf"] })).toEqual({
    copies: [{ key: "2027-02", from: "/tmp/cedolino.pdf", name: "2027-02.pdf" }],
    replacements: [{ key: "2027-01", from: "/tmp/corretto.pdf", name: "vecchio nome.pdf" }],
    notes: [
      { ok: false, text: "rotto.pdf: non è un PDF leggibile." },
      { ok: false, text: "doppio.pdf: stesso mese di cedolino.pdf, quindi è stato ignorato." },
      {
        ok: false,
        text: "bolletta.pdf: non è una busta paga che l'app sa leggere senza un plugin.",
      },
    ],
  });
  expect(plan(payslips, { documents: files.slice(0, 1), unreadable: [] })).toMatchObject({
    copies: [],
    replacements: [],
    notes: [{ ok: true, text: "Gennaio 2027 è già presente." }],
  });
});
