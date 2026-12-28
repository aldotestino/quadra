import { Schema } from "effect";
import {
  euro,
  euroRounded,
  euroSigned,
  inMonth,
  monthName,
  monthTitle,
  percent,
} from "./Format.ts";
import type { Document } from "./Pdf.ts";
import { parse } from "./Parse.ts";
import { type Category, Payslip, round, sum } from "./Payslip.ts";

/** Yearly limit for deductible pension contributions. */
export const fonteLimit = (year: number) => (year >= 2026 ? 5300 : 5164.57);

/** The categories that make up the net, in display order, with their Italian names. */
const CATEGORIES = [
  ["pay", "Stipendio, con 13ª e 14ª"],
  ["holiday", "Festività non godute"],
  ["expenses", "Rimborsi spese"],
  ["bonus", "Bonus cuneo fiscale (L.207/24)"],
  ["social", "Contributi INPS e fondo EST"],
  ["fonte", "Fon.Te., quota tua"],
  ["irpef", "IRPEF"],
  ["yearEnd", "Conguaglio IRPEF di fine anno"],
  ["local", "Addizionali regionale e comunale"],
  ["tax730", "Rate del 730"],
  ["other", "Altro (non riconosciuto)"],
] as const satisfies ReadonlyArray<readonly [Category, string]>;

type Names = Partial<Record<Category, string>>;

const SPANISH: Names = {
  pay: "Stipendio, con le paghe extra",
  social: "Contributi alla Seguridad Social",
  irpef: "IRPF",
};
/** For payslips of both countries together. */
const SHARED: Names = { pay: "Stipendio, con le mensilità extra", social: "Contributi" };

export const allSpanish = (payslips: ReadonlyArray<Payslip>) =>
  payslips.length > 0 && payslips.every((slip) => slip.country === "es");

/** The categories that make up the net, in display order, as these payslips call them. */
export const categoriesOf = (
  payslips: ReadonlyArray<Payslip>,
): ReadonlyArray<readonly [Category, string]> => {
  const names = allSpanish(payslips)
    ? SPANISH
    : payslips.some((slip) => slip.country === "es")
      ? SHARED
      : {};
  return CATEGORIES.map(([category, name]) => [category, names[category] ?? name]);
};

const DEDUCTIONS: ReadonlyArray<Category> = [
  "social",
  "fonte",
  "irpef",
  "yearEnd",
  "local",
  "tax730",
];

export const total = (slip: Payslip, ...categories: ReadonlyArray<Category>) =>
  sum(slip.items.filter((item) => categories.includes(item.category)).map((item) => item.amount));

/** The printed net, or what the lines add up to when it can't be read. */
export const netOf = (slip: Payslip) => slip.net ?? slip.computedNet;
export const grossOf = (slip: Payslip) => total(slip, "pay", "holiday");
export const deductionsOf = (slip: Payslip) => -total(slip, ...DEDUCTIONS);

/** What can be followed over time. Fon.Te. is missing because it's savings, not a tax. */
export const Measure = Schema.Literals(["net", "taxes", "irpef", "social", "local", "tax730"]);
export type Measure = typeof Measure.Type;

const TAXES = {
  irpef: ["irpef", "yearEnd"],
  social: ["social"],
  local: ["local"],
  tax730: ["tax730"],
} as const satisfies Record<string, ReadonlyArray<Category>>;

/** Taxes are positive when paid, and negative in a month that gives some back. */
export const measure = (slip: Payslip, what: Measure) =>
  what === "net"
    ? netOf(slip)
    : 0 - total(slip, ...(what === "taxes" ? Object.values(TAXES).flat() : TAXES[what]));

/** Each month by itself, or everything added up so far. */
export const Pace = Schema.Literals(["month", "total"]);
export type Pace = typeof Pace.Type;

export interface Point {
  readonly slip: Payslip;
  /** How many payslips it adds up. */
  readonly months: number;
  readonly value: number;
}

export const trend = (
  payslips: ReadonlyArray<Payslip>,
  what: Measure,
  pace: Pace,
): ReadonlyArray<Point> => {
  let sofar = 0;
  return payslips.map((slip, i) => {
    const value = measure(slip, what);
    sofar = round(sofar + value);
    return pace === "total" ? { slip, months: i + 1, value: sofar } : { slip, months: 1, value };
  });
};

/** The folder's payslips, one per month in order, and what needs attention. */
export const Library = Schema.Struct({
  payslips: Schema.Array(Payslip),
  problems: Schema.Array(Schema.String),
});
export type Library = typeof Library.Type;

export const read = (
  documents: ReadonlyArray<Document>,
  unreadable: ReadonlyArray<string>,
): Library => {
  const byMonth = new Map<string, Payslip>();
  const problems = unreadable.map((file) => `${file}: non è un PDF leggibile.`);
  for (const document of documents) {
    const slip = parse(document);
    const same = slip && byMonth.get(slip.key);
    if (slip === undefined) {
      problems.push(`${document.file}: non sembra una busta paga, quindi è stato ignorato.`);
    } else if (same) {
      problems.push(`${slip.file}: stesso mese di ${same.file}, quindi è stato ignorato.`);
    } else {
      byMonth.set(slip.key, slip);
    }
  }
  const payslips = [...byMonth.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
  payslips.forEach((slip, i) => {
    if (!slip.reconciles) {
      const printed = slip.net === null ? "non è leggibile" : `è ${euro(slip.net)}`;
      problems.push(
        `${monthTitle(slip)}: la somma delle voci è ${euro(slip.computedNet)}, ma il netto in busta ${printed}. I dettagli di questo mese non sono affidabili.`,
      );
    }
    if (slip.unknown.length > 0) {
      problems.push(
        `${monthTitle(slip)}: voce non ancora riconosciuta (${slip.unknown.join(", ")}). È conteggiata in "Altro".`,
      );
    }
    const previous = payslips[i - 1];
    if (previous && slip.year * 12 + slip.month - (previous.year * 12 + previous.month) > 1) {
      problems.push(`Mancano buste paga tra ${monthName(previous)} e ${monthName(slip)}.`);
    }
  });
  return { payslips, problems };
};

export const Change = Schema.Struct({
  category: Schema.String,
  label: Schema.String,
  before: Schema.Number,
  after: Schema.Number,
  /** Effect on the net. */
  effect: Schema.Number,
});
export type Change = typeof Change.Type;

export const Comparison = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  netBefore: Schema.Number,
  netAfter: Schema.Number,
  effect: Schema.Number,
  changes: Schema.Array(Change),
  /** The biggest changes in words, in Italian. */
  reasons: Schema.Array(Schema.Struct({ change: Change, text: Schema.String })),
});
export type Comparison = typeof Comparison.Type;

/** What made a category change, when the payslips say it. */
export const causeOf = (category: string, a: Payslip, b: Payslip) => {
  switch (category) {
    case "fonte":
      return a.fonteRate && b.fonteRate && a.fonteRate !== b.fonteRate
        ? `La tua quota è passata dal ${percent(a.fonteRate)} al ${percent(b.fonteRate)}.`
        : "";
    case "pay":
      return a.ral && b.ral && Math.abs(a.ral - b.ral) > 5
        ? `La RAL è passata da ${euroRounded(a.ral)} a ${euroRounded(b.ral)}.`
        : "";
    case "yearEnd":
      return "Succede una volta l'anno, quando l'IRPEF viene ricalcolata sull'intero anno.";
    case "other":
      return "La busta paga contiene una voce che l'app non conosce ancora.";
    default:
      return "";
  }
};

const explain = (change: Change, a: Payslip, b: Payslip) => {
  const { after, before, category } = change;
  const show = (value: number) => (before * after < 0 ? euroSigned(value) : euro(Math.abs(value)));
  const was = `${show(before)} ${inMonth(a)}`;
  const now = `${show(after)} ${inMonth(b)}`;
  const text =
    before === 0
      ? `voce nuova (${now})`
      : after === 0
        ? `non c'è più (era ${was})`
        : `${was}, ${now}`;
  const cause = causeOf(category, a, b);
  return cause === "" ? `${text}.` : `${text}. ${cause}`;
};

/** Why the net changed from `a` to `b`. */
export const compare = (a: Payslip, b: Payslip): Comparison => {
  const changes = categoriesOf([a, b])
    .map(([category, label]) => {
      const before = total(a, category);
      const after = total(b, category);
      return { category, label, before, after, effect: round(after - before) };
    })
    .filter((change) => change.before !== 0 || change.after !== 0);
  return {
    from: a.key,
    to: b.key,
    netBefore: netOf(a),
    netAfter: netOf(b),
    effect: round(netOf(b) - netOf(a)),
    changes,
    reasons: changes
      .filter((change) => Math.abs(change.effect) >= 5)
      .sort((p, q) => Math.abs(q.effect) - Math.abs(p.effect))
      .slice(0, 4)
      .map((change) => ({ change, text: explain(change, a, b) })),
  };
};

export const FonteYear = Schema.Struct({
  year: Schema.Number,
  limit: Schema.Number,
  /** Employee and employer. The TFR doesn't count towards the limit. */
  paid: Schema.Number,
  /** Positive when over the limit. */
  over: Schema.Number,
  months: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      employee: Schema.Number,
      employer: Schema.Number,
      tfr: Schema.Number,
      paidSoFar: Schema.Number,
    }),
  ),
});
export type FonteYear = typeof FonteYear.Type;

/** Fon.Te. contributions against the deductible limit. */
export const fonte = (payslips: ReadonlyArray<Payslip>, year: number): FonteYear => {
  let paidSoFar = 0;
  const months = payslips
    .filter((slip) => slip.year === year)
    .map((slip) => {
      const employee = -total(slip, "fonte");
      const employer = total(slip, "memoEmployer");
      paidSoFar = sum([paidSoFar, employee, employer]);
      return { key: slip.key, employee, employer, tfr: total(slip, "memoTfr"), paidSoFar };
    });
  const limit = fonteLimit(year);
  return { year, limit, paid: paidSoFar, over: round(paidSoFar - limit), months };
};

export const YearTotals = Schema.Struct({
  year: Schema.Number,
  months: Schema.Number,
  categories: Schema.Array(
    Schema.Struct({ category: Schema.String, label: Schema.String, amount: Schema.Number }),
  ),
  net: Schema.Number,
  fonteEmployer: Schema.Number,
  fonteTfr: Schema.Number,
});
export type YearTotals = typeof YearTotals.Type;

export const yearsOf = (payslips: ReadonlyArray<Payslip>) => [
  ...new Set(payslips.map((slip) => slip.year)),
];

export const years = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<YearTotals> => {
  const used = categoriesOf(payslips).filter(([category]) =>
    payslips.some((slip) => total(slip, category)),
  );
  return yearsOf(payslips).map((year) => {
    const slips = payslips.filter((slip) => slip.year === year);
    const add = (value: (slip: Payslip) => number) => sum(slips.map(value));
    return {
      year,
      months: slips.length,
      categories: used.map(([category, label]) => ({
        category,
        label,
        amount: add((slip) => total(slip, category)),
      })),
      net: add(netOf),
      fonteEmployer: add((slip) => total(slip, "memoEmployer")),
      fonteTfr: add((slip) => total(slip, "memoTfr")),
    };
  });
};
