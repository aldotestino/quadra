import { describe, expect, test } from "bun:test";
import { App } from "../src/app/App.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { read } from "../src/domain/Analysis.ts";
import { linesFound } from "../src/cli/Output.ts";
import { byMonth, kindsOf, linesOf } from "../src/domain/Lines.ts";
import { folded, search } from "../src/domain/Search.ts";
import type { Category, Item, Payslip } from "../src/domain/Payslip.ts";
import { simple } from "./fixtures.ts";

const [base] = read([simple("Gennaio 2026")], []).payslips as [Payslip];

const item = (label: string, amount: number, category: Category = "pay", code = ""): Item => ({
  code,
  label,
  category,
  amount,
  page: 0,
  y: 0,
});

/** A payslip of a month with these lines. */
const slip = (key: string, ...items: ReadonlyArray<Item>): Payslip => {
  const [year = 0, month = 0] = key.split("-").map(Number);
  return { ...base, key, year, month, items };
};

const all = [
  slip(
    "2026-01",
    item("Retribuzione Ordinaria", 1000, "pay", "Z00020"),
    item("CONTRIBUTI  INPS", -90, "social"),
    item("Conguaglio", 10, "yearEnd"),
  ),
  slip(
    "2026-02",
    item("Retribuzione Ordinaria", 1000, "pay", "Z00020"),
    item("Contributi INPS", -92, "social", "39400"),
    item("Arrotondamento", 0.4, "other"),
    item("Arrotondamento", -0.1, "other"),
    item("Conguaglio", -5, "local"),
  ),
  slip(
    "2026-03",
    item("Retribuzione Ordinaria", 1100, "pay", "Z00020"),
    item("Contributi INPS", -91, "social", "39400"),
    item("Indennità di trasferta", 250, "expenses", "7401"),
    item("FIS D.Lgs.148/2015", -4, "social", "Z00135"),
  ),
];
const lines = linesOf(all);
const labels = (found: ReturnType<typeof linesOf>) => found.map(({ label }) => label);

describe("the lines of all the payslips", () => {
  test("are one wherever the payslips write them, whatever the capitals", () => {
    const inps = lines.find(({ key }) => key === "social:contributi inps");
    expect(inps).toMatchObject({
      // As most of them write it.
      label: "Contributi INPS",
      category: "social",
      codes: ["39400"],
      count: 3,
      total: -273,
    });
    expect(inps?.entries.map(({ amount, index, slip: at }) => [at.key, index, amount])).toEqual([
      ["2026-01", 1, -90],
      ["2026-02", 1, -92],
      ["2026-03", 1, -91],
    ]);
  });

  test("come out of the command as the app lists them, by kind", () => {
    expect(linesFound(all, "arrotond")).toEqual([
      {
        label: "Arrotondamento",
        category: "other",
        kind: "Altro",
        codes: [],
        total: 0.3,
        // Two in the same payslip.
        payslips: [{ month: "2026-02", amount: 0.3 }],
      },
    ]);
    expect(linesFound(all, "conguaglio").map(({ category }) => category)).toEqual([
      "yearEnd",
      "local",
    ]);
    expect(linesFound(all, "").length).toBe(lines.length);
    expect(linesFound(all, "nessuna")).toEqual([]);
  });

  test("count a payslip once when it has a line twice", () => {
    expect(lines.find(({ label }) => label === "Arrotondamento")).toMatchObject({
      count: 1,
      total: 0.3,
      entries: [{ index: 2 }, { index: 3 }],
    });
  });

  test("stay apart when the same name is of two kinds", () => {
    const found = lines.filter(({ label }) => label === "Conguaglio");
    expect(found.map(({ category, total }) => [category, total])).toEqual([
      ["yearEnd", 10],
      ["local", -5],
    ]);
  });

  test("come with the ones that move most money first, whichever way", () => {
    expect(lines.map(({ label, total }) => [label, total])).toEqual([
      ["Retribuzione Ordinaria", 3100],
      ["Contributi INPS", -273],
      ["Indennità di trasferta", 250],
      ["Conguaglio", 10],
      ["Conguaglio", -5],
      ["FIS D.Lgs.148/2015", -4],
      ["Arrotondamento", 0.3],
    ]);
    // One payslip's big line is before a small one that every payslip has. With as much
    // money, the one in more payslips, then by name.
    const even = linesOf([
      slip("2026-01", item("Buono", 5), item("Anticipo", 10), item("Zaino", -10)),
      slip("2026-02", item("Buono", 5), item("Premio", 500)),
    ]);
    expect(labels(even)).toEqual(["Premio", "Buono", "Anticipo", "Zaino"]);
  });

  test("are written as the first payslip does, when no way is the most common", () => {
    const [premio] = linesOf([
      slip("2026-01", item("Premio Annuale", 5)),
      slip("2026-02", item("PREMIO ANNUALE", 5)),
    ]);
    expect(premio).toMatchObject({ label: "Premio Annuale", count: 2, total: 10 });
  });

  test("are found by every word, in any order, without capitals or accents", () => {
    expect(folded("  CONTRIBUTI   Inps ")).toBe("contributi inps");
    expect(folded("Festivita' non godute")).toBe(folded("festività non godute"));
    expect(labels(search(lines, "inps"))).toEqual(["Contributi INPS"]);
    expect(labels(search(lines, "INPS  contrib"))).toEqual(["Contributi INPS"]);
    expect(labels(search(lines, "indennita"))).toEqual(["Indennità di trasferta"]);
    expect(labels(search(lines, "inps trasferta"))).toEqual([]);
    expect(search(lines, "   ")).toBe(lines);
  });

  test("are found by the start of a code, and by what their kind is called", () => {
    expect(labels(search(lines, "394"))).toEqual(["Contributi INPS"]);
    expect(labels(search(lines, "z00"))).toEqual(["Retribuzione Ordinaria", "FIS D.Lgs.148/2015"]);
    // Not by the middle of one: "400" is in 39400.
    expect(labels(search(lines, "400"))).toEqual([]);
    const names = Object.fromEntries(kindsOf(all));
    expect(names.social).toBe("Contributi INPS e di categoria");
    expect(labels(search(lines, "di categoria"))).toEqual([]);
    expect(labels(search(lines, "di categoria", names))).toEqual([
      "Contributi INPS",
      "FIS D.Lgs.148/2015",
    ]);
    // What goes to the fund without passing through the net has a kind too.
    expect(
      kindsOf(all)
        .map(([category]) => category)
        .slice(-2),
    ).toEqual(["memoEmployer", "memoTfr"]);
  });
});

describe("a line month by month", () => {
  const inMonths = (label: string, from = all) => {
    const line = linesOf(from).find((known) => known.label === label);
    if (line === undefined) throw new Error(`no ${label}`);
    return byMonth(from, line).map(({ entry, month, value }) => [
      month.key,
      value,
      entry === undefined ? null : `${entry.slip.key} ${entry.index}`,
    ]);
  };

  test("has every month, and no place to open in the ones without it", () => {
    expect(inMonths("Indennità di trasferta")).toEqual([
      ["2026-01", 0, null],
      ["2026-02", 0, null],
      ["2026-03", 250, "2026-03 2"],
    ]);
    // Twice in a payslip is one amount, and the last one is where it opens.
    expect(inMonths("Arrotondamento")).toEqual([
      ["2026-01", 0, null],
      ["2026-02", 0.3, "2026-02 3"],
      ["2026-03", 0, null],
    ]);
  });

  test("opens the payslip that has it, in a month with two", () => {
    const second = { ...slip("2026-03", item("Salario Base", 900)), key: "2026-03-2" };
    const both = [...all, second];
    // The month's latest payslip is the second one, which doesn't have it.
    expect(inMonths("Indennità di trasferta", both).at(-1)).toEqual(["2026-03", 250, "2026-03 2"]);
    expect(inMonths("Salario Base", both).at(-1)).toEqual(["2026-03", 900, "2026-03-2 0"]);
  });
});

describe("the page of the lines", () => {
  const model: Model = { ...initial, loaded: true, folder: "/tmp", payslips: all, view: "lines" };
  const typed = (text: string, chosen: string | null = null): Model => ({
    ...model,
    lines: { search: text, chosen },
  });
  const shown = (from: Model) => {
    const { chosen, listed } = State.shownLines(from);
    return { chosen: chosen?.label, listed: labels(listed) };
  };

  test("lists them by kind, and tells the story of the first", () => {
    expect(shown(model)).toEqual({
      chosen: "Retribuzione Ordinaria",
      // Pay, expenses, contributions, the year's settlement, surtaxes, the rest.
      listed: [
        "Retribuzione Ordinaria",
        "Indennità di trasferta",
        "Contributi INPS",
        "FIS D.Lgs.148/2015",
        "Conguaglio",
        "Conguaglio",
        "Arrotondamento",
      ],
    });
    expect(State.shownLines(model).all).toHaveLength(7);
  });

  test("keeps the chosen line while the search leaves it, else goes to the first found", () => {
    const fis = "social:fis d.lgs.148/2015";
    expect(shown(typed("", fis)).chosen).toBe("FIS D.Lgs.148/2015");
    expect(shown(typed("contributi", fis))).toEqual({
      chosen: "FIS D.Lgs.148/2015",
      listed: ["Contributi INPS", "FIS D.Lgs.148/2015"],
    });
    expect(shown(typed("trasferta", fis))).toEqual({
      chosen: "Indennità di trasferta",
      listed: ["Indennità di trasferta"],
    });
    expect(shown(typed("niente", fis))).toEqual({ chosen: undefined, listed: [] });
  });

  test("steps down and up the list with the arrows, and stops at its ends", () => {
    // The down arrow is the month before in the sidebar, and the line below here.
    const down = (from: Model) => State.stepMonth(from, -1);
    const up = (from: Model) => State.stepMonth(from, 1);
    expect(shown(down(model)).chosen).toBe("Indennità di trasferta");
    expect(shown(down(down(model))).chosen).toBe("Contributi INPS");
    expect(shown(up(down(down(model)))).chosen).toBe("Indennità di trasferta");
    expect(up(model)).toBe(model);
    const last = typed("", "other:arrotondamento");
    expect(down(last)).toBe(last);
    // Among the lines that the search leaves.
    expect(shown(down(typed("contributi"))).chosen).toBe("FIS D.Lgs.148/2015");
    expect(down(model).view).toBe("lines");
  });

  test("has the kinds' names among the lines, and knows where the told one is", () => {
    const { at, rows } = State.shownLines(model);
    expect(rows.map((row) => ("kind" in row ? `— ${row.name}` : row.label)).slice(0, 5)).toEqual([
      "— Stipendio, con 13ª e 14ª",
      "Retribuzione Ordinaria",
      "— Rimborsi spese e buoni pasto",
      "Indennità di trasferta",
      "— Contributi INPS e di categoria",
    ]);
    expect(at).toBe(1);
    // A kind without lines has no name in the list.
    expect(State.shownLines(typed("trasferta"))).toMatchObject({ at: 1, rows: { length: 2 } });
    expect(State.shownLines(typed("niente"))).toMatchObject({ at: -1, rows: [] });
  });

  test("tells the list which row to bring into sight, as the told line changes", () => {
    /** The list as the window draws it: what it is asked to show, and that row's texts. */
    const drawn = (from: Model) => {
      const nodes: Array<Record<string, unknown>> = [];
      const walk = (value: unknown): void => {
        if (typeof value !== "object" || value === null) return;
        if ("tag" in value && value.tag === "scroller")
          nodes.push(value as Record<string, unknown>);
        for (const inside of Object.values(value)) walk(inside);
      };
      walk((App.view as (model: Model, props: object) => unknown)({ ...from, dark: false }, {}));
      const [list] = nodes;
      if (list === undefined) throw new Error("no list");
      const { shown } = list.props as { shown: { index: number; key: string } | null };
      const children = list.children as ReadonlyArray<unknown>;
      const row = shown === null ? undefined : JSON.stringify(children[shown.index]);
      return { shown, rows: children.length, row };
    };
    const first = drawn(model);
    expect(first).toMatchObject({
      shown: { index: 1, key: "pay:retribuzione ordinaria" },
      // Seven lines, under the names of their six kinds.
      rows: 13,
    });
    expect(first.row).toContain("Retribuzione Ordinaria");
    // The arrow down: past the next kind's name, to its first line.
    const second = drawn(State.stepMonth(model, -1));
    expect(second.shown).toEqual({ index: 3, key: "expenses:indennita di trasferta" });
    expect(second.row).toContain("Indennità di trasferta");
    // A search moves the told line to another place in a shorter list.
    const searched = drawn(typed("contributi", "social:fis d.lgs.148/2015"));
    expect(searched).toMatchObject({ shown: { index: 2 }, rows: 3 });
    expect(searched.row).toContain("FIS D.Lgs.148/2015");
    expect(drawn(typed("niente"))).toMatchObject({ shown: null, rows: 0 });
  });

  test("opens a payslip on its PDF, at the line", () => {
    expect(State.openEntry(model, "2026-02", 3)).toMatchObject({
      view: "pdf",
      month: "2026-02",
      compareWith: "2026-01",
      item: 3,
    });
    expect(State.openEntry(model, "2031-01", 0)).toBe(model);
  });

  test("starts over in another folder", () => {
    const moved = State.loaded(typed("inps", "social:contributi inps"), {
      documents: [simple("Marzo 2025")],
      unreadable: [],
      folder: "/other",
      error: null,
    });
    expect(moved.lines).toEqual({ search: "", chosen: null });
  });
});
