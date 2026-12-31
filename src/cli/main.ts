import { version } from "../../package.json" with { type: "json" };
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, Layer, Logger, Option, Path, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { Comparison, FundYear, YearTotals } from "../domain/Analysis.ts";
import { Checked } from "../domain/Certificate.ts";
import { Status, View } from "../domain/Control.ts";
import { DeelStatus, INSTALL, LOGIN, NODE, TOKEN } from "../domain/Deel.ts";
import { csv, csvFile, lineRows, payslipRows } from "../domain/Export.ts";
import { AN_AMOUNT, typedAmount } from "../domain/Format.ts";
import { Overview, overview } from "../domain/News.ts";
import { Country, Payslip } from "../domain/Payslip.ts";
import { TaxReturn } from "../domain/TaxReturn.ts";
import * as Mcp from "./Mcp.ts";
import * as Output from "./Output.ts";
import { Payslips, type Replace } from "./Payslips.ts";
import { Check, Plugins, report, rows } from "./Plugins.ts";

const json = Flag.Boolean("json").pipe(
  Flag.withDescription("Print JSON instead of text"),
  Flag.withDefault(false),
);
const month = Argument.String("month").pipe(
  Argument.withDescription(
    "A month, written YYYY-MM, or YYYY-MM-2 for its second payslip. The latest by default",
  ),
  Argument.optional,
);

const WINDOWS = process.platform === "win32";

/** Prints `value` as JSON or with `text`. */
const print = <A, I>(
  schema: Schema.Codec<A, I>,
  value: A,
  asJson: boolean,
  text: (value: A) => string,
) =>
  asJson
    ? Schema.encodeEffect(Schema.fromJsonString(schema, { space: 2 }))(value).pipe(
        Effect.flatMap(Console.log),
      )
    : Console.log(text(value));

const list = Command.make(
  "list",
  { json },
  Effect.fn("cli.list")(function* ({ json }) {
    const { payslips, problems } = yield* (yield* Payslips).library;
    yield* json
      ? print(
          Schema.Array(Output.Listed),
          payslips.map((slip) => ({ ...Output.summarize(slip), path: slip.path })),
          true,
          String,
        )
      : Console.log(Output.list(payslips));
    yield* Effect.forEach(problems, (problem) => Console.error(`⚠︎ ${problem}`));
  }),
).pipe(Command.withDescription("List every payslip"));

const summary = Command.make(
  "overview",
  { json },
  Effect.fn("cli.overview")(function* ({ json }) {
    const library = yield* (yield* Payslips).library;
    yield* print(Overview, overview(library), json, Output.overview);
  }),
).pipe(
  Command.withDescription(
    "Print the latest net, the year so far, the next payslip and what needs a look",
  ),
);

const lines = Command.make(
  "lines",
  {
    words: Argument.String("words").pipe(
      Argument.withDescription(
        "Words to look for in a line's name, code or kind, without capitals or accents. Every line by default",
      ),
      Argument.atLeast(0),
    ),
    json,
  },
  Effect.fn("cli.lines")(function* ({ json, words }) {
    const { payslips } = yield* (yield* Payslips).library;
    const found = Output.linesFound(payslips, words.join(" "));
    yield* print(Schema.Array(Output.Line), found, json, Output.lines);
  }),
).pipe(Command.withDescription("Look for a line in all the payslips, with what it comes to"));

const show = Command.make(
  "show",
  { month, json },
  Effect.fn("cli.show")(function* ({ json, month }) {
    yield* print(Payslip, yield* (yield* Payslips).month(month), json, Output.details);
  }),
).pipe(Command.withDescription("Print every line of a payslip"));

const text = Command.make(
  "text",
  { month },
  Effect.fn("cli.text")(function* ({ month }) {
    yield* Console.log(yield* (yield* Payslips).text(month));
  }),
).pipe(Command.withDescription("Print the raw text of a payslip's PDF"));

const compare = Command.make(
  "compare",
  {
    to: month,
    from: Flag.String("with").pipe(
      Flag.withDescription("The month to compare with. The one before by default"),
      Flag.optional,
    ),
    json,
  },
  Effect.fn("cli.compare")(function* ({ from, json, to }) {
    const value = yield* (yield* Payslips).comparison(from, to);
    yield* print(Comparison, value, json, Output.comparison);
  }),
).pipe(Command.withDescription("Explain why the net changed"));

const years = Command.make(
  "years",
  { year: Argument.Int("year").pipe(Argument.optional), json },
  Effect.fn("cli.years")(function* ({ json, year }) {
    const value = yield* (yield* Payslips).years(year);
    const text = Option.isSome(year)
      ? (values: typeof value) => values.map(Output.yearSplit).join("\n")
      : Output.yearTotals;
    yield* print(Schema.Array(YearTotals), value, json, text);
  }),
).pipe(Command.withDescription("Print the totals of each year, or of one year by employer"));

const fund = Command.make(
  "fund",
  { year: Argument.Int("year").pipe(Argument.optional), json },
  Effect.fn("cli.fund")(function* ({ json, year }) {
    const value = yield* (yield* Payslips).fund(year);
    yield* print(FundYear, value, json, Output.fundYear);
  }),
).pipe(
  Command.withDescription("Check pension fund contributions against the deductible limit"),
  // Its name when Fon.Te. was the only fund.
  Command.withAlias("fonte"),
);

const certificates = Command.make(
  "cu",
  {
    year: Argument.Int("year").pipe(
      Argument.withDescription("The year of the income, which is the one before the form's"),
      Argument.optional,
    ),
    json,
  },
  Effect.fn("cli.cu")(function* ({ json, year }) {
    const found = yield* (yield* Payslips).certificates(year);
    yield* print(Schema.Array(Checked), found, json, Output.certificates);
  }),
).pipe(
  Command.withDescription(
    "Check each Certificazione Unica in the folder against the payslips of its year and employer",
  ),
);

/** An amount as the window takes it, so that `1.250` is the same in both. */
const amount = (name: string, says: string) =>
  Flag.String(name).pipe(
    Flag.filterMap(
      (text) => Option.fromUndefinedOr(typedAmount(text)),
      () => AN_AMOUNT,
    ),
    Flag.withDescription(says),
    Flag.optional,
  );

const estimate = Command.make(
  "730",
  {
    year: Argument.Int("year").pipe(
      Argument.withDescription(
        "The year of the income, which is the one before the form's. The latest that can be worked out by default",
      ),
      Argument.optional,
    ),
    medical: amount(
      "medical",
      "Your medical expenses of that year in euros, as line E1 of the 730 has them: their credit is worked out",
    ),
    credits: amount(
      "credits",
      "Your other tax credits for expenses and rent in euros, lines 28 to 33, 37 and 38 of the real 730-3 together, without the one of the medical expenses given with --medical",
    ),
    deductible: amount(
      "deductible",
      "Your deductible expenses in euros, line 13 of the real 730-3",
    ),
    resident: Flag.Literals("resident", Country.literals).pipe(
      Flag.withDescription(
        "Where you were resident for tax in that year, which a year with payslips of two countries needs: resident in Italy, the pay of the other country is declared too, with a credit for the tax paid there",
      ),
      Flag.optional,
    ),
    foreignTax: amount(
      "foreign-tax",
      "The tax paid for good in the other country, in euros, when it isn't the one withheld on the payslips",
    ),
    conventional: amount(
      "conventional",
      "The conventional pay of the work in the other country, in euros, for who stays abroad for more than 183 days in twelve months: it takes the place of the real pay, and the tax paid there counts in the same part",
    ),
    json,
  },
  Effect.fn("cli.730")(function* (given) {
    const { json, year } = given;
    const found = yield* (yield* Payslips).estimate(year, {
      medical: Option.getOrUndefined(given.medical),
      credits: Option.getOrUndefined(given.credits),
      deductible: Option.getOrUndefined(given.deductible),
      resident: Option.getOrUndefined(given.resident),
      foreignTax: Option.getOrUndefined(given.foreignTax),
      conventional: Option.getOrUndefined(given.conventional),
    });
    yield* print(TaxReturn, found, json, Output.taxReturn);
  }),
).pipe(
  Command.withDescription(
    "Estimate what a year's 730 should come to, to check the real one. It can't be filed",
  ),
);

const exported = Command.make(
  "export",
  {
    year: Argument.Int("year").pipe(Argument.optional),
    summary: Flag.Boolean("summary").pipe(
      Flag.withDescription("One row for each payslip, instead of one for each of its lines"),
      Flag.withDefault(false),
    ),
    english: Flag.Boolean("english").pipe(
      Flag.withDescription(
        "Commas between the columns and points in the amounts, for a spreadsheet set to English. By default they are semicolons and commas, as one set to Italian or Spanish expects",
      ),
      Flag.withDefault(false),
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("Write a new file instead, which Excel opens with its accents"),
      Flag.optional,
    ),
  },
  Effect.fn("cli.export")(function* ({ english, out, summary, year }) {
    const service = yield* Payslips;
    const { payslips, problems } = yield* service.those(year);
    const table = summary ? payslipRows(payslips) : lineRows(payslips);
    if (Option.isSome(out)) {
      const file = yield* service.write(out.value, csvFile(table, english));
      yield* Console.log(`${table.length - 1} righe scritte in ${file}`);
    } else {
      yield* Console.log(csv(table, english));
    }
    yield* Effect.forEach(problems, (problem) => Console.error(`⚠︎ ${problem}`));
  }),
).pipe(Command.withDescription("Print every line of every payslip as CSV, for a spreadsheet"));

const only = Flag.String("only").pipe(
  Flag.withDescription(
    "With --replace, a month whose PDF can be replaced. Repeat it for more. All of them by default",
  ),
  Flag.atLeast(0),
);
const allowed = (replace: boolean, only: ReadonlyArray<string>): Replace =>
  replace && only.length > 0 ? only : replace;

const add = Command.make(
  "add",
  {
    files: Argument.String("pdf").pipe(Argument.atLeast(1)),
    replace: Flag.Boolean("replace").pipe(
      Flag.withDescription("Replace a month's PDF. The old one goes to the Trash"),
      Flag.withDefault(false),
    ),
    only,
    json,
  },
  Effect.fn("cli.add")(function* ({ files, json, only, replace }) {
    const path = yield* Path.Path;
    const added = yield* (yield* Payslips).add(
      files.map((file) => path.resolve(file)),
      allowed(replace, only),
    );
    yield* print(Output.Placed, added, json, Output.placed);
  }),
).pipe(Command.withDescription("Copy payslip PDFs into the folder"));

const sync = Command.make(
  "sync",
  {
    replace: Flag.Boolean("replace").pipe(
      Flag.withDescription("Replace PDFs that differ from Deel's. The old ones go to the Trash"),
      Flag.withDefault(false),
    ),
    only,
    json,
  },
  Effect.fn("cli.sync")(function* ({ json, only, replace }) {
    const added = yield* (yield* Payslips).sync(allowed(replace, only));
    yield* print(Output.Placed, added, json, Output.placed);
  }),
).pipe(Command.withDescription("Download new payslips from Deel, through Deel's own command"));

/** What `native/src/daily.rs` has the system run once a day. */
const background = Command.make(
  "background",
  {},
  Effect.fn("cli.background")(function* () {
    yield* (yield* Payslips).background();
  }),
).pipe(Command.withDescription("Look for new payslips on Deel, and send a notification"));

const describeDeel = ({ account, error, node, version }: DeelStatus) =>
  [
    `Node.js: ${node ?? `non trovato (serve ${NODE} o successivo)`}`,
    `CLI di Deel: ${version ?? `non installata. Installala con: ${INSTALL}`}`,
    `Accesso: ${account === null ? `non effettuato. ${WINDOWS ? TOKEN : `Accedi con: ${LOGIN}`}` : `${account.name}, ${account.organization}`}`,
    ...(error === null ? [] : [`⚠︎ ${error}`]),
  ].join("\n");

const deel = Command.make(
  "deel",
  { json },
  Effect.fn("cli.deel")(function* ({ json }) {
    yield* print(DeelStatus, yield* (yield* Payslips).deel, json, describeDeel);
  }),
).pipe(Command.withDescription("Check what `sync` needs"));

const describe = (status: Status) =>
  !status.loaded
    ? `L'app non ha ancora letto la cartella.${WINDOWS ? "" : " Se macOS chiede l'accesso a Documenti, scegli Consenti."}`
    : [
        `Vista: ${status.view}`,
        `Mese: ${status.month ?? "–"} (confronto con ${status.compareWith ?? "–"})`,
        `Buste paga: ${status.payslips} in ${status.folder}`,
        ...status.problems.map((problem) => `⚠︎ ${problem}`),
      ].join("\n");

const open = Command.make(
  "open",
  {
    month,
    view: Flag.Literals("view", View.literals).pipe(
      Flag.withDescription("What to show"),
      Flag.optional,
    ),
    compareWith: Flag.String("with").pipe(
      Flag.withDescription("The month to compare with"),
      Flag.optional,
    ),
    json,
  },
  Effect.fn("cli.open")(function* ({ compareWith, json, month, view }) {
    const status = yield* (yield* Payslips).control(
      {
        type: "show",
        month: Option.getOrUndefined(month),
        view: Option.getOrUndefined(view),
        compareWith: Option.getOrUndefined(compareWith),
      },
      true,
    );
    yield* print(Status, status, json, describe);
  }),
).pipe(Command.withDescription("Show a month in the app, opening it if needed"));

const status = Command.make(
  "status",
  { json },
  Effect.fn("cli.status")(function* ({ json }) {
    const value = yield* (yield* Payslips).control({ type: "status" }, false);
    yield* print(Status, value, json, describe);
  }),
).pipe(Command.withDescription("Print what the open window shows"));

const js = Argument.String("plugin").pipe(Argument.withDescription("The plugin, a .js file"));
const pdfs = Argument.String("pdf").pipe(
  Argument.withDescription("PDFs to try it on. The payslip folder by default"),
  Argument.atLeast(0),
);

const pluginRows = Command.make(
  "rows",
  { pdf: Argument.String("pdf") },
  Effect.fn("cli.plugin.rows")(function* ({ pdf }) {
    const path = yield* Path.Path;
    yield* Console.log(rows(yield* (yield* Plugins).rows(path.resolve(pdf))));
  }),
).pipe(Command.withDescription("Print a PDF's rows, with where each word starts and ends"));

const pluginTest = Command.make(
  "test",
  { js, pdfs, json },
  Effect.fn("cli.plugin.test")(function* ({ js, json, pdfs }) {
    const path = yield* Path.Path;
    const checks = yield* (yield* Plugins).test(
      path.resolve(js),
      pdfs.map((pdf) => path.resolve(pdf)),
    );
    yield* print(Schema.Array(Check), checks, json, report);
  }),
).pipe(Command.withDescription("Try a plugin without installing it. --json has every line"));

const pluginAdd = Command.make(
  "add",
  { js, pdfs },
  Effect.fn("cli.plugin.add")(function* ({ js, pdfs }) {
    const path = yield* Path.Path;
    const { checks, to } = yield* (yield* Plugins).add(
      path.resolve(js),
      pdfs.map((pdf) => path.resolve(pdf)),
    );
    yield* Console.log(`${report(checks)}\n\nPlugin installato: ${to}`);
  }),
).pipe(Command.withDescription("Try a plugin, then install it or replace the one with its name"));

const pluginList = Command.make(
  "list",
  {},
  Effect.fn("cli.plugin.list")(function* () {
    const { folder, installed } = yield* (yield* Plugins).list;
    const names = installed.map(({ file, on }) => (on ? file : `${file} (disattivato)`));
    yield* Console.log(
      names.length === 0 ? `Nessun plugin in ${folder}` : [`${folder}:`, ...names].join("\n"),
    );
  }),
).pipe(
  Command.withDescription(
    "List the installed plugins. The app's settings turn them on and off, and remove them",
  ),
);

const plugin = Command.make("plugin").pipe(
  Command.withDescription("Teach the app to read other payslips"),
  Command.withSubcommands([pluginRows, pluginTest, pluginAdd, pluginList]),
);

const hidden = Command.make(
  "hidden",
  { json },
  Effect.fn("cli.hidden")(function* ({ json }) {
    yield* print(Schema.Boolean, yield* (yield* Payslips).hidden, json, (hides) =>
      hides ? "L'app nasconde gli importi." : "L'app mostra gli importi.",
    );
  }),
).pipe(
  Command.withDescription(
    "Say whether the app hides its figures, for what shows them outside its window",
  ),
);

const mcp = Command.make("mcp", {}, () => Layer.launch(Mcp.layer(version))).pipe(
  Command.withDescription("Run the MCP server over stdin and stdout"),
);

Command.make("quadra").pipe(
  Command.withDescription("Read your payslips and drive the Quadra app"),
  Command.withSubcommands([
    summary,
    list,
    show,
    lines,
    text,
    compare,
    years,
    fund,
    certificates,
    estimate,
    exported,
    add,
    sync,
    background,
    deel,
    open,
    status,
    hidden,
    plugin,
    mcp,
  ]),
  Command.run({ version }),
  // Standard output belongs to results and to the MCP protocol.
  Effect.catch((error) =>
    Console.error(`quadra: ${error.message}`).pipe(Effect.andThen(Effect.failSync(() => error))),
  ),
  Effect.provide(
    Layer.merge(Payslips.layer, Plugins.layer).pipe(Layer.provideMerge(BunServices.layer)),
  ),
  Effect.provideService(Logger.LogToStderr, true),
  BunRuntime.runMain({ disableErrorReporting: true }),
);
