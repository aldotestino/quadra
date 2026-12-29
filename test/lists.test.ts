import { describe, expect, test } from "bun:test";
import { initial, Message, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { listOf, rowsOf } from "./drawn.ts";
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

describe("a month with two payslips, in the sidebar", () => {
  const OLD = "01234567890 \nVecchia Ingegneria Informatica S.R.L.";
  const NEW = "09876543210 \nNUOVA ITALIA S.P.A.";
  const from = (employer: string, month: string, net = "800,00") =>
    zucchetti({
      month,
      hash: `${employer.slice(13, 18)} ${month}`,
      file: `${employer.slice(13, 18)} ${month}.pdf`,
      employer,
      lines: [pay("1.000,00"), irpef("200,00")],
      net,
    });
  const read = (...documents: ReadonlyArray<ReturnType<typeof from>>) =>
    State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error: null });
  const moved = read(
    from(OLD, "Ottobre 2025"),
    from(OLD, "Novembre 2025"),
    from(NEW, "Novembre 2025"),
    from(NEW, "Dicembre 2025"),
  );
  /** The rows under the three pages and the year. */
  const months = (model: Model) => rowsOf(model, "mesi").slice(4);

  test("is written once, with its payslips under it by their employer", () => {
    expect(months(moved).map(({ inset, key, shows }) => [key, shows, inset])).toEqual([
      ["2025-12", ["Dicembre", "800 €"], 34],
      // What the two add up to, as the year has what its months do.
      ["month-2025-11", ["Novembre", "1.600 €"], 34],
      // The latest first, as the months are, and further in.
      ["2025-11-2", ["Nuova Italia", "800 €"], 46],
      ["2025-11", ["Vecchia Ingegneria Informatica", "800 €"], 46],
      ["2025-10", ["Ottobre", "800 €"], 34],
    ]);
    // A month with one payslip has one row, whoever the employer is.
    expect(months(moved).filter(({ key }) => String(key).startsWith("month-"))).toHaveLength(1);
  });

  test("opens its latest payslip, and each employer opens its own", () => {
    const clicks = Object.fromEntries(months(moved).map(({ click, key }) => [key, click]));
    expect(clicks["month-2025-11"]).toEqual(Message.ChoseMonth({ key: "2025-11-2" }));
    expect(clicks["2025-11-2"]).toEqual(Message.ChoseMonth({ key: "2025-11-2" }));
    expect(clicks["2025-11"]).toEqual(Message.ChoseMonth({ key: "2025-11" }));
  });

  test("lights up the payslip on screen, not the month's own row", () => {
    const lit = (key: string) =>
      months(State.select(moved, key))
        .filter(({ selected }) => selected)
        .map((row) => row.key);
    expect(lit("2025-11")).toEqual(["2025-11"]);
    expect(lit("2025-11-2")).toEqual(["2025-11-2"]);
    expect(lit("2025-12")).toEqual(["2025-12"]);
    // An employer's row is quieter than a month's, until it is the one on screen.
    const quiet = (key: string) =>
      months(State.select(moved, key))
        .filter((row) => row.quiet)
        .map((row) => row.key);
    expect(quiet("2025-12")).toEqual(["2025-11-2", "2025-11"]);
    expect(quiet("2025-11")).toEqual(["2025-11-2"]);
  });

  test("keeps the payslip on screen in sight, as the arrows go through both", () => {
    const shown = (model: Model) => listOf(model, "mesi").shown;
    const december = State.select(moved, "2025-12");
    expect(shown(december)).toEqual({ index: 4, key: "2025-12" });
    // The arrow down is the payslip before: the new employer's, then the old one's.
    const later = State.stepMonth(december, -1);
    expect(shown(later)).toEqual({ index: 6, key: "2025-11-2" });
    const earlier = State.stepMonth(later, -1);
    expect(shown(earlier)).toEqual({ index: 7, key: "2025-11" });
    expect(shown(State.stepMonth(earlier, -1))).toEqual({ index: 8, key: "2025-10" });
  });

  test("says the month with the employer, and the whole name to a pointer", () => {
    const [, month, latest, first] = months(moved);
    expect(month).toMatchObject({ label: "Novembre, 1.600 €", tooltip: undefined });
    // A name that the row may cut is there in full.
    expect(latest).toMatchObject({
      label: "Novembre, Nuova Italia, 800 €",
      tooltip: "Nuova Italia",
    });
    expect(first).toMatchObject({
      label: "Novembre, Vecchia Ingegneria Informatica, 800 €",
      tooltip: "Vecchia Ingegneria Informatica",
    });
    // A month alone says nothing more than its name.
    expect(months(moved)[0]).toMatchObject({ label: "Dicembre, 800 €", tooltip: undefined });
  });

  test("still warns about a payslip whose lines don't add up", () => {
    const odd = read(
      from(OLD, "Ottobre 2025"),
      from(OLD, "Novembre 2025"),
      from(NEW, "Novembre 2025", "850,00"),
      from(NEW, "Dicembre 2025"),
    );
    const [, month, latest, first] = months(odd);
    expect(month?.shows).toEqual(["Novembre", "1.650 €"]);
    // What is wrong comes before the name.
    expect(latest).toMatchObject({
      label: "Novembre, Nuova Italia, Le voci non tornano con il netto",
      tooltip: "Le voci non tornano con il netto",
    });
    expect(first).toMatchObject({ tooltip: "Vecchia Ingegneria Informatica" });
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
