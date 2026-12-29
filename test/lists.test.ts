import { describe, expect, test } from "bun:test";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { listOf } from "./drawn.ts";
import { irpef, pay, simple, zucchetti } from "./fixtures.ts";

const MONTHS = ["Ottobre 2025", "Novembre 2025", "Dicembre 2025", "Gennaio 2026", "Febbraio 2026"];
const loaded = State.loaded(initial, {
  documents: MONTHS.map((month) => simple(month)),
  unreadable: [],
  folder: "/tmp",
  error: null,
});

describe("the sidebar's list", () => {
  const months = (model: Model) => listOf(model, "mesi");

  test("goes to its top for any of the pages, which are seen together", () => {
    expect(months(loaded).shown).toEqual({ index: 0, key: "overview" });
    // The first row, or "Panoramica" would stay just out of sight after a month far down.
    // The name still tells one page from another, so the list goes there each time.
    expect(months(State.visit(loaded, "forecast")).shown).toEqual({ index: 0, key: "forecast" });
    expect(months(State.visit(loaded, "lines")).shown).toEqual({ index: 0, key: "lines" });
    expect(months(State.visit(State.select(loaded, "2025-10"), "lines")).shown).toEqual({
      index: 0,
      key: "lines",
    });
    // The settings are under the list, not in it.
    expect(months(State.visit(loaded, "settings")).shown).toBeNull();
  });

  test("keeps the payslip on screen in sight, as the arrows go through the months", () => {
    // Three pages, the latest year with its two months, and the year before it, closed.
    const february = months(State.select(loaded, "2026-02"));
    expect(february).toMatchObject({ shown: { index: 4, key: "2026-02" }, rows: 7 });
    expect(february.row).toContain("Feb");
    // The arrow down is the month before, which is the row below.
    const january = months(State.stepMonth(State.select(loaded, "2026-02"), -1));
    expect(january.shown).toEqual({ index: 5, key: "2026-01" });
    // One more opens the year before, with its months under its name.
    const december = months(State.stepMonth(State.select(loaded, "2026-01"), -1));
    expect(december).toMatchObject({ shown: { index: 7, key: "2025-12" }, rows: 10 });
    expect(december.row).toContain("Dic");
  });

  test("asks for the same payslip when a year above it opens or closes", () => {
    // The list goes somewhere when what it is asked for changes, not when its place does:
    // or it would jump back to the payslip, away from the months that were just shown.
    const december = State.select(loaded, "2025-12");
    expect(months(december).shown).toEqual({ index: 7, key: "2025-12" });
    const closed = State.toggleYear(december, 2026);
    expect(months(closed).shown).toEqual({ index: 5, key: "2025-12" });
    expect(months(State.toggleYear(closed, 2026)).shown).toEqual({ index: 7, key: "2025-12" });
  });

  test("keeps the year in sight when its months are hidden, and when its page is on screen", () => {
    const hidden = State.toggleYear(State.select(loaded, "2026-02"), 2026);
    expect(months(hidden)).toMatchObject({ shown: { index: 3, key: "year-2026" }, rows: 5 });
    const year = months(State.showYear(loaded, 2025));
    expect(year.shown?.key).toBe("year-2025");
    expect(year.row).toContain("2025");
  });
});

describe("the lines beside a PDF", () => {
  const lines = (model: Model) => listOf(model, "voci");
  const page = State.visit(State.select(loaded, "2026-02"), "pdf");

  test("stay where they are until a line is chosen", () => {
    // The two kinds' names, a line under each, and the net.
    expect(lines(page)).toMatchObject({ shown: null, rows: 5 });
  });

  test("bring into sight the line that a payslip is opened on", () => {
    const opened = lines(State.openEntry(loaded, "2026-02", 1));
    expect(opened.shown).toEqual({ index: 3, key: "2026-02 1" });
    expect(opened.row).toContain("Ritenute IRPEF");
    // The same line of another payslip is another place to go to.
    expect(lines(State.openEntry(loaded, "2026-01", 1)).shown).toEqual({
      index: 3,
      key: "2026-01 1",
    });
    expect(lines(State.openEntry(loaded, "2026-02", 0)).shown).toEqual({
      index: 1,
      key: "2026-02 0",
    });
  });

  test("count a kind once, however many lines it has", () => {
    const two = State.loaded(initial, {
      documents: [
        zucchetti({
          month: "Marzo 2026",
          lines: [pay("1.000,00"), pay("200,00"), irpef("200,00")],
          net: "1.000,00",
        }),
      ],
      unreadable: [],
      folder: "/tmp",
      error: null,
    });
    const opened = lines(State.openEntry(two, "2026-03", 2));
    // Pay's name, its two lines, the tax's name, its line.
    expect(opened).toMatchObject({ shown: { index: 4, key: "2026-03 2" }, rows: 6 });
    expect(opened.row).toContain("Ritenute IRPEF");
  });
});
