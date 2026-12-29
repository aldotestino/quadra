import { describe, expect, test } from "bun:test";
import { check } from "../src/cli/Plugins.ts";
import { read } from "../src/domain/Analysis.ts";
import { plan } from "../src/domain/Import.ts";
import { parse } from "../src/domain/Parse.ts";
import type { Document } from "../src/domain/Pdf.ts";
import example from "../skills/payslip-plugin/examples/tim.js";
import { sap, simple, simpleSpanish, teamsystem, tim } from "./fixtures.ts";

interface Plugin {
  readonly format?: unknown;
  readonly country?: unknown;
  readonly matches: (document: Document) => boolean;
  readonly read: (document: Document) => unknown;
}

/** What the native host adds to a PDF. The reading goes through JSON there too. */
const plug = (document: Document, plugin: Plugin): Document =>
  plugin.matches(document)
    ? {
        ...document,
        plugin: {
          file: "mine.js",
          format: plugin.format,
          country: plugin.country,
          reading: structuredClone(plugin.read(document)),
          error: null,
        },
      }
    : document;

const line = { label: "Stipendio", amount: 1000, category: "pay", page: 0, y: 700 };
const reading = { year: 2027, month: 3, employer: null, lines: [line], net: 1000 };
const mine = (changes: object, country = "it", format = 1): Plugin => ({
  format,
  country,
  matches: () => true,
  read: () => ({ ...reading, ...changes }),
});
const unknown: Document = { ...simple("Marzo 2027"), text: "Un altro formato", rows: [] };

describe("the example plugin", () => {
  const entry = (
    code: string,
    label: string,
    amount: string,
    at: "pay" | "deduction" | "info",
  ) => ({ code, label, amount, at });
  const month = {
    month: "Marzo 2027",
    lines: [
      entry("0RLM", "Retribuzione lorda mese", "1.000,00", "pay"),
      entry("", "Contributi previdenziali", "90,00", "deduction"),
      entry("", "Contributi previd complem", "10,00", "deduction"),
      entry("", "Ritenute fiscali", "150,00", "deduction"),
      entry("84W7", "Ult.detraz.LDip. 2027", "50,00", "pay"),
      entry("9110", "Rata Acq. App. Tel.", "20,00", "deduction"),
      entry("6BFC", "Benefit Cellulare", "4,50", "info"),
      { ...entry("5WHE", "Assoggettament C.OreRes", "21,57", "info"), extra: ["1,87"] },
    ],
    totals: ["1.050,00", "270,00"],
    net: "780 00",
    pension: ["70,00", "14,00-"],
    days: [
      ["26,00", "20,00"],
      ["1,50", "1,50"],
    ],
  } as const;
  const { net: _, pension: __, days: ___, ...bare } = month;
  const cases: Record<string, Document> = {
    "an ordinary month": tim(month),
    "a fund with a name": tim({
      ...month,
      lines: [...month.lines, entry("16F1", "Q. Iscriz c Dip Telemaco", "5,00", "deduction")],
    }),
    "another company, without a fund's box or holidays": tim({
      ...bare,
      net: "780,00",
      company: "B100",
    }),
    "a debt moved to the next month": tim({
      ...bare,
      lines: [
        entry("0RLM", "Retribuzione lorda mese", "1.000,00", "pay"),
        entry("11AP", "Addebito penale", "1.500,00", "deduction"),
        entry("9561", "Importo foglio paga neg.", "500,00", "pay"),
      ],
      totals: ["1.500,00", "1.500,00"],
    }),
    "totals that don't agree": tim(bare),
    "the end of a job": tim({
      ...month,
      ended: true,
      lines: [
        entry("5WC1", "13ma mensilita'", "500,00", "pay"),
        entry("/TQ3", "Liq. TFR accanton. anno", "400,00", "pay"),
        entry("4Y60", "IRPEF su TFR Totale", "92,00", "deduction"),
        entry("/TD0", "IRPEF su TFR da 2001", "-92,00", "info"),
      ],
      net: "808,00",
    }),
    "the TFR paid without saying that the job ended": tim({
      ...month,
      lines: [...month.lines, entry("4TLQ", "Liquidazione TFR", "400,00", "pay")],
    }),
    "an advance on the TFR": tim({
      ...month,
      lines: [...month.lines, entry("4TLQ", "Anticipazione TFR", "400,00", "pay")],
    }),
    "a line that names another month": tim({
      ...month,
      lines: [
        ...month.lines,
        { ...entry("0A10", "Assenza non Retribuita", "30,00", "deduction"), extra: ["02/27"] },
      ],
    }),
    "a line that nobody knows": tim({
      ...month,
      lines: [...month.lines, entry("9ZZZ", "Voce misteriosa", "1,00", "pay")],
    }),
  };

  for (const [name, document] of Object.entries(cases)) {
    test(`reads ${name} as the app does`, () => {
      const plugged = plug(document, example);
      expect(plugged.plugin).toBeDefined();
      const slip = parse(plugged);
      expect(slip).toBeDefined();
      expect(slip).toEqual(parse(document));
    });
  }

  test("leaves the others to the app", () => {
    const others = [
      simple("Marzo 2027"),
      simpleSpanish("Marzo 2027"),
      teamsystem({ month: "Marzo 2027", lines: [], net: "1,00" }),
      sap({ month: "03/2027", lines: [], inps: "0,00", tax: "0,00", taxes: "0,00", net: "0,00" }),
    ];
    for (const other of others) expect(plug(other, example)).toBe(other);
  });
});

describe("a plugin", () => {
  test("only has to say what it knows", () => {
    expect(parse(plug(unknown, mine({})))).toMatchObject({
      country: "it",
      key: "2027-03",
      net: 1000,
      reconciles: true,
      ral: null,
      leave: null,
      ended: false,
      fund: null,
    });
  });

  test("gets its lines' categories from the app, in each country's words", () => {
    const lines = (...labels: ReadonlyArray<string>) => ({
      lines: labels.map((label) => ({ label, amount: 1, page: 0, y: 0 })),
    });
    const categories = (plugin: Plugin) => {
      const slip = parse(plug(unknown, plugin));
      return [slip?.items.map(({ category }) => category), slip?.unknown];
    };
    expect(
      categories(mine(lines("Ritenute IRPEF", "Contributo Cometa", "Contributo C/AZIENDA", "Boh"))),
    ).toEqual([
      ["irpef", "fund", "other", "other"],
      ["Contributo C/AZIENDA", "Boh"],
    ]);
    expect(categories(mine(lines("Tributación IRPF", "Cotización MEI", "Boh"), "es"))).toEqual([
      ["irpef", "social", "other"],
      ["Boh"],
    ]);
  });

  test("goes before the app's own readers", () => {
    expect(parse(plug(simple("Marzo 2027"), mine({ ral: 28_000 })))?.ral).toBe(28_000);
  });

  test("is refused, with the reason, when its reading isn't right", () => {
    const wrong: ReadonlyArray<readonly [Plugin, string]> = [
      [mine({}, "it", 2), "format"],
      [mine({}, "fr"), "country"],
      [mine({ month: 13 }), "month"],
      [mine({ lines: [] }), "lines"],
      [mine({ lines: [{ ...line, amount: "1.000,00" }] }), "amount"],
      [mine({ lines: [{ ...line, category: "stipendio" }] }), "category"],
    ];
    for (const [plugin, reason] of wrong) {
      // The app would read it, but not the way that was asked for.
      const document = plug(simple("Marzo 2027"), plugin);
      expect(parse(document)).toBeUndefined();
      const { payslips, problems } = read([document], []);
      expect(payslips).toEqual([]);
      expect(problems[0]).toContain("il plugin mine.js non riesce a leggerla");
      expect(problems[0]).toContain(reason);
    }
  });

  test("that broke is named where a payslip is refused", () => {
    const document = { ...unknown, pluginErrors: ["mine.js: SyntaxError"] };
    const { notes } = plan([], { documents: [document], unreadable: [] });
    expect(notes[0]?.text).toContain("plugin che non funzionano: mine.js: SyntaxError");
    // The app still reads the ones it knows.
    expect(parse({ ...simple("Marzo 2027"), pluginErrors: ["mine.js: SyntaxError"] })).toEqual(
      parse(simple("Marzo 2027")),
    );
  });
});

describe("trying a plugin", () => {
  test("tells what each PDF comes to", () => {
    const known = simple("Marzo 2027");
    expect(check(plug(unknown, mine({})))).toMatchObject({ outcome: "ok", problems: [] });
    expect(check(plug(unknown, mine({ net: 900 })))).toMatchObject({
      outcome: "incomplete",
      problems: [expect.stringContaining("le voci fanno")],
    });
    expect(check(plug(unknown, mine({ net: null }))).problems).toEqual([
      "il netto non è leggibile",
    ]);
    expect(check(plug(unknown, mine({ month: 0 })))).toMatchObject({ outcome: "failed" });
    expect(check({ ...unknown, pluginErrors: ["mine.js: no"] }).outcome).toBe("failed");
    expect(check(known).outcome).toBe("app");
    expect(check(unknown).outcome).toBe("unread");
  });

  test("warns when it takes a payslip that the app reads by itself", () => {
    expect(check(plug(simple("Marzo 2027"), mine({}))).problems).toEqual([
      "la legge già l'app, senza plugin",
    ]);
  });
});
