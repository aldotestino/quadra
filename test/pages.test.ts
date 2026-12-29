import { describe, expect, test } from "bun:test";
import { reconciled } from "../src/app/Header.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import type { Payslip } from "../src/domain/Payslip.ts";
import { labelsOf, namedOf, saysOf } from "./drawn.ts";
import { fonte, irpef, pay, simple, zucchetti } from "./fixtures.ts";

type Documents = Parameters<typeof State.loaded>[1]["documents"];
const read = (documents: Documents) =>
  State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error: null });

describe("how many payslips add up", () => {
  test("is said of one as of one", () => {
    expect(reconciled(1, 1)).toBe("1 busta paga su 1 torna al centesimo");
    expect(reconciled(1, 3)).toBe("1 busta paga su 3 torna al centesimo");
    expect(reconciled(0, 1)).toBe("0 buste paga su 1 tornano al centesimo");
    expect(reconciled(13, 13)).toBe("13 buste paga su 13 tornano al centesimo");
  });

  test("is on the overview and on each year's page", () => {
    expect(saysOf(read([simple("Dicembre 2025")]))).toContain(
      "1 busta paga su 1 torna al centesimo",
    );
    const years = read([simple("Dicembre 2025"), simple("Gennaio 2026"), simple("Febbraio 2026")]);
    expect(saysOf(years)).toContain("3 buste paga su 3 tornano al centesimo");
    // A year can have one payslip in a folder that has more.
    expect(saysOf(State.showYear(years, 2025))).toContain("1 busta paga su 1 torna al centesimo");
    expect(saysOf(State.showYear(years, 2026))).toContain("2 buste paga su 2 tornano al centesimo");
  });
});

describe("the amounts over the overview's chart", () => {
  /** Each amount by its name, as it is read aloud: `Netto, 800,00 € in tutto`. */
  const amounts = (model: Model) =>
    Object.fromEntries(
      labelsOf(model).flatMap((label) => {
        const [, name, amount] = /^(.+), (−?[\d.]+,\d\d) € in tutto$/.exec(label) ?? [];
        return name === undefined || amount === undefined
          ? []
          : [[name, Number(amount.replace(/\./g, "").replace(",", ".").replace("−", "-"))]];
      }),
    );
  const loaded = read([simple("Gennaio 2026"), simple("Febbraio 2026")]);
  const [january, february] = loaded.payslips as [Payslip, Payslip];
  const [line] = january.items as [Payslip["items"][number]];
  /** February with something more, which the net has too. */
  const withMore = (...more: ReadonlyArray<readonly [category: string, amount: number]>) => {
    const added = more.map(([category, amount]) => ({ ...line, category, amount }));
    const net = 800 + more.reduce((all, [, amount]) => all + amount, 0);
    const richer = { ...february, items: [...february.items, ...added], net, computedNet: net };
    return { ...loaded, payslips: [january, richer as Payslip] };
  };

  test("start with what the others add up to", () => {
    expect(amounts(loaded)).toEqual({
      "Netto e trattenute": 2000,
      Netto: 1600,
      IRPEF: 400,
      "Tasse in tutto": 400,
    });
    // A bonus, a refund and TFR paid out aren't gross pay, and they are in the net.
    const richer = withMore(
      ["bonus", 100],
      ["expenses", 30.5],
      ["tfr", 250],
      ["social", -90],
      ["fund", -40],
    );
    const { "Netto e trattenute": whole, "Tasse in tutto": taxes, ...parts } = amounts(richer);
    expect(parts).toEqual({ Netto: 1850.5, Contributi: 90, IRPEF: 400 });
    // The pension fund is among them, and isn't a button: it is savings, not a tax to follow.
    const said = saysOf(richer);
    expect(said[said.indexOf("Fondo pensione") + 1]).toBe("40 €");
    expect(whole).toBe(1850.5 + 90 + 400 + 40);
    // The gross pay is 2.000 €: what came with it is the rest.
    expect(whole).toBe(2000 + 100 + 30.5 + 250);
    expect(taxes).toBe(490);
  });

  test("count a tax that gives money back as less tax", () => {
    // A 730 refund of 50 €: the net has it, and it isn't counted twice.
    const refunded = withMore(["tax730", 50]);
    expect(amounts(refunded)).toEqual({
      "Netto e trattenute": 2000,
      Netto: 1650,
      IRPEF: 400,
      "730": -50,
      "Tasse in tutto": 350,
    });
    // A column of the chart is another sum, which it calls "Totale": the refund is money
    // that came in, so February is 850 € of net and 200 € of tax. The two don't share a name.
    const columns = labelsOf(refunded).flatMap((label) => /Totale: (.+)$/.exec(label)?.[1] ?? []);
    expect(columns).toEqual(["1.000,00 €", "1.050,00 €"]);
    expect(Object.keys(amounts(refunded))).not.toContain("Totale");
  });
});

describe("a forecast for no salary", () => {
  const months = ["Ottobre", "Novembre", "Dicembre"].map((month) => `${month} 2026`);
  const loaded = State.visit(
    read(
      months.map((month) =>
        zucchetti({
          month,
          lines: [pay("2.357,91"), irpef("446,80"), fonte("123,45", "10,00")],
          net: "1.787,66",
        }),
      ),
    ),
    "forecast",
  );
  const said = (model: Model) => [...saysOf(model), ...labelsOf(model)];

  test("has what is taken, without shares of nothing", () => {
    for (const typed of [{ ral: "0" }, { cost: "0" }, { cost: "1" }]) {
      const zero = State.salaryFrom(loaded, typed);
      expect(State.planned(zero)?.profile.ral).toBe(0);
      const odd = said(zero).filter((text) => /Infinity|NaN/.test(text));
      expect(odd).toEqual([]);
      // What is taken whatever the salary is still there, with its amount.
      expect(said(zero).some((text) => /^Contributi[^:]*: [\d.,]+ €\. /.test(text))).toBe(true);
    }
  });

  test("keeps the shares of a salary that is there", () => {
    expect(said(loaded).some((text) => /^Netto: [\d.,]+ €, [\d,]+%\. /.test(text))).toBe(true);
  });
});

describe("the comparison of two payslips", () => {
  const OLD = "01234567890 \nVecchia Ingegneria Informatica S.R.L.";
  const NEW = "09876543210 \nNUOVA ITALIA S.P.A.";
  const from = (employer: string, month: string) =>
    simple(month, `${employer.slice(13, 18)} ${month}`, `${month}.pdf`, employer);
  const moved = read([
    from(OLD, "Ottobre 2025"),
    from(OLD, "Novembre 2025"),
    from(NEW, "Novembre 2025"),
    from(NEW, "Dicembre 2025"),
  ]);
  const ends = (model: Model) => [...namedOf(model, "from"), ...namedOf(model, "to")];

  test("gives a long employer's name the room it needs, to both rows alike", () => {
    // The two payslips of November, one for each employer.
    const shared = ends(State.visit(State.select(moved, "2025-11-2"), "changes"));
    expect(shared.map(({ shows }) => shows[0])).toEqual([
      "Netto di novembre (Vecchia Ingegneria Informatica)",
      "Netto di novembre (Nuova Italia)",
    ]);
    // As wide as it gets: the bars of every row still start at the same place.
    expect(shared.map(({ width }) => width)).toEqual([340, 340]);
    // Months alone keep the room they had.
    const alone = ends(State.visit(State.select(moved, "2025-12"), "changes"));
    expect(alone.map(({ shows }) => shows[0])).toEqual([
      "Netto di novembre (Nuova Italia)",
      "Netto di dicembre",
    ]);
    expect(alone.map(({ width }) => width)).toEqual([234, 234]);
    const plain = read([simple("Gennaio 2026"), simple("Febbraio 2026")]);
    expect(ends(State.visit(plain, "changes")).map(({ width }) => width)).toEqual([232, 232]);
  });

  test("has one row for each payslip, even with the same name", () => {
    // Nothing in the window asks for it, and it still has to be drawn.
    const same = {
      ...State.visit(State.select(moved, "2025-12"), "changes"),
      compareWith: "2025-12",
    };
    expect(namedOf(same, "from")).toHaveLength(1);
    expect(namedOf(same, "to")).toHaveLength(1);
  });
});
