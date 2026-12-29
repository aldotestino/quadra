import { categoriesOf, type Month, monthsOf } from "./Analysis.ts";
import { type Category, type Payslip, sum } from "./Payslip.ts";

// A payslip's lines across all the payslips: where each one is, and what it comes to.

/** A line in one payslip. */
export interface Entry {
  readonly slip: Payslip;
  /** Where it is among that payslip's lines. */
  readonly index: number;
  readonly amount: number;
}

/** A line as the payslips write it, in every payslip that has it. */
export interface Line {
  /** Its kind and its name, the same however a payslip spells it. */
  readonly key: string;
  /** As most payslips write it. */
  readonly label: string;
  readonly category: Category;
  /** The codes it has, for the payslips that print one. */
  readonly codes: ReadonlyArray<string>;
  /** In order of time. A payslip can have it more than once. */
  readonly entries: ReadonlyArray<Entry>;
  /** How many payslips have it. */
  readonly count: number;
  readonly total: number;
}

/** The kinds of line in the order a payslip lists them, as these payslips call them. The
 * last two are what goes to the pension fund without passing through the net. */
export const kindsOf = (
  payslips: ReadonlyArray<Payslip>,
): ReadonlyArray<readonly [Category, string]> => [
  ...categoriesOf(payslips),
  ["memoEmployer", "Versato al fondo dall'azienda (non nel netto)"],
  ["memoTfr", "TFR versato al fondo (non nel netto)"],
];

/** Without capitals, accents or extra spaces, so that "CONTRIBUTI  INPS" is "Contributi
 * Inps" and "indennita'" is found by "indennità". */
export const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const mostCommon = (texts: ReadonlyArray<string>) => {
  const times = new Map<string, number>();
  for (const text of texts) times.set(text, (times.get(text) ?? 0) + 1);
  // The first one written, among those written most.
  return [...times].reduce((best, next) => (next[1] > best[1] ? next : best), ["", 0])[0];
};

/** Every line of the payslips. A line of the same kind with the same name is one, whatever
 * its capitals. The ones that move most money come first, as their totals show. */
export const linesOf = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<Line> => {
  const found = new Map<string, Array<Entry>>();
  for (const slip of payslips) {
    slip.items.forEach((item, index) => {
      const key = `${item.category}:${folded(item.label)}`;
      found.set(key, [...(found.get(key) ?? []), { slip, index, amount: item.amount }]);
    });
  }
  return [...found]
    .map(([key, entries]): Line => {
      const items = entries.flatMap(({ index, slip }) => slip.items[index] ?? []);
      return {
        key,
        label: mostCommon(items.map((item) => item.label.replace(/\s+/g, " ").trim())),
        category: items[0]?.category ?? "other",
        codes: [...new Set(items.map((item) => item.code).filter((code) => code !== ""))],
        entries,
        count: new Set(entries.map(({ slip }) => slip.key)).size,
        total: sum(entries.map(({ amount }) => amount)),
      };
    })
    .toSorted(
      (a, b) =>
        Math.abs(b.total) - Math.abs(a.total) ||
        b.count - a.count ||
        a.label.localeCompare(b.label, "it"),
    );
};

/** The lines that have every word of the text: in their name, at the start of a code, or
 * in what their kind is called (`names`). Without a text, all of them. */
export const search = (
  lines: ReadonlyArray<Line>,
  text: string,
  names: Partial<Record<Category, string>> = {},
): ReadonlyArray<Line> => {
  const words = folded(text).split(" ").filter(Boolean);
  if (words.length === 0) return lines;
  return lines.filter(({ category, codes, label }) => {
    const where = folded(`${label} ${names[category] ?? ""}`);
    return words.every(
      (word) => where.includes(word) || codes.some((code) => folded(code).startsWith(word)),
    );
  });
};

/** A line in a month. */
export interface InMonth {
  readonly month: Month;
  /** What it comes to in the month's payslips. Zero when none has it. */
  readonly value: number;
  /** Where the month has it: the last time, in the payslip that does. */
  readonly entry: Entry | undefined;
}

/** A line in every month that has a payslip, with it or without. */
export const byMonth = (payslips: ReadonlyArray<Payslip>, line: Line): ReadonlyArray<InMonth> =>
  monthsOf(payslips).map((month) => {
    const entries = line.entries.filter(({ slip }) =>
      month.payslips.some((known) => known.key === slip.key),
    );
    return { month, value: sum(entries.map(({ amount }) => amount)), entry: entries.at(-1) };
  });
