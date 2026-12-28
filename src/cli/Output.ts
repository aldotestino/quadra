import { Schema } from "effect";
import {
  categoriesOf,
  type Comparison,
  deductionsOf,
  type EmployerTotals,
  type FonteYear,
  grossOf,
  netOf,
  split,
  type YearTotals,
} from "../domain/Analysis.ts";
import { COUNTRIES } from "../domain/Countries.ts";
import { euro, euroSigned, hours, months, monthTitle, percent } from "../domain/Format.ts";
import { Country, type Payslip } from "../domain/Payslip.ts";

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
  fonteRate: Schema.NullOr(Schema.Number),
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
  fonteRate: slip.fonteRate,
  reconciles: slip.reconciles,
});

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
    ["Mese", "Netto", "Lordo", "Trattenute", "RAL", "Fon.Te.", "Ferie"],
    ...payslips.map((slip) => [
      slip.tag === null ? slip.key : `${slip.key} (${slip.tag})`,
      euro(netOf(slip)),
      euro(grossOf(slip)),
      euro(deductionsOf(slip)),
      maybe(slip.ral, euro),
      maybe(slip.fonteRate, percent),
      maybe(slip.leave, hours),
    ]),
  ]);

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

export const yearTotals = (values: ReadonlyArray<YearTotals>) =>
  table([
    ["", ...values.map((year) => `${year.year} (${months(year.months)})`)],
    ...(values[0]?.categories ?? []).map(({ label }, i) => [
      label,
      ...values.map((year) => euro(year.categories[i]?.amount ?? 0)),
    ]),
    ["Netto", ...values.map((year) => euro(year.net))],
    ...(values.some((year) => year.fonteEmployer !== 0 || year.fonteTfr !== 0)
      ? [
          ["Fon.Te. dall'azienda", ...values.map((year) => euro(year.fonteEmployer))],
          ["TFR a Fon.Te.", ...values.map((year) => euro(year.fonteTfr))],
        ]
      : []),
  ]);

/** One year, with what each employer paid. */
export const yearSplit = (year: YearTotals) => {
  const { employers } = year;
  const fonteOf = (value: (totals: YearTotals | EmployerTotals) => number) => [
    ...employers.map((job) => (COUNTRIES[job.country].fonte ? euro(value(job)) : "–")),
    euro(value(year)),
  ];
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
    ...(year.fonteEmployer !== 0 || year.fonteTfr !== 0
      ? [
          ["Fon.Te. dall'azienda", ...fonteOf((totals) => totals.fonteEmployer)],
          ["TFR a Fon.Te.", ...fonteOf((totals) => totals.fonteTfr)],
        ]
      : []),
  ]);
};

export const fonteYear = (value: FonteYear) =>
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
    `Limite ${value.year}: ${euro(value.limit)}. ${
      value.over > 0 ? `Superato di ${euro(value.over)}.` : `Restano ${euro(-value.over)}.`
    } Il TFR non conta.`,
  ].join("\n");
