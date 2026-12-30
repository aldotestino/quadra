import { Schema } from "effect";
import { Category } from "../../src/domain/Payslip.ts";

// What the page says that comes from the app's own code. `site/data.ts` works it out when
// the site is built, and the page gets it as its props.

const Tone = Schema.Literals(["", "up", "down"]);
const Glanced = Schema.Struct({
  title: Schema.String,
  net: Schema.String,
  note: Schema.String,
  tone: Tone,
});

export const Data = Schema.Struct({
  version: Schema.String,
  /** The year of the rules that the forecast follows. */
  year: Schema.Number,
  employer: Schema.String,
  month: Schema.String,
  net: Schema.String,
  /** The lines of the last payslip, and which of `parts` each one is in. */
  lines: Schema.Array(
    Schema.Struct({
      code: Schema.String,
      label: Schema.String,
      amount: Schema.String,
      value: Schema.Number,
      part: Schema.Number,
    }),
  ),
  parts: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      note: Schema.String,
      amount: Schema.String,
      color: Schema.String,
    }),
  ),
  /** Where the gross of that payslip goes, from the net on. */
  split: Schema.Array(
    Schema.Struct({ name: Schema.String, color: Schema.String, value: Schema.Number }),
  ),
  /** The last payslip as it is printed. */
  paper: Schema.Struct({
    texts: Schema.Array(
      Schema.Struct({
        text: Schema.String,
        x: Schema.Number,
        end: Schema.Number,
        y: Schema.Number,
        size: Schema.Number,
        bold: Schema.Boolean,
        gray: Schema.Number,
      }),
    ),
    rules: Schema.Array(Schema.Number),
  }),
  salaries: Schema.Struct({
    lowest: Schema.Number,
    step: Schema.Number,
    /** Net without surtaxes, contributions, IRPEF and the company's cost. */
    years: Schema.Array(Schema.Array(Schema.Number)),
    towns: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        local: Schema.Array(Schema.Number),
      }),
    ),
  }),
  terminal: Schema.String,
  widget: Schema.Struct({ last: Glanced, year: Glanced, next: Glanced }),
  /** Every line of the payslips, as "Voci" lists them. */
  history: Schema.Array(
    Schema.Struct({
      label: Schema.String,
      category: Category,
      /** What its kind is called: a search looks there too. */
      kind: Schema.String,
      codes: Schema.Array(Schema.String),
      color: Schema.String,
      /** In how many payslips it is. */
      count: Schema.Number,
      total: Schema.Number,
      /** What it comes to in each of `months`. */
      values: Schema.Array(Schema.Number),
    }),
  ),
  /** Every payslip, with what it is made of from the net on. */
  months: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      net: Schema.String,
      parts: Schema.Array(Schema.Struct({ color: Schema.String, value: Schema.Number })),
    }),
  ),
});
export type Data = typeof Data.Type;
