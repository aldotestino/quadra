import { describe, expect, test } from "bun:test";
import { read } from "../src/domain/Analysis.ts";
import { parseCertificate } from "../src/domain/Certificate.ts";
import {
  filedKey,
  filedTitle,
  isFiledKey,
  lineOf,
  parseFiled,
  totalOf,
} from "../src/domain/Filed.ts";
import { plan } from "../src/domain/Import.ts";
import { parse } from "../src/domain/Parse.ts";
import { certificate, filedReturn, simple } from "./fixtures.ts";

const read1 = (document: ReturnType<typeof filedReturn>) => {
  const found = parseFiled(document);
  if (found === undefined) throw new Error("not read");
  return found;
};

/** A year with one job, some expenses and a refund. */
const whole = () =>
  filedReturn({
    year: 2025,
    lines: { 4: 31500, 11: 31500, 13: 420, 14: 31080, 16: 7518, 25: 1671, 28: 133, 34: 1000 },
    results: { 91: { back: 1348 } },
  });

describe("a 730 from the tax office", () => {
  test("is read line by line, by the number that each line has", () => {
    expect(read1(whole())).toEqual({
      year: 2025,
      file: "730.pdf",
      path: "/tmp/730.pdf",
      hash: "730 2025",
      lines: { 4: 31500, 11: 31500, 13: 420, 14: 31080, 16: 7518, 25: 1671, 28: 133, 34: 1000 },
      results: { 91: 1348 },
      offset: 0,
    });
    // The lines of the other pages have other numbers, and a figure of the form's own pages
    // has no line of these.
    const { lines } = read1(whole());
    expect(
      Object.keys(lines)
        .map(Number)
        .every((line) => line <= 83),
    ).toBe(true);
    expect(Object.values(lines)).not.toContain(12345);
    expect(Object.values(lines)).not.toContain(9999);
  });

  test("has only what who declares has, and not the spouse's", () => {
    const joint = filedReturn({
      year: 2025,
      lines: { 11: 20000, 16: 4600 },
      spouse: { 11: 15000, 16: 3450, 25: 1955 },
      results: { 91: { taken: 250 }, 111: { back: 400 }, 112: { taken: 30 } },
    });
    expect(read1(joint)).toMatchObject({ lines: { 11: 20000, 16: 4600 }, results: { 91: -250 } });
  });

  test("takes a figure however its point and its cents come out", () => {
    // The point between thousands on a row of its own, and a negative figure.
    const spaced = filedReturn({
      year: 2025,
      lines: { 25: 1671, 59: 5300, 60: -1348 },
      spaced: [25],
    });
    const row = spaced.rows.find(({ tokens }) => tokens.some(({ text }) => text === "1 671 00"));
    expect(row).toBeDefined();
    expect(read1(spaced).lines).toEqual({ 25: 1671, 59: 5300, 60: -1348 });
    // Only the comma beside the figure, with the cents on the row above.
    const split = filedReturn({ year: 2025, results: { 92: { back: 58 } }, split: [92] });
    expect(split.rows.some(({ tokens }) => tokens.some(({ text }) => text === "58 ,"))).toBe(true);
    expect(read1(split).results).toEqual({ 92: 58 });
  });

  test("says what each tax comes to, and leaves out of the total what is too little", () => {
    const found = read1(
      filedReturn({
        year: 2025,
        results: {
          91: { back: 800 },
          92: { little: 9 },
          93: { kept: 7 },
          94: { taken: 300 },
          97: { taken: 45 },
        },
      }),
    );
    // What is given back counts as more, what is taken as less, in either of their columns.
    expect(found.results).toEqual({ 91: 800, 92: 9, 93: -7, 94: -300, 97: -45 });
    expect(totalOf(found)).toBe(800 - 300 - 45);
    expect(lineOf(read1(whole()), [28, 29, 30, 34])).toBe(1133);
    // A part of what comes back can pay other taxes with the F24: it is a credit all the same.
    const used = read1(filedReturn({ year: 2025, results: { 91: { back: 800, used: 300 } } }));
    expect(used).toMatchObject({ results: { 91: 800 }, offset: 300 });
    expect(totalOf(used)).toBe(800);
    expect(found.offset).toBe(0);
  });

  test("has its year from the title, and a name by the form's", () => {
    const found = read1(filedReturn({ year: 2024, lines: { 11: 100 } }));
    expect(found.year).toBe(2024);
    expect([filedKey(found), filedTitle(found)]).toEqual(["730-2025", "730/2025"]);
    expect([
      isFiledKey("730-2025"),
      isFiledKey("cu-2025-01234567890"),
      isFiledKey("2025-07"),
    ]).toEqual([true, false, false]);
  });

  test("isn't a payslip nor a certificate, and they aren't one", () => {
    const document = whole();
    expect(parse(document)).toBeUndefined();
    expect(parseCertificate(document)).toBeUndefined();
    expect(parseFiled(simple("Gennaio 2025"))).toBeUndefined();
    expect(parseFiled(certificate({ year: 2025, fiscal: { 1: "100,00" } }))).toBeUndefined();
    // Without the pages of the 730-3 there is nothing to read.
    const rows = document.rows.filter(({ page }) => page < 2);
    expect(parseFiled({ ...document, rows })).toBeUndefined();
  });
});

describe("a 730 in the folder", () => {
  const first = whole();
  const again = { ...whole(), file: "copia.pdf", path: "/tmp/copia.pdf", hash: "another" };
  const other = filedReturn({ year: 2024, lines: { 11: 100 }, file: "b.pdf" });

  test("is one for a year, beside the payslips and the certificates", () => {
    const found = read([simple("Gennaio 2025"), first, other, again], []);
    expect(found.payslips).toHaveLength(1);
    expect(found.filed.map(({ file, year }) => [file, year])).toEqual([
      ["b.pdf", 2024],
      ["730.pdf", 2025],
    ]);
    expect(found.ignored).toEqual(["copia.pdf"]);
    expect(found.problems).toEqual(["copia.pdf: stesso 730 di 730.pdf, quindi è stato ignorato."]);
  });

  test("is copied by the form's year, and asked about before replacing", () => {
    const files = (...documents: ReadonlyArray<ReturnType<typeof filedReturn>>) => ({
      documents,
      unreadable: [],
    });
    expect(plan([], files(first, other))).toEqual({
      copies: [
        { key: "730-2026", from: "/tmp/730.pdf", name: "730-2026.pdf" },
        { key: "730-2025", from: "/tmp/b.pdf", name: "730-2025.pdf" },
      ],
      replacements: [],
      notes: [],
    });
    const known = read([first], []).filed;
    // The same PDF is there already. Another PDF of the same year is a newer one.
    expect(plan([], files(first), [], [], known).notes).toEqual([
      { ok: true, text: "Il 730/2026 è già presente." },
    ]);
    expect(plan([], files(again), [], [], known)).toMatchObject({
      copies: [],
      replacements: [{ key: "730-2026", from: "/tmp/copia.pdf", name: "730.pdf" }],
    });
    // Two of the same year in one go: the second is left out.
    expect(plan([], files(first, again)).notes).toEqual([
      { ok: false, text: "copia.pdf: stesso 730 di 730.pdf, quindi è stato ignorato." },
    ]);
    // The one that is there already, and a newer one after it: the second takes its place.
    expect(plan([], files(first, again), [], [], known)).toEqual({
      copies: [],
      replacements: [{ key: "730-2026", from: "/tmp/copia.pdf", name: "730.pdf" }],
      notes: [{ ok: true, text: "Il 730/2026 è già presente." }],
    });
    // A name that is taken gets a number.
    expect(plan([], files(first), ["730-2026.pdf"]).copies[0]?.name).toBe("730-2026-2.pdf");
  });
});
