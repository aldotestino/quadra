import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path, Schema } from "effect";
import packageJson from "../package.json" with { type: "json" };
import { type Color, type Colors, themeOf } from "../src/app/Theme.ts";
import * as Output from "../src/cli/Output.ts";
import { netOf, total } from "../src/domain/Analysis.ts";
import { type BriefLine, brief } from "../src/domain/Brief.ts";
import { costTotal, netTotal, RULES } from "../src/domain/Forecast.ts";
import { forecastItaly, type ItalianProfile } from "../src/domain/ForecastItaly.ts";
import { monthTitle, number } from "../src/domain/Format.ts";
import { glance, overview } from "../src/domain/News.ts";
import { type Category, type Payslip, sum } from "../src/domain/Payslip.ts";
import { placeById } from "../src/domain/Places.ts";
import { DEMO, type Printed } from "./payslips.ts";

// Builds the site into `dist/site`: `bun site/build.ts`. Its figures come from the app's
// own code, with made-up payslips, and its colors from the app's theme.
//
// A disk image in `dist/site/download` is what "Scarica" gives, with the version in its
// name. Without one, it leads to the latest release.

const RELEASES = "https://github.com/aldotestino/buste-paga/releases/latest";
const OUT = "dist/site";

class SiteError extends Schema.TaggedError<SiteError, { readonly brand: unique symbol }>()(
  "SiteError",
  { message: Schema.String },
) {}

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** The apostrophe of printed text, in the words that are written with a plain one. */
const typeset = (text: string) => text.replace(/(\p{L})'(?=\p{L})/gu, "$1’");

/** An amount, which the page's eye can hide. */
const figure = (value: string) => `<span class="f">${value}</span>`;
const euro = (value: number, decimals = 2) =>
  `${figure((value > 0 ? "" : "−") + number(Math.abs(value), decimals, true))}&nbsp;€`;
/** The same for a sentence written by the app. */
const hideable = (text: string) =>
  escaped(text).replace(
    /([+−]?\d[\d.]*(?:,\d+)?)\s?€/g,
    (_, value: string) => `${figure(value)}&nbsp;€`,
  );

// Its colors.

const variables = (isDark: boolean) =>
  Object.entries(themeOf(isDark))
    .map(([name, color]) => `--${name}: ${color};`)
    .join(" ");
const COLORS = `:root { ${variables(false)} }
@media (prefers-color-scheme: dark) { :root { ${variables(true)} } }`;

const COLOR_OF: Partial<Record<Category, keyof Colors>> = {
  social: "social",
  fund: "fund",
  irpef: "irpef",
  yearEnd: "irpef",
  local: "local",
  tax730: "tax730",
};
const colorOf = (category: Category): `var(--${string})` => `var(--${COLOR_OF[category] ?? "one"})`;

// "Una busta paga, tradotta": the lines as they are printed, and what the app says of them.

const EXTRA = /13ma|14ma/;
/** Which of the short lines a printed one is part of. */
const partOf = (lines: ReadonlyArray<BriefLine>, { category, label }: Printed) =>
  lines.findIndex(
    (line) =>
      line.category === category &&
      (category !== "pay" || EXTRA.test(label) === /13/.test(line.name)),
  );

const translated = (slip: Payslip, printed: ReadonlyArray<Printed>) => {
  const { added, taken } = brief(slip);
  const short = [...added, ...taken];
  const lines = printed.filter(({ category }) => !category.startsWith("memo"));
  return {
    before: lines.length,
    after: short.length,
    lines: lines
      .map(
        (line) =>
          `<li data-part="${partOf(short, line)}" data-amount="${Math.abs(line.amount)}"><code>${line.code}</code><span>${escaped(line.label)}</span><b>${euro(Math.abs(line.amount))}</b></li>`,
      )
      .join("\n"),
    parts: short
      .map(
        ({ amount, category, name, note }, i) =>
          `<li data-part="${i}" style="--color: ${colorOf(category)}"><div><h3>${escaped(name)}</h3><b>${euro(amount)}</b></div><p>${typeset(escaped(note))}</p></li>`,
      )
      .join("\n"),
  };
};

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

const salaries = () => ({
  lowest: LOWEST,
  step: STEP,
  /** Net without surtaxes, contributions, IRPEF and the company's cost. */
  years: SALARIES.map((ral) => {
    const months = yearWith(ral, null);
    return [
      Math.round(netTotal(months)),
      takenIn(months, "social"),
      takenIn(months, "irpef", "yearEnd"),
      Math.round(costTotal(months)),
    ];
  }),
  towns: Object.fromEntries(
    TOWNS.map((town) => [town, SALARIES.map((ral) => takenIn(yearWith(ral, town), "local"))]),
  ),
});

const townChoices = TOWNS.map((id) => {
  const place = placeById(id);
  return `<option value="${id}"${id.startsWith("MILANO") ? " selected" : ""}>${place?.town ?? id}</option>`;
}).join("");

// The widget, and the columns behind the last part.

const bars = (nets: ReadonlyArray<number>) => {
  const most = Math.max(...nets);
  return nets.map((net) => `<i style="height: ${((net / most) * 100).toFixed(1)}%"></i>`).join("");
};

const toneOf = (up: boolean | null) => (up === null ? "" : up ? " up" : " down");

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const slips = DEMO.map(({ slip }) => slip);
  const last = DEMO.at(-1);
  const shown = glance(slips);
  if (last === undefined || shown === null || shown.year === null || shown.next === null) {
    return yield* new SiteError({ message: "the made-up payslips are missing" });
  }

  const downloads = path.join(OUT, "download");
  yield* fs.makeDirectory(downloads, { recursive: true });
  const image = (yield* fs.readDirectory(downloads)).find((file) => file.endsWith(".dmg"));
  const version = image?.match(/\d+\.\d+\.\d+/)?.[0] ?? packageJson.version;

  const { after, before, lines, parts } = translated(last.slip, last.lines);
  const values: Record<string, string> = {
    version,
    year: `${YEAR}`,
    download: image === undefined ? RELEASES : `download/${image}`,
    colors: COLORS,
    lightBackground: themeOf(false).background satisfies Color,
    darkBackground: themeOf(true).background satisfies Color,
    payslips: `${slips.length}`,
    before: `${before}`,
    after: `${after}`,
    lines,
    parts,
    month: monthTitle(last.slip),
    employer: escaped(last.job.employer),
    net: euro(netOf(last.slip)),
    towns: townChoices,
    salaries: yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(salaries()),
    terminal: hideable(Output.overview(overview({ payslips: slips, checks: [], problems: [] }))),
    widgetMonth: shown.month,
    widgetNet: hideable(shown.net),
    widgetChange: hideable(shown.change?.text ?? ""),
    widgetTone: toneOf(shown.change?.up ?? null),
    widgetBars: bars(shown.bars.map(({ net }) => net)),
    yearTitle: shown.year.title,
    yearNet: hideable(shown.year.net),
    yearNote: hideable(shown.year.note),
    yearTone: toneOf(shown.year.up),
    nextTitle: shown.next.title,
    nextNet: hideable(shown.next.net),
    nextNote: hideable(shown.next.note),
    nextTone: toneOf(shown.next.up),
    columns: bars(slips.map(netOf)),
  };
  const missing = new Set<string>();
  const page = typeset(yield* fs.readFileString("site/index.html")).replace(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => {
      const value = values[name];
      if (value === undefined) missing.add(name);
      return value ?? "";
    },
  );
  if (missing.size > 0) {
    return yield* new SiteError({ message: `index.html asks for ${[...missing].join(", ")}` });
  }

  const script = yield* Effect.promise(() =>
    Bun.build({ entrypoints: ["site/page.js"], target: "browser", minify: true, outdir: OUT }),
  );
  if (!script.success)
    return yield* new SiteError({ message: script.logs.map(({ message }) => message).join("\n") });
  yield* fs.writeFileString(path.join(OUT, "index.html"), page);
  for (const file of ["style.css", "icon.png", "card.png"]) {
    yield* fs.copyFile(path.join("site", file), path.join(OUT, file));
  }
  yield* fs.makeDirectory(path.join(OUT, "shots"), { recursive: true });
  for (const file of yield* fs.readDirectory("site/shots")) {
    if (file.endsWith(".webp")) {
      yield* fs.copyFile(path.join("site/shots", file), path.join(OUT, "shots", file));
    }
  }
  yield* Console.log(`Site ${version} in ${OUT}, download from ${values["download"]}`);
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
