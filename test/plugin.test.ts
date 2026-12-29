import { describe, expect, test } from "bun:test";
import sapPlugin from "../plugins/sap.js";
import timPlugin from "../plugins/tim.js";
import { check, checkAll } from "../src/cli/Plugins.ts";
import { read, rowsOf } from "../src/domain/Analysis.ts";
import { forecast, profileOf } from "../src/domain/Forecast.ts";
import { plan } from "../src/domain/Import.ts";
import { parse } from "../src/domain/Parse.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { useOf } from "../src/domain/Plugin.ts";
import { type Plugin, plug, sap, simple, simpleSpanish, teamsystem, tim } from "./fixtures.ts";

const line = { label: "Stipendio", amount: 1000, category: "pay", page: 0, y: 700 };
const reading = { year: 2027, month: 3, employer: null, lines: [line], net: 1000 };
const mine = (changes: object, country = "it", format = 1): Plugin => ({
  format,
  country,
  matches: () => true,
  read: () => ({ ...reading, ...changes }),
});
const oldSap = sap({
  month: "03/2027",
  lines: [],
  inps: "0,00",
  tax: "0,00",
  taxes: "0,00",
  net: "0,00",
});
const oldTim = tim({ month: "Marzo 2027", lines: [], totals: ["0,00", "0,00"] });
const unknown: Document = { ...simple("Marzo 2027"), text: "Un altro formato", rows: [] };

// What they read is in `italy.test.ts`, with the app's own layouts.
describe("the plugins of this repository", () => {
  const others: Record<string, Document> = {
    zucchetti: simple("Marzo 2027"),
    deelSpain: simpleSpanish("Marzo 2027"),
    teamsystem: teamsystem({ month: "Marzo 2027", lines: [], net: "1,00" }),
  };

  test("leave the others to the app", () => {
    for (const plugin of [sapPlugin, timPlugin]) {
      for (const other of Object.values(others)) expect(plugin.matches(other)).toBe(false);
    }
    expect(timPlugin.matches(oldSap)).toBe(false);
    expect(sapPlugin.matches(oldTim)).toBe(false);
  });

  test("are needed: the app alone refuses their payslips", () => {
    for (const { plugin, ...document } of [oldSap, oldTim]) {
      expect(plugin).toBeDefined();
      expect(parse(document)).toBeUndefined();
    }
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
      [mine({ lines: [], net: null }), "no lines"],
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

  test("that can't read several PDFs is named once, for all of them", () => {
    const documents = ["uno.pdf", "due.pdf"].map((file) =>
      plug(simple("Marzo 2027", file, file), mine({ month: 13 })),
    );
    const [row, ...others] = rowsOf(read(documents, []).checks);
    expect(others).toEqual([]);
    expect(row?.files).toEqual(["uno.pdf", "due.pdf"]);
    expect(row?.text).toStartWith("2 PDF ignorati: il plugin mine.js non riesce a leggerli (");
    expect(row?.text).toContain("month");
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

test("the settings say what each plugin does with the folder", () => {
  const good = plug(unknown, mine({}));
  const failed = plug(unknown, mine({ month: 13 }));
  const broken = { ...unknown, pluginErrors: ["other.js: SyntaxError"] };
  const documents = [good, good, failed, broken, unknown];
  expect(useOf("mine.js", documents)).toEqual({ file: "mine.js", read: 2, failed: 1, error: null });
  expect(useOf("other.js", documents)).toMatchObject({ read: 0, error: "SyntaxError" });
});

test("the forecast settles the year whatever a plugin calls the income tax", () => {
  const december = (label: string) => {
    const documents = Array.from({ length: 11 }, (_, i) =>
      plug(
        { ...unknown, hash: String(i) },
        mine({
          year: 2026,
          month: i + 1,
          ral: 39_000,
          salaries: 13,
          net: 2050,
          lines: [
            { ...line, label: "Retribuzione", amount: 3000 },
            { ...line, label: "INPS", category: "social", amount: -300 },
            { ...line, label, category: "irpef", amount: -650 },
          ],
        }),
      ),
    );
    const { payslips } = read(documents, []);
    const profile = profileOf(payslips);
    if (profile === undefined) throw new Error("no salary");
    return forecast(payslips, profile, 1)[0]?.items;
  };
  expect(december("Imposta del mese")).toEqual(december("Ritenute IRPEF"));
  // The TFR's isn't part of it.
  expect(december("Imposta sul TFR")).not.toEqual(december("Ritenute IRPEF"));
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

  test("wants the lines to add up to the cent", () => {
    // The app lets a cent go.
    expect(parse(plug(unknown, mine({ net: 1000.01 })))?.reconciles).toBe(true);
    expect(check(plug(unknown, mine({ net: 1000.01 }))).outcome).toBe("incomplete");
    const thirds = [333.33, 333.33, 333.34].map((amount) => ({ ...line, amount }));
    expect(check(plug(unknown, mine({ lines: thirds }))).outcome).toBe("ok");
  });

  test("names the PDFs that it couldn't open", () => {
    const checks = checkAll({
      documents: [plug(unknown, mine({}))],
      unreadable: ["mancante.pdf"],
    });
    expect(checks.map(({ file, outcome }) => [file, outcome])).toEqual([
      ["cedolino.pdf", "ok"],
      ["mancante.pdf", "unreadable"],
    ]);
  });

  test("warns when it takes a payslip that the app reads by itself", () => {
    expect(check(plug(simple("Marzo 2027"), mine({}))).problems).toEqual([
      "la legge già l'app, senza plugin",
    ]);
  });
});
