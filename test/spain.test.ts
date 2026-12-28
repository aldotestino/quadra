import { describe, expect, test } from "bun:test";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { compare, read, years } from "../src/domain/Analysis.ts";
import { brief } from "../src/domain/Brief.ts";
import { parse } from "../src/domain/Parse.ts";
import type { Payslip } from "../src/domain/Payslip.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { irpf, pagaExtra, simple, simpleSpanish, spanish, spanishPay } from "./fixtures.ts";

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
      taken: [{ name: "Contributi" }, { name: "IRPF" }],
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

describe("forecast", () => {
  const load = (documents: ReadonlyArray<Document>): Model =>
    State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error: null });

  test("never applies Italian taxes to a Spanish salary", () => {
    const model = load([simple("Ottobre 2026"), simpleSpanish("Noviembre 2026")]);
    expect(State.planned(model)).toBeUndefined();
    expect(State.stepMonth({ ...model, view: "forecast" }, 1).ahead).toBeNull();
  });

  test("starts only from the Italian payslips", () => {
    const italian = simple("Dicembre 2026");
    const both = State.planned(load([simpleSpanish("Noviembre 2026"), italian]));
    expect(both?.months).toEqual(State.planned(load([italian]))?.months ?? []);
    expect(both?.months).toHaveLength(12);
  });
});
