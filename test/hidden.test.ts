import { describe, expect, test } from "bun:test";
import { App } from "../src/app/App.ts";
import { initial, type Model, NO_PLAN } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import type { View } from "../src/domain/Control.ts";
import { forecast, profileOf } from "../src/domain/Forecast.ts";
import {
  euro,
  euroRounded,
  euroRoundedSigned,
  euroSigned,
  hidden,
  hide,
  hours,
  number,
  percent,
  withHidden,
} from "../src/domain/Format.ts";
import type { Payslip } from "../src/domain/Payslip.ts";
import { certificate, fonte, irpef, pay, zucchetti } from "./fixtures.ts";

describe("hidden figures", () => {
  test("are dots, whatever the figure", () => {
    const written = () => [
      euro(1234.5),
      euroRounded(1234.5),
      euroSigned(49.88),
      euroSigned(-49.88),
      euroRoundedSigned(49.88),
      percent(10),
      hours(151),
      number(3.5, 1),
    ];
    expect(written()).toEqual([
      "1.234,50 €",
      "1.235 €",
      "+49,88 €",
      "−49,88 €",
      "+50 €",
      "10%",
      "151 ore",
      "3,5",
    ]);
    // Not even which way an amount goes.
    expect(withHidden(true, written)).toEqual([
      "••• €",
      "••• €",
      "••• €",
      "••• €",
      "••• €",
      "•••%",
      "••• ore",
      "•••",
    ]);
  });

  test("last as long as the drawing, even when it fails", () => {
    expect(hidden()).toBe(false);
    expect(withHidden(true, hidden)).toBe(true);
    expect(hidden()).toBe(false);
    expect(() =>
      withHidden(true, () => {
        throw new Error("no");
      }),
    ).toThrow("no");
    expect(hidden()).toBe(false);
    // One inside another gives back what there was.
    expect(withHidden(true, () => [withHidden(false, hidden), hidden()])).toEqual([false, true]);
  });

  test("leave a sentence written before without its amounts and percentages", () => {
    const check =
      "Marzo 2027: la somma delle voci è 1.000,00 €, ma il netto in busta è 900,00 €. I dettagli di questo mese non sono affidabili.";
    expect(hide(check)).toBe(check);
    expect(withHidden(true, () => hide(check))).toBe(
      "Marzo 2027: la somma delle voci è ••• €, ma il netto in busta è ••• €. I dettagli di questo mese non sono affidabili.",
    );
    // Years, laws, codes and counts stay.
    const kept = "Nel 2027 le 3 rate della L.207/24, codice Z00020, del 13 marzo.";
    expect(withHidden(true, () => hide(kept))).toBe(kept);
    expect(withHidden(true, () => hide("Dal 5,45% al 10 %, cioè −17 € e +1.850 € in più."))).toBe(
      "Dal •••% al ••• %, cioè ••• € e ••• € in più.",
    );
  });
});

/** What isn't a text to read: how an element looks, what tells it apart from its
 * siblings, and what goes to the native side for the command line and to open a file. */
const SKIPPED = ["style", "hover_style", "elementKey", "status", "actions", "path", "hash"];

/** Every text that the window has for these payslips: what is on screen, what a pointer
 * shows and what is read aloud. */
const texts = (model: Model): ReadonlyArray<string> => {
  const found: Array<string> = [];
  const seen = new Set<unknown>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      found.push(value);
    } else if (typeof value === "object" && value !== null && !seen.has(value)) {
      seen.add(value);
      for (const [key, inside] of Object.entries(value)) {
        if (!SKIPPED.includes(key)) {
          walk(inside);
        }
      }
    }
  };
  walk((App.view as (model: Model, props: object) => unknown)(model, {}));
  return found;
};

/** Figures as the app writes money: with a dot every three digits, or cents. */
const FIGURE = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+,\d+/g;
/** Anything that is an amount or a share. */
const WITH_UNIT = /\d[\d.]*(?:,\d+)?\s?[€%]/;

describe("the window with its figures hidden", () => {
  const months = [
    "Ottobre 2025",
    "Novembre 2025",
    "Dicembre 2025",
    "Gennaio 2026",
    "Febbraio 2026",
    "Marzo 2026",
    "Aprile 2026",
    "Maggio 2026",
    "Giugno 2026",
    "Luglio 2026",
    "Agosto 2026",
    "Settembre 2026",
    "Ottobre 2026",
    "Novembre 2026",
  ];
  const lines = [pay("2.357,91"), irpef("446,80"), fonte("123,45", "10,00")];
  // A holiday that is paid and taken back cancels out, which "In breve" says in a sentence.
  const cancelling = [
    { code: "Z01139", label: "Festivita' non godute MP", amount: "40,00", at: "pay" },
    { code: "Z00016", label: "Recupero Anticipo Fest. MP", amount: "40,00", at: "deduction" },
  ] as const;
  const documents = [
    ...months.map((month) =>
      zucchetti({
        month,
        lines: month === "Ottobre 2026" ? [...lines, ...cancelling] : lines,
        net: "1.787,66",
      }),
    ),
    // Its lines don't add up, so "Da controllare" has a sentence with amounts.
    zucchetti({ month: "Dicembre 2026", lines: [pay("2.357,91"), irpef("446,80")], net: "999,99" }),
    // The year's certificate, with amounts in its table and in the sentences under it.
    certificate({
      year: 2026,
      fiscal: { 1: "20.000,00", 21: "4.000,00", 22: "300,00", 27: "150,00", 29: "45,00" },
      others: { 531: "5.000,00", 545: "900,00", 546: "80,00", 548: "40,00" },
    }),
  ];
  const folder = (shown: ReadonlyArray<(typeof documents)[number]>) => ({
    documents: shown,
    unreadable: [],
    folder: "/tmp",
    error: null,
  });
  // November's payslip comes after the others, so there is a notice with its net too.
  const loaded = State.loaded(
    State.loaded({ ...initial, dark: false }, folder(documents.filter((_, i) => i !== 13))),
    folder(documents),
  );

  // A December that is what the payslips before it said to expect, and one that isn't.
  const good = loaded.payslips.filter((slip) => slip.reconciles);
  const profile = profileOf(good);
  const [next] = profile === undefined ? [] : forecast(good, profile, 1);
  if (next === undefined) throw new Error("no forecast");
  const foreseen: Payslip = { ...next, employer: good.at(-1)?.employer ?? null, hash: "foreseen" };
  // A big difference in the pay, and one too small for a line of its own in the tax.
  const more = (category: string) => (category === "pay" ? 100 : category === "irpef" ? 2 : 0);
  const off: Payslip = {
    ...foreseen,
    items: foreseen.items.map((item, i, all) =>
      all.findIndex((other) => other.category === item.category) === i
        ? { ...item, amount: item.amount + more(item.category) }
        : item,
    ),
    net: (foreseen.net ?? 0) + 102,
    computedNet: foreseen.computedNet + 102,
  };
  const withDecember = (slip: Payslip): Model => ({ ...loaded, payslips: [...good, slip] });

  const VIEWS: ReadonlyArray<View> = [
    "overview",
    "forecast",
    "lines",
    "year",
    "summary",
    "changes",
    "pdf",
    "settings",
  ];
  const shown = (model: Model, view: View, month: string): Model =>
    State.visit(State.select(model, month), view);
  const typed = { ...NO_PLAN, ral: "45.000", fundRate: "12,5" };
  const abroad = { ...NO_PLAN, country: "es", regime: "special" } as const;
  /** Every page, and the ones that only some payslips or choices give. */
  const MODELS: ReadonlyArray<readonly [name: string, model: Model]> = [
    ...VIEWS.flatMap((view) =>
      ["2026-10", "2026-11", "2026-12"].map(
        (month) => [`${view} ${month}`, shown(loaded, view, month)] as const,
      ),
    ),
    [
      "a salary and a share that were typed",
      { ...shown(loaded, "forecast", "2026-12"), plan: typed },
    ],
    ["the same job in Spain", { ...shown(loaded, "forecast", "2026-12"), plan: abroad }],
    ["a payslip as expected", shown(withDecember(foreseen), "changes", "2026-12")],
    ["a payslip not as expected", shown(withDecember(off), "changes", "2026-12")],
  ];
  const pages = (hideAmounts: boolean) =>
    MODELS.map(([name, model]) => ({ name, texts: texts({ ...model, hideAmounts }) }));

  test("has them on every page, to begin with", () => {
    expect(loaded.notices.map(({ text }) => text).join(" ")).toContain("netto 1.787,66 €");
    expect(loaded.problems.join(" ")).toContain("999,99 €");
    const all = pages(false).map((page) => page.texts.join("\n"));
    // Even the settings: the sidebar is beside every page.
    for (const page of all) expect(page).toContain("1.787,66 €");
    // What only some payslips or choices give is there too, to be hidden.
    for (const sentence of [
      "il netto in busta è 999,99 €",
      "che si annullano tra loro, quindi 0 €.",
      "con meno di 5 € di differenza.",
      "Differenze sotto i 5 €",
      "IRPF fissa al 24%",
      "arriva a 55.000 €",
      "45.000",
      "12,5",
    ]) {
      expect([sentence, all.some((page) => page.includes(sentence))]).toEqual([sentence, true]);
    }
  });

  test("has none on any page", () => {
    const visible = new Set(
      pages(false).flatMap((page) => page.texts.join("\n").match(FIGURE) ?? []),
    );
    expect(visible.size).toBeGreaterThan(30);
    for (const page of pages(true)) {
      const leaks = page.texts.filter(
        (text) =>
          WITH_UNIT.test(text) || (text.match(FIGURE) ?? []).some((figure) => visible.has(figure)),
      );
      expect({ page: page.name, leaks }).toEqual({ page: page.name, leaks: [] });
      // Nor which way an amount goes.
      expect(page.texts.filter((text) => /[+−-]\s?•/.test(text))).toEqual([]);
    }
  });

  test("doesn't draw the PDF, and has no field to type a figure in", () => {
    const [shown, veiled] = [false, true].map((hideAmounts) =>
      JSON.stringify(
        (App.view as (model: Model, props: object) => unknown)(
          { ...State.visit(State.select(loaded, "2026-11"), "pdf"), hideAmounts },
          {},
        ),
      ),
    );
    expect(shown).toContain('"tag":"pdf"');
    expect(veiled).not.toContain('"tag":"pdf"');
    const forecast = (hideAmounts: boolean) =>
      texts({ ...State.visit(loaded, "forecast"), hideAmounts });
    expect(forecast(false)).toContain("RAL");
    expect(forecast(true)).toContain("RAL");
  });

  test("keeps a line's own name, even with a figure in it", () => {
    const named = {
      ...loaded,
      payslips: loaded.payslips.map((slip) => ({
        ...slip,
        items: slip.items.map((item, i) =>
          i === 0 ? { ...item, label: "Bonus 100€ mensile" } : item,
        ),
      })),
    };
    const page = texts({
      ...State.visit(State.select(named, "2026-11"), "pdf"),
      hideAmounts: true,
    });
    expect(page).toContain("Bonus 100€ mensile");
    expect(page).toContain("Bonus 100€ mensile, ••• €");
  });

  test("still says that amounts differ, though they are written the same", () => {
    const forecast = (hideAmounts: boolean) =>
      texts({ ...State.visit(loaded, "forecast"), hideAmounts }).join("\n");
    expect(forecast(false)).toMatch(/da [\d.]+ € a [\d.]+ €/);
    expect(forecast(true)).toContain("da ••• € a ••• €");
    expect(forecast(true)).not.toContain("uguale ogni mese");
  });

  test("keeps the figures in what the command line gets", () => {
    const status = State.statusOf({ ...loaded, hideAmounts: true });
    expect(status.problems.join(" ")).toContain("999,99 €");
  });
});
