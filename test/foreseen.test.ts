import { describe, expect, test } from "bun:test";
import { read, total } from "../src/domain/Analysis.ts";
import type { Expected } from "../src/domain/Expected.ts";
import { forecast, profileOf } from "../src/domain/Forecast.ts";
import { against, foreseen, surprise } from "../src/domain/Foreseen.ts";
import { type Category, type Payslip, sum } from "../src/domain/Payslip.ts";
import { simple, simpleSpanish } from "./fixtures.ts";

const OLD = "01234567890 \nVecchia S.P.A.";
const NEW = "09876543210 \nNuova S.P.A.";
const job = (month: string, employer: string) =>
  simple(month, `${month} ${employer}`, `${month} ${employer}.pdf`, employer);

/** What to expect of the last payslip, from the others. */
const lastOf = (...documents: Parameters<typeof read>[0]) => {
  const { payslips } = read(documents, []);
  return foreseen(payslips, payslips.at(-1) as Payslip);
};

/** An expected payslip, as it arrives: with other amounts, and its own salary. */
const arrived = (
  slip: Expected,
  amounts: Partial<Record<Category, number>>,
  known: Partial<Payslip> = {},
): Payslip => {
  const items = [
    ...slip.items.filter(({ category }) => amounts[category] === undefined),
    ...Object.entries(amounts).map(([category, amount]) => ({
      code: "",
      label: category,
      category: category as Category,
      amount,
      page: 0,
      y: 0,
    })),
  ];
  const net = sum(
    items.filter(({ category }) => !category.startsWith("memo")).map(({ amount }) => amount),
  );
  return { ...slip, items, net, computedNet: net, ...known };
};

describe("what to expect of a payslip", () => {
  test("comes from the ones before it", () => {
    expect(lastOf(simple("Novembre 2026"), simple("Dicembre 2026"))?.key).toBe("2026-12");
    expect(lastOf(simple("Dicembre 2026"), simple("Gennaio 2027"))?.key).toBe("2027-01");
    expect(lastOf(simpleSpanish("Noviembre 2026"), simpleSpanish("Diciembre 2026"))).toMatchObject({
      country: "es",
      key: "2026-12",
    });
  });

  test("isn't there when they can't tell", () => {
    expect(lastOf(simple("Dicembre 2026"))).toBeUndefined();
    // A month is missing.
    expect(lastOf(simple("Ottobre 2026"), simple("Dicembre 2026"))).toBeUndefined();
    // Another job, here or abroad.
    expect(lastOf(job("Novembre 2026", OLD), job("Dicembre 2026", NEW))).toBeUndefined();
    expect(lastOf(simple("Novembre 2026"), simpleSpanish("Diciembre 2026"))).toBeUndefined();
    // Its year had other rules.
    expect(lastOf(simple("Novembre 2025"), simple("Dicembre 2025"))).toBeUndefined();
    expect(lastOf(simple("Dicembre 2025"), simple("Gennaio 2026"))).toBeDefined();
  });

  test("isn't there when a payslip's lines don't add up", () => {
    const { payslips } = read(
      ["Ottobre", "Novembre"].map((month) => simple(`${month} 2026`)),
      [],
    );
    const [first, second] = payslips as [Payslip, Payslip];
    const wrong = (slip: Payslip) => ({ ...slip, net: 500, reconciles: false });
    expect(against([first, second], second)).toBeDefined();
    expect(against([first, wrong(second)], wrong(second))).toBeUndefined();
    expect(against([wrong(first), second], second)).toBeUndefined();
  });

  test("follows each employer in a month with two payslips", () => {
    const { payslips } = read(
      [
        job("Ottobre 2026", OLD),
        job("Novembre 2026", OLD),
        job("Novembre 2026", NEW),
        job("Dicembre 2026", OLD),
        job("Dicembre 2026", NEW),
      ],
      [],
    );
    const found = payslips.map((slip) => [slip.key, foreseen(payslips, slip)?.key]);
    expect(found).toEqual([
      ["2026-10", undefined],
      ["2026-11", "2026-11"],
      ["2026-11-2", undefined],
      ["2026-12", "2026-12"],
      ["2026-12-2", "2026-12"],
    ]);
  });
});

describe("a payslip against what was expected", () => {
  const expected = lastOf(simple("Novembre 2026"), simple("Dicembre 2026")) as Expected;
  const amountOf = (category: Category) => total(expected, category);

  test("has nothing to say when every line is close", () => {
    expect(surprise(expected, arrived(expected, {}))).toMatchObject({
      effect: 0,
      changes: [],
      rest: 0,
      notes: [],
    });
    const close = arrived(expected, { irpef: amountOf("irpef") - 4.99 });
    expect(surprise(expected, close)).toMatchObject({ changes: [], effect: -4.99, rest: -4.99 });
  });

  test("lists what differs, and still adds up to the cent", () => {
    const slip = arrived(
      expected,
      {
        pay: amountOf("pay") + 100,
        social: amountOf("social") - 9.5,
        irpef: amountOf("irpef") - 20,
        local: -3.21,
        expenses: 50,
      },
      { ral: (expected.ral ?? 0) + 1400 },
    );
    const { changes, effect, notes, rest } = surprise(expected, slip);
    expect(changes.map(({ category, effect }) => [category, effect])).toEqual([
      ["pay", 100],
      ["expenses", 50],
      ["social", -9.5],
      ["irpef", -20],
    ]);
    expect(rest).toBe(-3.21);
    expect(effect).toBe(117.29);
    expect(notes).toEqual([
      expect.stringContaining("La RAL è passata da 14.000 € a 15.400 €."),
      expect.stringMatching(/^Contributi.*, IRPEF\. Si calcolano sul lordo/),
      expect.stringMatching(/^Rimborsi spese.*Non si possono sapere prima/),
    ]);
  });

  test("doesn't blame the salary for a tax that moved the other way", () => {
    const slip = arrived(expected, {
      pay: amountOf("pay") + 100,
      irpef: amountOf("irpef") + 30,
      bonus: -40,
    });
    expect(surprise(expected, slip).notes).toEqual([expect.stringContaining("Ne restituisci")]);
  });

  test("doesn't blame the salary for more than it can explain", () => {
    const blamed = (holiday: number, category: "social" | "irpef", more: number, pay = 0) =>
      surprise(
        expected,
        arrived(expected, {
          pay: amountOf("pay") + pay,
          holiday,
          [category]: amountOf(category) - more,
        }),
      ).notes.some((note) => note.includes("Si calcolano sul lordo"));
    expect(blamed(200, "irpef", 80)).toBe(true);
    expect(blamed(5, "irpef", 200)).toBe(false);
    expect(blamed(200, "social", 20)).toBe(true);
    expect(blamed(200, "social", 80)).toBe(false);
    // The gross counts even what is too small for a line.
    expect(blamed(100, "irpef", 49)).toBe(true);
    expect(blamed(100, "irpef", 49, -4)).toBe(false);
  });

  test("says when the rules may be old", () => {
    const next = lastOf(simple("Dicembre 2027"), simple("Gennaio 2028")) as Expected;
    // Not "the rules of 2027": the bracket that the law gives to 2027 alone is over.
    const old =
      "La previsione conosce le regole fino al 2027. Quelle del 2028 possono spiegare una parte della differenza.";
    expect(surprise(next, arrived(next, { irpef: -500 })).notes).toEqual([old]);
    expect(surprise(next, arrived(next, {})).notes).toEqual([]);
    // Italy's for 2027 are there, and final.
    const known = lastOf(simple("Dicembre 2026"), simple("Gennaio 2027")) as Expected;
    expect(surprise(known, arrived(known, { irpef: -500 })).notes).toEqual([]);
    // Spain's are there, from a draft.
    const spanish = (...months: ReadonlyArray<string>) => {
      const found = lastOf(...months.map((month) => simpleSpanish(month)));
      if (found === undefined) throw new Error("no forecast");
      return surprise(found, arrived(found, { irpef: -500 })).notes;
    };
    expect(spanish("Diciembre 2026", "Enero 2027")).toEqual([expect.stringContaining("bozza")]);
    expect(spanish("Noviembre 2026", "Diciembre 2026")).toEqual([]);
  });

  test("says when a difference isn't new", () => {
    /** The notes on the last month, when each one differs by this much from the expected. */
    const notesAfter = (...months: ReadonlyArray<Partial<Record<Category, number>>>) => {
      let payslips = read([simple("Agosto 2026")], []).payslips;
      for (const differences of months) {
        const profile = profileOf(payslips);
        const next = profile && forecast(payslips, profile, 1)[0];
        if (next === undefined) throw new Error("no forecast");
        const amounts = Object.entries(differences).map(([category, difference]) => [
          category,
          total(next, category as Category) + difference,
        ]);
        payslips = [...payslips, arrived(next, Object.fromEntries(amounts))];
      }
      return against(payslips, payslips.at(-1) as Payslip)?.notes;
    };
    const known = expect.stringMatching(/^IRPEF\. Il mese prima la differenza era quasi uguale/);
    const unknowable = expect.stringContaining("sapere prima");
    expect(notesAfter({ irpef: -70 })).toEqual([]);
    expect(notesAfter({ irpef: -70 }, { irpef: -72 })).toEqual([known]);
    expect(notesAfter({ irpef: -70 }, { irpef: -90 })).toEqual([]);
    // Too small to have been there the month before.
    expect(notesAfter({ irpef: -4 }, { irpef: -6 })).toEqual([]);
    // One reason is enough.
    expect(notesAfter({ tax730: 100 }, { tax730: 100 })).toEqual([unknowable]);
    // It isn't this month's holiday pay, then.
    const notes = notesAfter({ irpef: -70 }, { irpef: -72, holiday: 200 });
    expect(notes).toHaveLength(2);
    expect(notes).toEqual(expect.arrayContaining([known, unknowable]));
  });
});
