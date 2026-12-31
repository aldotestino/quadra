import { Context, Effect, Layer, Option, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import { Comparison, FundYear, YearTotals } from "../domain/Analysis.ts";
import { Checked } from "../domain/Certificate.ts";
import { Status, View } from "../domain/Control.ts";
import { Overview, overview } from "../domain/News.ts";
import { Category, Country } from "../domain/Payslip.ts";
import { TaxReturn } from "../domain/TaxReturn.ts";
import { Line, linesFound, Placed, summarize, Summary } from "./Output.ts";
import { Payslips } from "./Payslips.ts";

const Month = Schema.String.annotate({
  description:
    "A month, written YYYY-MM. When it has payslips from more than one employer, the others are YYYY-MM-2 and so on, as list_payslips says",
});
const Only = Schema.Array(Schema.String).annotate({
  description: "With `replace`, the months whose PDF can be replaced, as `waiting` has them",
});
const Failure = Schema.Struct({ message: Schema.String });

/** For tools that only read files on this computer. */
const reads = Context.make(Tool.Readonly, true).pipe(
  Context.add(Tool.Destructive, false),
  Context.add(Tool.OpenWorld, false),
);

const Details = Schema.Struct({
  ...Summary.fields,
  file: Schema.String,
  lines: Schema.Array(
    Schema.Struct({
      code: Schema.String,
      label: Schema.String,
      category: Category,
      amount: Schema.Number,
    }),
  ),
});

const tools = Toolkit.make(
  Tool.make("list_payslips", {
    description:
      "Lists every payslip with its country (Italy or Spain), employer, net, gross, deductions, RAL (yearly gross salary), holiday hours left and pension fund, with what the employee and the employer pay to it in percent, plus anything that needs attention: missing months, lines that don't add up to the printed net, unknown lines. Amounts are euros.",
    success: Schema.Struct({
      payslips: Schema.Array(Summary),
      problems: Schema.Array(Schema.String),
    }),
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("get_overview", {
    description:
      "Returns the latest payslip's net, the year's net so far against the same months of the year before, the net that the forecast expects of the next payslip, and what needs attention. `next` is null after a job's last payslip, or when the payslips don't tell the salary. Notes are in Italian.",
    success: Overview,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("search_lines", {
    description:
      "Looks for a line in all the payslips, such as a tax, a bonus or a refund. Returns what each one comes to in all of them and its amount in each payslip that has it. Every word has to be in the line's name, at the start of its code or in what its kind is called in Italian, without capitals or accents. Lines are named in the payslips' language. Without words, returns every line, which is long.",
    parameters: Schema.Struct({ words: Schema.optionalKey(Schema.String) }),
    success: Schema.Struct({ lines: Schema.Array(Line) }),
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("get_payslip", {
    description:
      "Returns every line of one payslip. Negative amounts lower the net. The categories memoEmployer and memoTfr are paid by the employer to the pension fund and are not part of the net.",
    parameters: Schema.Struct({ month: Schema.optionalKey(Month) }),
    success: Details,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("get_payslip_text", {
    description:
      "Returns the raw text of one payslip's PDF, for details the parsed lines leave out.",
    parameters: Schema.Struct({ month: Schema.optionalKey(Month) }),
    success: Schema.String,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("compare_payslips", {
    description:
      "Explains why the net changed between two months, by category, with the main reasons in Italian. Compares the latest month with the one before it by default.",
    parameters: Schema.Struct({ from: Schema.optionalKey(Month), to: Schema.optionalKey(Month) }),
    success: Comparison,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("get_year_totals", {
    description:
      "Returns yearly totals by category, with the net and what the employer paid to the pension fund. `employers` splits each year by employer, with its country: Italian and Spanish taxes follow different rules, so don't present their sum as one country's.",
    success: Schema.Struct({ years: Schema.Array(YearTotals) }),
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("get_fund_status", {
    description:
      "For Italian payslips only. Returns a year's contributions to the pension fund, month by month, against the yearly tax-deductible limit, which is null for a fund without one. The latest year by default.",
    parameters: Schema.Struct({ year: Schema.optionalKey(Schema.Int) }),
    success: FundYear,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("check_certificates", {
    description:
      "For Italy only. Returns each Certificazione Unica (CU) in the folder, the yearly certificate that an employer gives, held against the payslips of the same employer and year: for each amount that both have, what the certificate says, what the payslips add up to, and whether they agree. `agrees` is null when the payslips have no line for an amount, or only a part of it: that isn't a discrepancy. One can be about a fee instead of a job: it has no payslips, and `notes` say what it is for and which return it goes in. `year` is the year of the income, one before the form's. Every year by default.",
    parameters: Schema.Struct({ year: Schema.optionalKey(Schema.Int) }),
    success: Schema.Struct({ certificates: Schema.Array(Checked) }),
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("estimate_tax_return", {
    description:
      "For Italy only. Estimates what the modello 730 of a year should come to, from the CUs and, for an employer without one, from the payslips. It is only for checking a real 730: it isn't a tax return, can't be filed and isn't tax advice, so say so. `steps` follow the 730-3, with its line numbers where they are known. In `results` and `total` a positive amount is given back and a negative one is still to pay. It knows employment income, and occasional fees that have a CU, only: pass what the person spent on health in `medical`, their other credits in `credits` and their deductible expenses in `deductible`, and read `notes` for what is left out. A year with payslips of two countries fails until `resident` says where the person was resident for tax, which is theirs to say: ask them, don't guess. Resident in Italy, the pay of the other country is declared too, with a credit for the tax paid there, and `abroad` has both. When the real 730 of that year is in the folder, as the PDF that the tax office gives back, `real` says how the two compare, `filed` has what the real one says on the lines of each step, and the person's own expenses are the real one's unless they are passed. `year` is the year of the income, one before the form's: the latest that can be worked out by default. Fails, saying why, when the year can't be worked out.",
    parameters: Schema.Struct({
      year: Schema.optionalKey(Schema.Int),
      medical: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "Medical expenses of the year in euros, as line E1 of the 730 has them. The expenses, not the credit: the credit is worked out",
        }),
      ),
      credits: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "The other tax credits for expenses and rent in euros, lines 28 to 33, 37 and 38 together, without the one of `medical`. The credits, not the expenses",
        }),
      ),
      deductible: Schema.optionalKey(
        Schema.Finite.annotate({ description: "Deductible expenses in euros, line 13" }),
      ),
      resident: Schema.optionalKey(
        Country.annotate({
          description:
            "Where the person was resident for tax in that year: usually the country where they lived for more than half of it",
        }),
      ),
      foreignTax: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "The tax paid for good in the other country, in euros, when it isn't the one withheld on the payslips",
        }),
      ),
      conventional: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "The conventional pay of the work in the other country, in euros, which takes the place of the real pay for who stays abroad for more than 183 days in twelve months. Only pass it when the person says that it applies to them: the tax paid there then counts in the same part",
        }),
      ),
    }),
    success: TaxReturn,
    failure: Failure,
  }).annotateMerge(reads),
  Tool.make("add_payslips", {
    description:
      "Copies payslip PDFs into the payslip folder, named by month. A Certificazione Unica is copied too, and so is a modello 730 from the tax office, which `estimate_tax_return` then holds against its estimate: named by its year and employer. An open app window updates by itself. A different PDF of a payslip already there, from the same employer and month, only replaces it when `replace` is true, and the old file goes to the Trash. Until then its month is in `waiting`: ask the person first, then pass the months they agreed to in `only`.",
    parameters: Schema.Struct({
      paths: Schema.NonEmptyArray(Schema.String).annotate({ description: "Absolute paths" }),
      replace: Schema.optionalKey(Schema.Boolean),
      only: Schema.optionalKey(Only),
    }),
    success: Placed,
    failure: Failure,
  }).annotate(Tool.OpenWorld, false),
  Tool.make("sync_from_deel", {
    description:
      "Downloads the payslips on the person's Deel account that aren't in the payslip folder yet, and adds them, with each Certificazione Unica that Deel lists. Needs Deel's own command, installed and signed in. A payslip whose PDF differs from Deel's is only replaced when `replace` is true, and the old file goes to the Trash. Until then its month is in `waiting`: ask the person first, then pass the months they agreed to in `only`.",
    parameters: Schema.Struct({
      replace: Schema.optionalKey(Schema.Boolean),
      only: Schema.optionalKey(Only),
    }),
    success: Placed,
    failure: Failure,
  }),
  Tool.make("show_in_app", {
    description:
      "Brings the Quadra window forward, opening the app if needed, and shows the overview, the forecast of the next 12 months, every line of the payslips, the recap of a month's year, a month in brief, why its net changed, its PDF, or the settings.",
    parameters: Schema.Struct({
      view: Schema.optionalKey(View),
      month: Schema.optionalKey(Month),
      compareWith: Schema.optionalKey(Month),
    }),
    success: Status,
    failure: Failure,
  })
    .annotate(Tool.Destructive, false)
    .annotate(Tool.OpenWorld, false),
  Tool.make("get_app_status", {
    description: "Returns what the open Quadra window shows. Fails when the app is closed.",
    success: Status,
    failure: Failure,
  }).annotateMerge(reads),
);

const handlers = tools.toLayer(
  Effect.gen(function* () {
    const payslips = yield* Payslips;
    const failure = Effect.mapError((error: { readonly message: string }) => ({
      message: error.message,
    }));
    const optional = Option.fromUndefinedOr;

    return {
      list_payslips: () =>
        payslips.library.pipe(
          Effect.map((library) => ({ ...library, payslips: library.payslips.map(summarize) })),
          failure,
        ),
      get_overview: () => payslips.library.pipe(Effect.map(overview), failure),
      search_lines: ({ words }) =>
        payslips.library.pipe(
          Effect.map((library) => ({ lines: linesFound(library.payslips, words ?? "") })),
          failure,
        ),
      get_payslip: ({ month }) =>
        payslips.month(optional(month)).pipe(
          Effect.map((slip) => ({
            ...summarize(slip),
            file: slip.file,
            lines: slip.items.map(({ amount, category, code, label }) => ({
              code,
              label,
              category,
              amount,
            })),
          })),
          failure,
        ),
      get_payslip_text: ({ month }) => payslips.text(optional(month)).pipe(failure),
      compare_payslips: ({ from, to }) =>
        payslips.comparison(optional(from), optional(to)).pipe(failure),
      get_year_totals: () =>
        payslips.years(Option.none()).pipe(
          Effect.map((years) => ({ years })),
          failure,
        ),
      get_fund_status: ({ year }) => payslips.fund(optional(year)).pipe(failure),
      check_certificates: ({ year }) =>
        payslips.certificates(optional(year)).pipe(
          Effect.map((certificates) => ({ certificates })),
          failure,
        ),
      estimate_tax_return: ({ year, ...declared }) =>
        payslips.estimate(optional(year), declared).pipe(failure),
      add_payslips: ({ only, paths, replace }) =>
        payslips.add(paths, replace === true && only ? only : (replace ?? false)).pipe(failure),
      sync_from_deel: ({ only, replace }) =>
        payslips.sync(replace === true && only ? only : (replace ?? false)).pipe(failure),
      show_in_app: (request) => payslips.control({ type: "show", ...request }, true).pipe(failure),
      get_app_status: () => payslips.control({ type: "status" }, false).pipe(failure),
    };
  }),
);

/** The MCP server, over stdin and stdout. */
export const layer = (version: string) =>
  McpServer.layerStdio({
    name: "quadra",
    version,
    instructions:
      "Reads the Italian and Spanish payslips on this computer, and Italy's yearly certificates (Certificazione Unica), and drives the Quadra app. Only sync_from_deel uses the network. Labels and explanations are in Italian.",
    protocols: [
      McpProtocol.v2025_11_25,
      McpProtocol.v2025_06_18,
      McpProtocol.v2025_03_26,
      McpProtocol.v2024_11_05,
    ],
    registrations: McpServer.toolkit(tools).pipe(Layer.provide(handlers)),
    onStdinEnd: "interrupt",
  });
