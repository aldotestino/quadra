import packageJson from "../package.json" with { type: "json" };
import type { Colors } from "../src/app/Theme.ts";
import * as Output from "../src/cli/Output.ts";
import { netOf, total } from "../src/domain/Analysis.ts";
import { type BriefLine, brief } from "../src/domain/Brief.ts";
import { costTotal, netTotal, RULES } from "../src/domain/Forecast.ts";
import { forecastItaly, type ItalianProfile } from "../src/domain/ForecastItaly.ts";
import { monthTitle, number } from "../src/domain/Format.ts";
import { glance, overview } from "../src/domain/News.ts";
import { byMonth, find } from "../src/domain/Lines.ts";
import { type Category, type Payslip, sum } from "../src/domain/Payslip.ts";
import { placeById } from "../src/domain/Places.ts";
import type { Data } from "./page/Data.ts";
import { paperOf } from "./paper.ts";
import { DEMO, type Printed } from "./payslips.ts";

// What the page says that comes from the app's own code, with made-up payslips.

/** `site.yml` gives the one that is out, in case the release of a newer one failed. */
export const VERSION = Bun.env["VERSION"] ?? packageJson.version;

/** The apostrophe of printed text, in the words that are written with a plain one. */
const typeset = (text: string) => text.replace(/(\p{L})'(?=\p{L})/gu, "$1’");
const euro = (value: number) => `${value > 0 ? "" : "−"}${number(Math.abs(value), 2, true)} €`;

const COLOR_OF: Partial<Record<Category, keyof Colors>> = {
  social: "social",
  fund: "fund",
  memoEmployer: "fund",
  memoTfr: "fund",
  irpef: "irpef",
  yearEnd: "irpef",
  local: "local",
  tax730: "tax730",
};
const colorOf = (category: Category) => `var(--${COLOR_OF[category] ?? "one"})`;

const EXTRA = /13ma|14ma/;
/** Which of the short lines a printed one is part of. */
const partOf = (lines: ReadonlyArray<BriefLine>, { category, label }: Printed) =>
  lines.findIndex(
    (line) =>
      line.category === category &&
      (category !== "pay" || EXTRA.test(label) === /13/.test(line.name)),
  );

// "E se cambiasse la RAL?": a year for every salary, as "Previsione" works it out.

const TOWNS = [
  "BARI;BA",
  "BOLOGNA;BO",
  "MILANO;MI",
  "NAPOLI;NA",
  "PALERMO;PA",
  "ROMA;RM",
  "TORINO;TO",
];
const LOWEST = 15_000;
const HIGHEST = 100_000;
const STEP = 500;
/** One step of 1.000 € over the highest, to say what more would leave. */
const SALARIES = Array.from({ length: (HIGHEST - LOWEST) / STEP + 3 }, (_, i) => LOWEST + i * STEP);

const YEAR = RULES.it.last;
/** That year for who has had the same job for two years, so that surtaxes have settled. */
const yearWith = (ral: number, town: string | null) => {
  const profile: ItalianProfile = {
    country: "it",
    ral,
    salaries: 14,
    place: town === null ? null : (placeById(town) ?? null),
    fund: {
      name: null,
      rate: 0,
      employerRate: 0,
      tfrRate: 0,
      alone: { employerRate: 0, tfrRate: 0 },
    },
  };
  return forecastItaly([], { year: YEAR - 3, month: 12 }, profile, 36).slice(24);
};
const takenIn = (months: ReadonlyArray<Payslip>, ...categories: ReadonlyArray<Category>) =>
  Math.round(-sum(months.map((slip) => total(slip, ...categories))));

/** What a payslip is made of, from the net on. What it gives back isn't there. */
const partsOf = (slip: Payslip) =>
  [
    { name: "Netto", color: "var(--net)", value: netOf(slip) },
    { name: "Contributi", color: "var(--social)", value: takenIn([slip], "social") },
    { name: "Fondo pensione", color: "var(--fund)", value: takenIn([slip], "fund") },
    { name: "IRPEF", color: "var(--irpef)", value: takenIn([slip], "irpef", "yearEnd") },
    { name: "Addizionali", color: "var(--local)", value: takenIn([slip], "local") },
  ].filter(({ value }) => value > 0);

const toneOf = (up: boolean | null) => (up === null ? "" : up ? "up" : "down");

/** Null without payslips, which never happens. */
export const dataOf = (): Data | null => {
  const slips = DEMO.map(({ slip }) => slip);
  const last = DEMO.at(-1);
  const shown = glance(slips);
  if (last === undefined || shown === null || shown.year === null || shown.next === null) {
    return null;
  }
  const { added, taken } = brief(last.slip);
  const short = [...added, ...taken];
  const { kinds, listed } = find(slips, "");
  const names = new Map(kinds);
  return {
    version: VERSION,
    year: YEAR,
    employer: last.job.employer,
    month: monthTitle(last.slip),
    net: euro(netOf(last.slip)),
    lines: last.lines
      .filter(({ category }) => !category.startsWith("memo"))
      .map((line) => ({
        code: line.code,
        label: line.label,
        amount: euro(line.amount),
        value: Math.abs(line.amount),
        part: partOf(short, line),
      })),
    parts: short.map(({ amount, category, name, note }) => ({
      name,
      note: typeset(note),
      amount: euro(amount),
      color: colorOf(category),
    })),
    split: partsOf(last.slip),
    paper: paperOf(last),
    salaries: {
      lowest: LOWEST,
      step: STEP,
      years: SALARIES.map((ral) => {
        const months = yearWith(ral, null);
        return [
          Math.round(netTotal(months)),
          takenIn(months, "social"),
          takenIn(months, "irpef", "yearEnd"),
          Math.round(costTotal(months)),
        ];
      }),
      towns: TOWNS.map((id) => ({
        id,
        name: placeById(id)?.town ?? id,
        local: SALARIES.map((ral) => takenIn(yearWith(ral, id), "local")),
      })),
    },
    terminal: Output.overview(overview({ payslips: slips, checks: [], problems: [] })),
    widget: {
      last: {
        title: shown.month,
        net: shown.net,
        note: shown.change?.text ?? "",
        tone: toneOf(shown.change?.up ?? null),
      },
      year: { ...shown.year, tone: toneOf(shown.year.up) },
      next: { ...shown.next, tone: toneOf(shown.next.up) },
    },
    history: listed.map((line) => ({
      label: typeset(line.label),
      category: line.category,
      kind: names.get(line.category) ?? "",
      codes: line.codes,
      color: colorOf(line.category),
      count: line.count,
      total: line.total,
      values: byMonth(slips, line).map(({ value }) => value),
    })),
    months: slips.map((slip) => ({
      name: monthTitle(slip),
      net: euro(netOf(slip)),
      parts: partsOf(slip).map(({ color, value }) => ({ color, value })),
    })),
  };
};
