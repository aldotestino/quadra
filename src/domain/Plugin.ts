import { Result, Schema } from "effect";
import { fundIn } from "./Funds.ts";
import { closed, endedIn, kindOf } from "./Italy.ts";
import { Category, Country, Employer, Fund, type Item, round } from "./Payslip.ts";
import type { Document, PluginAnswer } from "./Pdf.ts";
import type { Reading } from "./Reading.ts";
import { kindOf as spanishKindOf } from "./Spain.ts";

// What plugins read, in payslips that the app doesn't know. `native/src/plugins.rs` runs
// them, and `skills/payslip-plugin` tells how to make one.

/** Changes when plugins made for the format before stop working. */
export const FORMAT = 1;

const maybe = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema));

const Line = Schema.Struct({
  code: Schema.optionalKey(Schema.String),
  label: Schema.String,
  /** Left out when the app should tell it from the label. */
  category: Schema.optionalKey(Category),
  /** Negative when it lowers the net. */
  amount: Schema.Finite,
  page: Schema.Int,
  y: Schema.Finite,
});

const PluginReading = Schema.Struct({
  year: Schema.Int.check(Schema.isBetween({ minimum: 1990, maximum: 2100 })),
  month: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 12 })),
  employer: Schema.NullOr(Employer),
  /** None in a month when nothing is paid. */
  lines: Schema.Array(Line),
  net: Schema.NullOr(Schema.Finite),
  ral: maybe(Schema.Finite),
  salaries: maybe(Schema.Finite),
  yearlyBonus: maybe(Schema.Finite),
  leave: maybe(Schema.Finite),
  taxable: maybe(Schema.Finite),
  taxRate: maybe(Schema.Finite),
  /** Left out when a line with the TFR is enough to tell. */
  ended: Schema.optionalKey(Schema.Boolean),
  /** Left out when the lines are enough to tell. */
  fund: maybe(Fund),
});
type PluginReading = typeof PluginReading.Type;

const decode = Schema.decodeUnknownResult(
  Schema.Struct({ format: Schema.Literal(FORMAT), country: Country, reading: PluginReading }),
);

const FUND: ReadonlyArray<Category> = ["fund", "memoEmployer", "memoTfr"];

/** The fund that the lines are about. How much goes to it is up to the plugin. */
const fundFrom = (items: ReadonlyArray<Item>): Fund | null => {
  const given = items.filter(({ category }) => FUND.includes(category));
  if (given.length === 0) return null;
  const names = given.map(({ code, label }) => fundIn(`${code} ${label}`)?.name);
  return {
    name: names.find((name) => name != null) ?? null,
    rate: null,
    employerRate: null,
    tfrRate: null,
  };
};

const complete = (country: Country, { lines, ...read }: PluginReading): Reading => {
  const unknown: Array<string> = [];
  const items = lines.map(({ category, code = "", label, ...line }): Item => {
    const name = `${code} ${label}`.trim();
    const found = category ?? (country === "it" ? kindOf(name) : spanishKindOf(label));
    // What is only for information isn't money, so the plugin should have left it out.
    const known = found === "memo" ? undefined : found;
    if (known === undefined) unknown.push(name);
    return { ...line, code, label, category: known ?? "other", amount: round(line.amount) };
  });
  const italian = country === "it";
  const ended = read.ended === true || (italian && read.ended === undefined && endedIn(items));
  const sorted = italian ? closed(items, ended) : items;
  return {
    year: read.year,
    month: read.month,
    employer: read.employer,
    items: sorted,
    unknown,
    net: read.net,
    ral: read.ral ?? null,
    salaries: read.salaries ?? null,
    yearlyBonus: read.yearlyBonus ?? null,
    leave: read.leave ?? null,
    ended,
    fund: read.fund === undefined && italian ? fundFrom(sorted) : (read.fund ?? null),
    taxable: read.taxable ?? null,
    taxRate: read.taxRate ?? null,
  };
};

/** What a plugin read, or why it couldn't. */
export const readPlugin = (
  answer: PluginAnswer,
): Result.Result<{ readonly country: Country; readonly reading: Reading }, string> => {
  if (answer.error !== null) return Result.fail(answer.error);
  return decode(answer).pipe(
    Result.mapError((error) => error.message),
    Result.flatMap(({ country, reading }) =>
      reading.lines.length === 0 && reading.net === null
        ? Result.fail("it found no lines and no net")
        : Result.succeed({ country, reading: complete(country, reading) }),
    ),
  );
};

/** The plugins in the folder. The ones that are off read nothing. */
export const Installed = Schema.Array(Schema.Struct({ file: Schema.String, on: Schema.Boolean }));
export type Installed = typeof Installed.Type;

/** What a plugin does with the PDFs in the payslip folder. */
export const Use = Schema.Struct({
  file: Schema.String,
  /** How many it reads, and how many it wants and can't read. */
  read: Schema.Number,
  failed: Schema.Number,
  /** Why it breaks before saying which ones it wants. */
  error: Schema.NullOr(Schema.String),
});
export type Use = typeof Use.Type;

export const useOf = (file: string, documents: ReadonlyArray<Document>): Use => {
  const answers = documents.flatMap(({ plugin }) => (plugin?.file === file ? [plugin] : []));
  const read = answers.filter((answer) => Result.isSuccess(readPlugin(answer))).length;
  const start = `${file}: `;
  const error = documents
    .flatMap(({ pluginErrors = [] }) => pluginErrors)
    .find((text) => text.startsWith(start));
  return {
    file,
    read,
    failed: answers.length - read,
    error: error === undefined ? null : error.slice(start.length),
  };
};

/** Why a PDF isn't among the payslips, after its name. `many` is for several PDFs with
 * the same reason, after their number. */
export const refusal = ({ plugin, pluginErrors = [] }: Document, many = false) => {
  const failed = plugin === undefined ? undefined : readPlugin(plugin);
  if (plugin !== undefined && failed !== undefined && Result.isFailure(failed)) {
    return `il plugin ${plugin.file} non riesce a ${many ? "leggerli" : "leggerla"} (${failed.failure})`;
  }
  const broken =
    pluginErrors.length === 0 ? "" : ` (plugin che non funzionano: ${pluginErrors.join("; ")})`;
  return `${many ? "non sono buste paga" : "non è una busta paga"} che l'app sa leggere senza un plugin${broken}`;
};
