import { Schema } from "effect";
import * as Output from "../../src/cli/Output.ts";
import {
  before,
  Comparison,
  compare,
  FundYear,
  fundYear,
  read,
  YearTotals,
  years,
} from "../../src/domain/Analysis.ts";
import { COUNTRIES } from "../../src/domain/Countries.ts";
import { csv, lineRows, payslipRows } from "../../src/domain/Export.ts";
import { Overview, overview } from "../../src/domain/News.ts";
import { Payslip } from "../../src/domain/Payslip.ts";
import { documentOf } from "../paper.ts";
import { DEMO } from "../payslips.ts";

// The `buste-paga` command, for the page's terminal. `src/cli/main.ts` needs Bun and the
// native side, so what is written again here is only which function answers each command.
// Those are the same, and so is what prints them. The payslips are the made-up ones.

const documents = DEMO.map((demo) => documentOf(demo, "~/Documenti/payslips"));
const library = read(documents, []);
const { payslips } = library;

interface Asked {
  readonly words: ReadonlyArray<string>;
  readonly flags: ReadonlyMap<string, string>;
}
interface Answer {
  readonly says: string;
  /** What comes after its name. */
  readonly takes?: string;
  /** The ones that it has besides `--json`, and whether each one has a value. */
  readonly flags?: Readonly<Record<string, boolean>>;
  readonly run: (asked: Asked) => string;
}

const refused = (text: string) => `buste-paga: ${text}`;

const print = <A, I>(
  { flags }: Asked,
  schema: Schema.Codec<A, I>,
  value: A,
  text: (value: A) => string,
) =>
  flags.has("json")
    ? Schema.encodeSync(Schema.fromJsonString(schema, { space: 2 }))(value)
    : text(value);

const withMonth = (key: string | undefined, then: (slip: Payslip) => string) => {
  const slip = key === undefined ? payslips.at(-1) : payslips.find((known) => known.key === key);
  return slip === undefined
    ? refused(`No payslip for ${key}. Months are written YYYY-MM`)
    : then(slip);
};
const withYear = (word: string | undefined, then: (year: number | undefined) => string) =>
  word === undefined || /^\d+$/.test(word)
    ? then(word === undefined ? undefined : Number(word))
    : refused(
        `Invalid value for argument <year>: "${word}". Expected a string representing a finite number`,
      );

const ANSWERS: Readonly<Record<string, Answer>> = {
  overview: {
    says: "Print the latest net, the year so far, the next payslip and what needs a look",
    run: (asked) => print(asked, Overview, overview(library), Output.overview),
  },
  list: {
    says: "List every payslip",
    run: (asked) =>
      asked.flags.has("json")
        ? print(
            asked,
            Schema.Array(Output.Listed),
            payslips.map((slip) => ({ ...Output.summarize(slip), path: slip.path })),
            String,
          )
        : Output.list(payslips),
  },
  show: {
    says: "Print every line of a payslip",
    takes: "[<month>]",
    run: (asked) =>
      withMonth(asked.words[0], (slip) => print(asked, Payslip, slip, Output.details)),
  },
  lines: {
    says: "Look for a line in all the payslips, with what it comes to",
    takes: "[<words...>]",
    run: (asked) =>
      print(
        asked,
        Schema.Array(Output.Line),
        Output.linesFound(payslips, asked.words.join(" ")),
        Output.lines,
      ),
  },
  text: {
    says: "Print the raw text of a payslip's PDF",
    takes: "[<month>]",
    run: ({ words }) =>
      withMonth(words[0], (slip) => documents.find(({ path }) => path === slip.path)?.text ?? ""),
  },
  compare: {
    says: "Explain why the net changed",
    takes: "[<month>]",
    flags: { with: true },
    run: (asked) =>
      withMonth(asked.words[0], (to) => {
        const compared = (from: Payslip) =>
          print(asked, Comparison, compare(from, to), Output.comparison);
        const wanted = asked.flags.get("with");
        if (wanted !== undefined) return withMonth(wanted, compared);
        const previous = before(payslips, to);
        return previous === undefined
          ? refused(`Nothing comes before ${to.key}`)
          : compared(previous);
      }),
  },
  years: {
    says: "Print the totals of each year, or of one year by employer",
    takes: "[<year>]",
    run: (asked) =>
      withYear(asked.words[0], (wanted) => {
        const found = years(payslips).filter(({ year }) => wanted === undefined || year === wanted);
        if (found.length === 0) return refused(`No payslips for ${wanted}`);
        return print(
          asked,
          Schema.Array(YearTotals),
          found,
          wanted === undefined
            ? Output.yearTotals
            : (values) => values.map(Output.yearSplit).join("\n"),
        );
      }),
  },
  fund: {
    says: "Check pension fund contributions against the deductible limit",
    takes: "[<year>]",
    run: (asked) =>
      withYear(asked.words[0], (year) => {
        const italian = payslips.filter(({ country }) => COUNTRIES[country].fund);
        const wanted = year ?? italian.at(-1)?.year;
        return wanted === undefined || !italian.some((slip) => slip.year === wanted)
          ? refused(`No Italian payslips for ${wanted}`)
          : print(asked, FundYear, fundYear(italian, wanted), Output.fundYear);
      }),
  },
  cu: {
    says: "Check each Certificazione Unica in the folder against the payslips of its year and employer",
    takes: "[<year>]",
    // There is none among the made-up payslips.
    run: (asked) =>
      withYear(asked.words[0], () => (asked.flags.has("json") ? "[]" : Output.certificates([]))),
  },
  export: {
    says: "Print every line of every payslip as CSV, for a spreadsheet",
    takes: "[<year>]",
    flags: { summary: false, english: false },
    run: ({ flags, words }) =>
      withYear(words[0], (wanted) => {
        const those = payslips.filter(({ year }) => wanted === undefined || year === wanted);
        return those.length === 0
          ? refused(`No payslips for ${wanted}`)
          : csv(flags.has("summary") ? payslipRows(those) : lineRows(those), flags.has("english"));
      }),
  },
};
/** What needs the app, its folder or the network. */
const ELSEWHERE = [
  "add",
  "sync",
  "background",
  "deel",
  "open",
  "status",
  "hidden",
  "plugin",
  "mcp",
];

const usage = (name: string, { flags = {}, says, takes = "" }: Answer) =>
  [
    `DESCRIPTION\n  ${says}`,
    `USAGE\n  buste-paga ${name} [flags] ${takes}`.trimEnd(),
    `FLAGS\n${[...Object.keys(flags), "json"].map((flag) => `  --${flag}`).join("\n")}`,
  ].join("\n\n");
const HELP = [
  "DESCRIPTION\n  Read your payslips and drive the Buste Paga app",
  "USAGE\n  buste-paga <subcommand> [flags]",
  `SUBCOMMANDS\n${Object.entries(ANSWERS)
    .map(([name, { says }]) => `  ${name.padEnd(10)}${says}`)
    .join("\n")}`,
  `Solo con l'app installata: ${ELSEWHERE.join(", ")}.`,
].join("\n\n");

/** The words after a command's name, apart from its flags. */
const asked = (rest: ReadonlyArray<string>, takes: Readonly<Record<string, boolean>>) => {
  const words: Array<string> = [];
  const flags = new Map<string, string>();
  let unknown: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i] ?? "";
    const [, name, value] = /^--([a-z]+)(?:=(.*))?$/.exec(word) ?? [];
    if (name === undefined && !word.startsWith("-")) words.push(word);
    else if (name === undefined || !(name in takes)) unknown ??= word;
    else if (takes[name] === true) flags.set(name, value ?? rest[++i] ?? "");
    else flags.set(name, "");
  }
  return { words, flags, unknown };
};

const bustePaga = (rest: ReadonlyArray<string>, version: string) => {
  const [name = "--help", ...after] = rest;
  if (name === "--version" || name === "-v") return `buste-paga v${version}`;
  if (name === "--help" || name === "-h") return HELP;
  if (ELSEWHERE.includes(name)) return refused(`${name} funziona solo con l'app installata.`);
  const known = name === "fonte" ? "fund" : name;
  const answer = Object.hasOwn(ANSWERS, known) ? ANSWERS[known] : undefined;
  if (answer === undefined)
    return `${HELP}\n\nERROR\n  Unknown subcommand "${name}" for "buste-paga"`;
  if (after.includes("--help") || after.includes("-h")) return usage(known, answer);
  const { unknown, ...rests } = asked(after, { json: false, ...answer.flags });
  return unknown === undefined
    ? answer.run(rests)
    : `${usage(known, answer)}\n\nERROR\n  Unrecognized flag: ${unknown} in command buste-paga ${known}`;
};

/** Its words. Quotes keep some together, as in a shell. */
const wordsOf = (line: string) =>
  Array.from(line.matchAll(/(?:"[^"]*"|'[^']*'|\S)+/g), ([word]) =>
    word.replace(
      /"([^"]*)"|'([^']*)'/g,
      (_, double?: string, single?: string) => double ?? single ?? "",
    ),
  );

/** What a line typed in the terminal prints. */
export const answer = (line: string, version: string): string => {
  const [name = "", ...rest] = wordsOf(line);
  switch (name) {
    case "":
      return "";
    case "buste-paga":
      return bustePaga(rest, version);
    case "ls":
      return payslips.map(({ file }) => file).join("\n");
    case "help":
      return HELP;
    default:
      return Object.hasOwn(ANSWERS, name)
        ? `zsh: command not found: ${name}\nProva con: buste-paga ${line.trim()}`
        : `zsh: command not found: ${name}`;
  }
};
