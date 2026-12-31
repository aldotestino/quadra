import { Schema } from "effect";
import {
  categoriesOf,
  type Comparison,
  deductionsOf,
  type EmployerTotals,
  type FundYear,
  grossOf,
  netOf,
  split,
  type YearTotals,
} from "../domain/Analysis.ts";
import { type Checked, certificateTitle } from "../domain/Certificate.ts";
import { COUNTRIES } from "../domain/Countries.ts";
import {
  euro,
  euroRounded,
  euroRoundedSigned,
  euroSigned,
  hours,
  months,
  monthTitle,
  percent,
} from "../domain/Format.ts";
import { fundOf, fundTitle, sameName, toFund } from "../domain/Funds.ts";
import { find } from "../domain/Lines.ts";
import type { Overview } from "../domain/News.ts";
import { Category, Country, Fund, type Payslip, sum } from "../domain/Payslip.ts";
import type { TaxReturn } from "../domain/TaxReturn.ts";

/** One payslip without its lines. */
export const Summary = Schema.Struct({
  month: Schema.String,
  country: Country,
  employer: Schema.NullOr(Schema.String),
  net: Schema.Number,
  gross: Schema.Number,
  deductions: Schema.Number,
  ral: Schema.NullOr(Schema.Number),
  holidayHoursLeft: Schema.NullOr(Schema.Number),
  fund: Schema.NullOr(Fund),
  /** Whether the lines add up to the printed net. */
  reconciles: Schema.Boolean,
});
export type Summary = typeof Summary.Type;

export const summarize = (slip: Payslip): Summary => ({
  month: slip.key,
  country: slip.country,
  employer: slip.employer?.name ?? null,
  net: netOf(slip),
  gross: grossOf(slip),
  deductions: deductionsOf(slip),
  ral: slip.ral,
  holidayHoursLeft: slip.leave,
  fund: slip.fund,
  reconciles: slip.reconciles,
});

/** The same with its PDF, for whoever opens it from the command line. */
export const Listed = Schema.Struct({ ...Summary.fields, path: Schema.String });

/** What happened to new PDFs. */
export const Placed = Schema.Struct({
  /** The payslips that weren't there, by month, and the certificates, by their key. */
  added: Schema.Array(Schema.String),
  replaced: Schema.Array(Schema.String),
  /** The ones that already have a different PDF, which only `replace` changes. */
  waiting: Schema.Array(Schema.String),
  /** The files that needed no copy and why, in Italian. */
  notes: Schema.Array(Schema.String),
  /** All of it in words, in Italian. */
  messages: Schema.Array(Schema.String),
  /** What needs a look in the whole folder. */
  problems: Schema.Array(Schema.String),
});
export type Placed = typeof Placed.Type;

export const placed = ({ messages, problems }: Placed) =>
  [...messages, ...problems.map((problem) => `⚠︎ ${problem}`)].join("\n");

/** A line of the payslips, as "Voci" shows it. */
export const Line = Schema.Struct({
  label: Schema.String,
  category: Category,
  /** What the category is called, in Italian. */
  kind: Schema.String,
  codes: Schema.Array(Schema.String),
  /** What it comes to in all the payslips. */
  total: Schema.Number,
  /** The payslips that have it, in order of time. */
  payslips: Schema.Array(Schema.Struct({ month: Schema.String, amount: Schema.Number })),
});
export type Line = typeof Line.Type;

/** The lines that a text finds, as "Voci" lists them. */
export const linesFound = (payslips: ReadonlyArray<Payslip>, text: string): ReadonlyArray<Line> => {
  const { kinds, listed } = find(payslips, text);
  const names = new Map(kinds);
  return listed.map(({ category, codes, entries, label, total }) => ({
    label,
    category,
    kind: names.get(category) ?? category,
    codes,
    total,
    // A payslip can have it more than once.
    payslips: [...new Set(entries.map(({ slip }) => slip.key))].map((month) => ({
      month,
      amount: sum(entries.flatMap(({ amount, slip }) => (slip.key === month ? amount : []))),
    })),
  }));
};

/** Aligns columns: text to the left in the first one, to the right in the rest. */
export const table = (rows: ReadonlyArray<ReadonlyArray<string>>) => {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  );
  return rows
    .map((row) =>
      row
        .map((text, i) => (i === 0 ? text.padEnd(widths[i] ?? 0) : text.padStart(widths[i] ?? 0)))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
};

const maybe = (value: number | null, format: (value: number) => string) =>
  value === null ? "–" : format(value);

export const list = (payslips: ReadonlyArray<Payslip>) =>
  table([
    ["Mese", "Netto", "Lordo", "Trattenute", "RAL", fundTitle(fundOf(payslips)), "Ferie"],
    ...payslips.map((slip) => [
      slip.tag === null ? slip.key : `${slip.key} (${slip.tag})`,
      euro(netOf(slip)),
      euro(grossOf(slip)),
      euro(deductionsOf(slip)),
      maybe(slip.ral, euro),
      maybe(slip.fund?.rate ?? null, percent),
      maybe(slip.leave, hours),
    ]),
  ]);

export const lines = (found: ReadonlyArray<Line>) =>
  found.length === 0
    ? "Nessuna voce con queste parole."
    : table([
        ["Voce", "Tipo", "Buste paga", "Prima", "Ultima", "Totale"],
        ...found.map(({ kind, label, payslips, total }) => [
          label,
          kind,
          String(payslips.length),
          payslips[0]?.month ?? "–",
          payslips.at(-1)?.month ?? "–",
          euro(total),
        ]),
      ]);

export const overview = ({ latest, next, problems, year }: Overview) =>
  [
    latest === null
      ? "Nessuna busta paga."
      : table([
          [`Netto di ${latest.title.toLowerCase()}`, euro(latest.net), latest.note ?? ""],
          ...(year === null ? [] : [[`Netto del ${year.year}`, euro(year.net), year.note]]),
          ...(next === null
            ? []
            : [
                [
                  `Netto previsto per ${next.title.toLowerCase()}`,
                  euroRounded(next.net),
                  next.note,
                ],
              ]),
        ]),
    ...problems.map((problem) => `⚠︎ ${problem}`),
  ].join("\n");

export const details = (slip: Payslip) =>
  [
    monthTitle(slip),
    "",
    table([
      ...categoriesOf([slip]).flatMap(([category, name]) => {
        const items = slip.items.filter((item) => item.category === category);
        return items.length === 0
          ? []
          : [[name, ""], ...items.map((item) => [`  ${item.label}`, euro(item.amount)])];
      }),
      ["Netto", euro(netOf(slip))],
    ]),
    "",
    slip.reconciles ? "Le voci tornano al centesimo." : "ATTENZIONE: le voci non tornano.",
  ].join("\n");

export const comparison = (value: Comparison) =>
  [
    table([
      ["", value.from, value.to, "Effetto"],
      ...value.changes.map((change) => [
        change.label,
        euro(change.before),
        euro(change.after),
        euroSigned(change.effect),
      ]),
      ["Netto", euro(value.netBefore), euro(value.netAfter), euroSigned(value.effect)],
    ]),
    "",
    ...value.reasons.map(
      ({ change, text }) => `• ${euroSigned(change.effect)}  ${change.label}: ${text}`,
    ),
  ].join("\n");

const hasFund = (totals: YearTotals) => totals.fundEmployer !== 0 || totals.fundTfr !== 0;

/** What the employer pays to the fund, under the net that it isn't part of. */
const fundRows = (
  name: string | null,
  columns: ReadonlyArray<Pick<EmployerTotals, "fundEmployer" | "fundTfr">>,
) => [
  [`${fundTitle(name)} dall'azienda`, ...columns.map((of) => maybe(of.fundEmployer, euro))],
  [`TFR ${toFund(name)}`, ...columns.map((of) => maybe(of.fundTfr, euro))],
];

export const yearTotals = (values: ReadonlyArray<YearTotals>) =>
  table([
    ["", ...values.map((year) => `${year.year} (${months(year.months)})`)],
    ...(values[0]?.categories ?? []).map(({ label }, i) => [
      label,
      ...values.map((year) => euro(year.categories[i]?.amount ?? 0)),
    ]),
    ["Netto", ...values.map((year) => euro(year.net))],
    ...(values.some(hasFund)
      ? fundRows(sameName(values.filter(hasFund).map(({ fund }) => fund)), values)
      : []),
  ]);

/** One year, with what each employer paid. */
export const yearSplit = (year: YearTotals) => {
  const { employers } = year;
  return table([
    ["", ...employers.map((job) => job.employer ?? "Datore di lavoro"), `Totale ${year.year}`],
    [
      "",
      ...employers.map((job) => `${COUNTRIES[job.country].name}, ${months(job.months)}`),
      months(year.months),
    ],
    ...split(year).map(({ amounts, label }) => [
      label,
      ...amounts.map((amount) => maybe(amount, euro)),
    ]),
    ["Netto", ...employers.map((job) => euro(job.net)), euro(year.net)],
    ...(employers.some((job) => job.fundEmployer !== null || job.fundTfr !== null)
      ? fundRows(year.fund, [...employers, year])
      : []),
  ]);
};

export const fundYear = (value: FundYear) =>
  [
    table([
      ["Mese", "Tu", "Azienda", "TFR", "Da inizio anno"],
      ...value.months.map((month) => [
        month.key,
        euro(month.employee),
        euro(month.employer),
        euro(month.tfr),
        euro(month.paidSoFar),
      ]),
    ]),
    "",
    value.limit === null || value.over === null
      ? "Questo fondo non ha un limite deducibile."
      : `Limite ${value.year}: ${euro(value.limit)}. ${
          value.counted === value.paid ? "" : `Contano ${euro(value.counted)}. `
        }${
          value.over > 0 ? `Superato di ${euro(value.over)}.` : `Restano ${euro(-value.over)}.`
        } Il TFR non conta.`,
  ].join("\n");

/** Each certificate with what it says beside what its payslips add up to. */
export const certificates = (found: ReadonlyArray<Checked>) =>
  found.length === 0
    ? "Nessuna Certificazione Unica nella cartella per quest'anno, o per nessuno. Aggiungila con `quadra add`."
    : found
        .map((one) =>
          [
            `${certificateTitle(one)} (${one.file}). ${one.verdict}`,
            table([
              ["", "Nella CU", "Nelle buste paga", ""],
              ...one.amounts.map((amount) => [
                amount.name,
                euro(amount.certified),
                maybe(amount.payslips, euro),
                amount.agrees === null || amount.payslips === null
                  ? ""
                  : amount.agrees
                    ? "torna"
                    : euroSigned(sum([amount.payslips, -amount.certified])),
              ]),
            ]),
            ...new Set(one.amounts.flatMap(({ note }) => (note === "" ? [] : note))),
            ...one.notes,
          ].join("\n"),
        )
        .join("\n\n");

/** A year's 730 as it should come out, step by step. */
export const taxReturn = (found: TaxReturn) => {
  // With the real return in the folder, each row has what it says too, and a mark when the two
  // differ.
  const beside = (filed: number | null, amount: number, format: (value: number) => string) =>
    found.real === null
      ? []
      : [filed === null ? "" : format(filed), filed !== null && filed !== amount ? "≠" : ""];
  const titles = found.real === null ? [] : ["Nel 730", ""];
  return [
    `730/${found.form}, redditi del ${found.year}. ${found.verdict}`,
    ...(found.real === null ? [] : [found.real.verdict]),
    table([
      ["", "Rigo", "Stima", ...titles],
      ...found.steps.map(({ amount, filed, line, name }) => [
        name,
        line ?? "",
        euroRounded(amount),
        ...beside(filed, amount, euroRounded),
      ]),
    ]),
    "",
    table([
      ["Rimborso (+) o debito (−)", "Rigo", "Stima", ...titles],
      ...found.results.map(({ amount, filed, line, name }) => [
        name,
        line ?? "",
        euroRoundedSigned(amount),
        ...beside(filed, amount, euroRoundedSigned),
      ]),
      [
        "Totale",
        "",
        euroRoundedSigned(found.total),
        ...beside(found.real?.total ?? null, found.total, euroRoundedSigned),
      ],
    ]),
    "",
    ...found.notes,
  ].join("\n");
};
