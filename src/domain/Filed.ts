import { Schema } from "effect";
import type { Document } from "./Pdf.ts";

// A "modello 730" as the tax office gives it back, filed or filled in before. Its
// "prospetto di liquidazione", the 730-3, has a number for each line and the figure beside it.
// So it is read by those numbers and by where things are on the page, as a certificate is.

/** A real return of a year: what the 730-3 says for who declares. It has nothing about the
 * person: the app has no use for a tax code or an address. */
export const Filed = Schema.Struct({
  /** The year of the income, which is the one before the form's. */
  year: Schema.Number,
  file: Schema.String,
  path: Schema.String,
  hash: Schema.String,
  /** What each line has, by the line's number, up to the taxes' own lines: only the ones that
   * have something, in whole euros as the form has them. */
  lines: Schema.Record(Schema.String, Schema.Number),
  /** What each tax comes to, by the number of its line, from 91 on: positive is given back,
   * negative is still to pay. */
  results: Schema.Record(Schema.String, Schema.Number),
  /** How much of what is given back pays other taxes with the F24, by the person's choice:
   * that part is a credit all the same, and isn't paid out. */
  offset: Schema.Number,
});
export type Filed = typeof Filed.Type;

interface Word {
  readonly text: string;
  readonly x0: number;
  readonly page: number;
  readonly y: number;
}

const TITLE = /^MODELLO 730-3\b/;

export const isFiled = (document: Document) => /MODELLO 730-3/.test(document.text);

/** A figure, then what the form prints for its cents: `31.500 00`, `1 671 00`, `-1.348 00`,
 * `840 ,00`, `58 ,`. The point between thousands can come out as a space. Alone, what is
 * printed for the cents is an empty box, and a number alone is a code or a column's. */
const FIGURE = /^(-?\d{1,3}(?:[. ]?\d{3})*)\s*(?:,\s?00|,|00)$/;
const figureOf = ({ text }: Word) => {
  const found = FIGURE.exec(text)?.[1];
  return found === undefined ? undefined : Number(found.replace(/[. ]/g, ""));
};

/** A line's number is at the left edge, and its figures are on its row or just under it. */
const EDGE = 45;
const NEAR = 6;
/** The lines of the summary and of the taxes, before the ones about the year after. */
const LAST = { line: 83, result: 101 };
/** The taxes' lines have columns: what isn't given back and what is, what isn't taken and
 * what is. Each column has its number above the first line. */
const COLUMNS = { back: [2, 3], offset: [4], taken: [6, 7] } as const;

/** Reads a 730, or returns `undefined` when the PDF isn't one that it can read. */
export const parseFiled = (document: Document): Filed | undefined => {
  if (!isFiled(document)) return undefined;
  const words: ReadonlyArray<Word> = document.rows.flatMap(({ page, tokens, y }) =>
    tokens.map(({ text, x0 }) => ({ text, x0, page, y })),
  );
  const title = words.find(({ text }) => TITLE.test(text));
  if (title === undefined) return undefined;
  // "Redditi 2025" is beside the title, or in it.
  const year = Number(
    words
      .filter((word) => word.page === title.page && Math.abs(word.y - title.y) < NEAR)
      .flatMap(({ text }) => /Redditi\s?(20\d\d)/.exec(text)?.[1] ?? [])[0],
  );
  if (!Number.isInteger(year)) return undefined;

  const labels = words.filter(
    ({ page, text, x0 }) => page >= title.page && x0 < EDGE && /^\d{1,3}$/.test(text),
  );
  /** The figures of a line: the ones nearer to its number than to any other's. */
  const figuresOf = (label: Word) =>
    words.flatMap((word) => {
      const amount = figureOf(word);
      const near = word.page === label.page && Math.abs(word.y - label.y) <= NEAR;
      return amount === undefined || !near || word.x0 < EDGE ? [] : [{ x0: word.x0, amount }];
    });
  /** Where a column of who declares ends: at the name of the other one's. */
  const other = (page: number) =>
    Math.min(
      ...words.flatMap((word) => (word.page === page && word.text === "CONIUGE" ? word.x0 : [])),
    );

  const lines: Record<string, number> = {};
  const results: Record<string, number> = {};
  let offset = 0;
  /** Where each column of the taxes' lines starts, by its number. */
  let columns: ReadonlyArray<{ readonly number: number; readonly x0: number }> = [];
  for (const label of labels) {
    const number = Number(label.text);
    if (number > LAST.result) continue;
    const figures = figuresOf(label);
    if (number <= LAST.line) {
      // The first one on the row is of who declares, and the spouse's is further right.
      const own = figures
        .filter(({ x0 }) => x0 < other(label.page))
        .toSorted((a, b) => a.x0 - b.x0);
      const amount = own[0]?.amount ?? 0;
      if (amount !== 0) lines[label.text] = amount;
      continue;
    }
    // The numbers of the columns are on the row of the first of these lines.
    const above = words
      .filter(
        (word) =>
          word.page === label.page &&
          Math.abs(word.y - label.y) < 2 &&
          word.x0 > EDGE &&
          /^[1-7]$/.test(word.text),
      )
      .map((word) => ({ number: Number(word.text), x0: word.x0 }))
      .toSorted((a, b) => a.x0 - b.x0);
    if (above.length > 2) columns = above;
    const [last] = columns.slice(-1);
    if (last === undefined) continue;
    const columnOf = (x0: number) => columns.findLast((column) => column.x0 <= x0)?.number;
    const sum = (wanted: ReadonlyArray<number>) =>
      figures.reduce(
        (total, { amount, x0 }) => total + (wanted.includes(columnOf(x0) ?? 0) ? amount : 0),
        0,
      );
    const amount = sum(COLUMNS.back) - sum(COLUMNS.taken);
    if (amount !== 0) results[label.text] = amount;
    offset += sum(COLUMNS.offset);
  }
  return {
    year,
    file: document.file,
    path: document.path,
    hash: document.hash,
    lines,
    results,
    offset,
  };
};

/** Two returns of the same year are two versions of one. */
export const sameFiled = (a: Filed, b: Filed) => a.year === b.year;

/** What tells a return from the others, and its file's name: `730-2026`, with the year of the
 * form, as everybody calls it. */
export const filedKey = ({ year }: Pick<Filed, "year">) => `730-${year + 1}`;
export const isFiledKey = (key: string) => /^730-20\d\d$/.test(key);
export const filedTitle = ({ year }: Pick<Filed, "year">) => `730/${year + 1}`;

/** What a line of the 730-3, or several together, comes to in a return. */
export const lineOf = (filed: Filed, numbers: ReadonlyArray<number>) =>
  numbers.reduce((total, number) => total + (filed.lines[String(number)] ?? 0), 0);

/** Up to this, a tax is neither given back nor taken: the form has it in a column apart. */
export const TOO_LITTLE = 12;

/** What it comes to in all: positive is given back, negative is still to pay. */
export const totalOf = ({ results }: Filed) =>
  Object.values(results).reduce(
    (total, amount) => total + (Math.abs(amount) <= TOO_LITTLE ? 0 : amount),
    0,
  );
