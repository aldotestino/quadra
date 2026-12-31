import { Schema } from "effect";
import { Certificate, parseCertificate, sameCertificate } from "./Certificate.ts";
import { Filed, parseFiled, sameFiled } from "./Filed.ts";
import { wordsOf } from "./Countries.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  fromTo,
  inMonth,
  monthName,
  monthTitle,
  percent,
} from "./Format.ts";
import { fundOf, fundTitle, hasLimit, sameName } from "./Funds.ts";
import type { Document } from "./Pdf.ts";
import { parse } from "./Parse.ts";
import { refusal } from "./Plugin.ts";
import {
  type Category,
  Country,
  isSame,
  monthKey,
  monthsIn,
  Payslip,
  round,
  sameEmployer,
  sum,
} from "./Payslip.ts";

/** Yearly limit for deductible pension contributions, for the funds that have one. */
export const deductibleLimit = (year: number) => (year >= 2026 ? 5300 : 5164.57);

/** The categories that make up the net, in display order, with names that fit payslips
 * of any country together. */
const CATEGORIES = [
  ["pay", "Stipendio, con le mensilità extra"],
  ["holiday", "Festività non godute"],
  ["expenses", "Rimborsi spese e buoni pasto"],
  ["tfr", "TFR liquidato"],
  ["bonus", "Bonus fiscali (L.207/24 e L.21/20)"],
  ["social", "Contributi"],
  ["fund", "Fondo pensione, quota tua"],
  ["irpef", "IRPEF"],
  ["yearEnd", "Conguaglio IRPEF"],
  ["local", "Addizionali regionale e comunale"],
  ["tax730", "Rate del 730"],
  ["recovery", "Penali e recuperi"],
  ["other", "Altro"],
] as const satisfies ReadonlyArray<readonly [Category, string]>;

/** The categories that make up the net, in display order, as these payslips call them. */
export const categoriesOf = (
  payslips: ReadonlyArray<Payslip>,
): ReadonlyArray<readonly [Category, string]> => {
  const names = {
    ...wordsOf(payslips)?.categories,
    fund: `${fundTitle(fundOf(payslips))}, quota tua`,
  };
  return CATEGORIES.map(([category, name]) => [category, names[category] ?? name]);
};

const DEDUCTIONS: ReadonlyArray<Category> = [
  "social",
  "fund",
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

/** What can be followed over time. The pension fund is missing because it's savings, not a tax. */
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

/** Amounts in euros, or as shares of what each payslip is made of. */
export const Unit = Schema.Literals(["euro", "share"]);
export type Unit = typeof Unit.Type;

/** A month's payslips. There is more than one after a change of job, or with two jobs. */
export interface Month {
  /** `YYYY-MM` */
  readonly key: string;
  readonly year: number;
  readonly month: number;
  readonly payslips: ReadonlyArray<Payslip>;
}

/** The months that these payslips are about, in their order. What happens over time is
 * told by month, whatever the number of payslips. */
export const monthsOf = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<Month> => {
  const months: Array<Month> = [];
  for (const slip of payslips) {
    const last = months.at(-1);
    if (last !== undefined && last.key === monthKey(slip)) {
      months[months.length - 1] = { ...last, payslips: [...last.payslips, slip] };
    } else {
      months.push({ key: monthKey(slip), year: slip.year, month: slip.month, payslips: [slip] });
    }
  }
  return months;
};

export interface Point {
  readonly month: Month;
  /** How many payslips it adds up, and how many months they are about. */
  readonly count: number;
  readonly months: number;
  readonly value: number;
}

/** An amount over time, with a point for each month. */
export const trend = (
  payslips: ReadonlyArray<Payslip>,
  what: Measure,
  pace: Pace,
): ReadonlyArray<Point> => {
  let [sofar, count] = [0, 0];
  return monthsOf(payslips).map((month, i) => {
    const value = sum(month.payslips.map((slip) => measure(slip, what)));
    sofar = round(sofar + value);
    count += month.payslips.length;
    return pace === "total"
      ? { month, count, months: i + 1, value: sofar }
      : { month, count: month.payslips.length, months: 1, value };
  });
};

/** Something for the person to look at. */
export const Check = Schema.Struct({
  /** The whole sentence. The command line and the assistants get nothing else. */
  text: Schema.String,
  /** The PDF that was left out, and why in words that fit several: "non sono …". */
  left: Schema.NullOr(Schema.Struct({ file: Schema.String, why: Schema.String })),
  /** The payslip it's about. */
  key: Schema.NullOr(Schema.String),
});
export type Check = typeof Check.Type;

/** The folder's payslips in order, and what needs attention. */
export const Library = Schema.Struct({
  payslips: Schema.Array(Payslip),
  checks: Schema.Array(Check),
  /** The sentences of `checks`. */
  problems: Schema.Array(Schema.String),
  /** Names of the PDFs in the folder that aren't among the payslips. */
  ignored: Schema.Array(Schema.String),
  /** What the employers certify of each year, by year. */
  certificates: Schema.Array(Certificate),
  /** The real tax returns, one for a year. */
  filed: Schema.Array(Filed),
});
export type Library = typeof Library.Type;

/** Sorts payslips, and names the ones that share a month: whoever changes job, or has
 * two, gets one from each employer. */
const arrange = (found: ReadonlyArray<Payslip>): ReadonlyArray<Payslip> => {
  // The earlier employer goes first, so the new one's payslip is the latest.
  const orderOf = (slip: Payslip) => {
    const months = found
      .filter((other) => sameEmployer(other, slip))
      .map(monthKey)
      .sort();
    // Without its ending, `2026-11` sorts before `2026-11-2`.
    const file = slip.file.replace(/\.pdf$/i, "");
    return [monthKey(slip), months[0], months.at(-1), file].join(" ");
  };
  const sorted = found
    .map((slip) => ({ slip, order: orderOf(slip) }))
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map(({ slip }) => slip);
  return sorted.map((slip) => {
    const together = sorted.filter((other) => monthKey(other) === monthKey(slip));
    if (together.length === 1) return slip;
    const place = together.indexOf(slip) + 1;
    const name = slip.employer?.name ?? null;
    const isAlone = together.filter((other) => other.employer?.name === name).length === 1;
    return {
      ...slip,
      key: place === 1 ? slip.key : `${slip.key}-${place}`,
      tag: name !== null && isAlone ? name : String(place),
    };
  });
};

/** Some payslips only name the pension fund in the month of enrolment. The others take its
 * name, when all those of the same employer agree on one. */
const withFundNames = (found: ReadonlyArray<Payslip>): ReadonlyArray<Payslip> =>
  found.map((slip) => {
    const { employer, fund } = slip;
    if (employer === null || fund === null || fund.name !== null) return slip;
    const name = sameName(
      found.flatMap((other) =>
        other.employer !== null && other.fund?.name && sameEmployer(other, slip)
          ? [other.fund.name]
          : [],
      ),
    );
    return { ...slip, fund: { ...fund, name } };
  });

export const read = (
  documents: ReadonlyArray<Document>,
  unreadable: ReadonlyArray<string>,
): Library => {
  const found: Array<Payslip> = [];
  const ignored = [...unreadable];
  const checks: Array<Check> = unreadable.map((file) => ({
    text: `${file}: non è un PDF leggibile.`,
    left: { file, why: "non sono PDF leggibili" },
    key: null,
  }));
  const certificates: Array<Certificate> = [];
  const filed: Array<Filed> = [];
  for (const document of documents) {
    const slip = parse(document);
    const certificate = slip === undefined ? parseCertificate(document) : undefined;
    const returned =
      slip === undefined && certificate === undefined ? parseFiled(document) : undefined;
    const same = slip && found.find((other) => isSame(other, slip));
    if (returned !== undefined) {
      // A tax return isn't a payslip either. A year has one: the first stays.
      const known = filed.find((other) => sameFiled(other, returned));
      if (known === undefined) {
        filed.push(returned);
      } else {
        ignored.push(document.file);
        checks.push({
          text: `${document.file}: stesso 730 di ${known.file}, quindi è stato ignorato.`,
          left: { file: document.file, why: `sono lo stesso 730 di ${known.file}` },
          key: null,
        });
      }
    } else if (certificate !== undefined) {
      // A certificate isn't a payslip, and isn't left out either.
      const known = certificates.find((other) => sameCertificate(other, certificate));
      if (known === undefined) {
        certificates.push(certificate);
      } else {
        // The first one stays, unless it is on the form of the year before and this one is on
        // the year's own, which says more.
        const stays = known.early && !certificate.early ? certificate : known;
        const left = stays === known ? certificate : known;
        certificates[certificates.indexOf(known)] = stays;
        ignored.push(left.file);
        checks.push({
          text: `${left.file}: stessa certificazione di ${stays.file}, quindi è stato ignorato.`,
          left: { file: left.file, why: `sono la stessa certificazione di ${stays.file}` },
          key: null,
        });
      }
    } else if (slip === undefined) {
      ignored.push(document.file);
      checks.push({
        text: `${document.file}: ${refusal(document)}, quindi è stato ignorato.`,
        left: { file: document.file, why: refusal(document, true) },
        key: null,
      });
    } else if (same) {
      ignored.push(slip.file);
      checks.push({
        text: `${slip.file}: stesso mese di ${same.file}, quindi è stato ignorato.`,
        left: { file: slip.file, why: `sono dello stesso mese di ${same.file}` },
        key: null,
      });
    } else {
      found.push(slip);
    }
  }
  const payslips = arrange(withFundNames(found));
  payslips.forEach((slip, i) => {
    const about = (text: string) => checks.push({ text, left: null, key: slip.key });
    if (!slip.reconciles) {
      const printed = slip.net === null ? "non è leggibile" : `è ${euro(slip.net)}`;
      about(
        `${monthTitle(slip)}: la somma delle voci è ${euro(slip.computedNet)}, ma il netto in busta ${printed}. I dettagli di questo mese non sono affidabili.`,
      );
    }
    if (slip.unknown.length > 0) {
      about(
        `${monthTitle(slip)}: voce non ancora riconosciuta (${slip.unknown.join(", ")}). È conteggiata in "Altro".`,
      );
    }
    const previous = payslips[i - 1];
    if (previous && slip.year * 12 + slip.month - (previous.year * 12 + previous.month) > 1) {
      checks.push({
        text: `Mancano buste paga tra ${monthName(previous)} e ${monthName(slip)}.`,
        left: null,
        key: null,
      });
    }
  });
  /** Where an employer's first payslip of that year is, and after them all when it has none. */
  const started = ({ employer, year }: Certificate) => {
    const at = payslips.findIndex(
      (slip) => slip.year === year && slip.employer?.id === employer.id,
    );
    return at === -1 ? payslips.length : at;
  };
  return {
    payslips,
    checks,
    problems: checks.map(({ text }) => text),
    ignored,
    // A year's ones in the order of its jobs, as the sidebar has them.
    certificates: certificates.toSorted(
      (a, b) =>
        a.year - b.year || started(a) - started(b) || (a.employer.id < b.employer.id ? -1 : 1),
    ),
    filed: filed.toSorted((a, b) => a.year - b.year),
  };
};

/** A line of the list of things to check. */
export interface Row {
  readonly text: string;
  /** The PDFs that were left out. One is named in the text, several aren't. */
  readonly files: ReadonlyArray<string>;
  /** The payslip to open. */
  readonly key: string | null;
}

/** The things to check as a list to read: what is wrong in the payslips first, then the
 * PDFs that were left out, the ones with the same reason on one line. */
export const rowsOf = (checks: ReadonlyArray<Check>): ReadonlyArray<Row> => {
  const reasons = [...new Set(checks.flatMap(({ left }) => (left === null ? [] : left.why)))];
  return [
    ...checks.flatMap(({ key, left, text }) => (left === null ? [{ text, files: [], key }] : [])),
    ...reasons.map((why) => {
      const same = checks.filter(({ left }) => left?.why === why);
      const files = same.flatMap(({ left }) => left?.file ?? []);
      const [only] = same;
      return same.length === 1 && only !== undefined
        ? { text: only.text, files, key: null }
        : { text: `${files.length} PDF ignorati: ${why}.`, files, key: null };
    }),
  ];
};

/** The payslip that one is compared with at first: its employer's in the month before, or
 * else the one just before it. */
export const before = (payslips: ReadonlyArray<Payslip>, slip: Payslip) => {
  const earlier = payslips.slice(
    0,
    payslips.findIndex((other) => other.key === slip.key),
  );
  const last = earlier.findLast((other) => monthKey(other) !== monthKey(slip));
  const own = earlier.find(
    (other) =>
      last !== undefined && monthKey(other) === monthKey(last) && sameEmployer(other, slip),
  );
  return own ?? earlier.at(-1);
};

/** The payslips of the last `count` months that have any. */
export const lastMonths = (payslips: ReadonlyArray<Payslip>, count: number) => {
  const first = [...new Set(payslips.map(monthKey))].slice(-count)[0];
  return first === undefined ? [] : payslips.filter((slip) => monthKey(slip) >= first);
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
    case "fund":
      return a.fund?.rate && b.fund?.rate && a.fund.rate !== b.fund.rate
        ? `La tua quota è passata ${fromTo(percent(a.fund.rate), percent(b.fund.rate))}.`
        : "";
    case "pay":
      return a.ral && b.ral && Math.abs(a.ral - b.ral) > 5
        ? `La RAL è passata da ${euroRounded(a.ral)} a ${euroRounded(b.ral)}.`
        : "";
    case "yearEnd":
      return "Succede a fine anno, o quando finisce il lavoro: l'IRPEF viene ricalcolata sull'intero anno.";
    case "recovery":
      return "Sono penali, somme che l'azienda si riprende, o debiti spostati da un mese all'altro.";
    case "tfr":
      return "È la liquidazione, pagata quando finisce il lavoro.";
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
      ? `voce nuova, ${now}`
      : after === 0
        ? `non c'è più, era ${was}`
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

export const FundYear = Schema.Struct({
  year: Schema.Number,
  /** The fund's name, when the payslips agree on one. */
  fund: Schema.NullOr(Schema.String),
  /** Null when the year's fund has none. */
  limit: Schema.NullOr(Schema.Number),
  /** From the employee and the employer, without the TFR. */
  paid: Schema.Number,
  /** The part of it that counts towards the limit: not what went to a fund without one. */
  counted: Schema.Number,
  /** Positive when over the limit. */
  over: Schema.NullOr(Schema.Number),
  months: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      employee: Schema.Number,
      employer: Schema.Number,
      tfr: Schema.Number,
      paidSoFar: Schema.Number,
      countedSoFar: Schema.Number,
    }),
  ),
});
export type FundYear = typeof FundYear.Type;

/** What went to the pension fund, against the deductible limit. */
export const fundYear = (payslips: ReadonlyArray<Payslip>, year: number): FundYear => {
  let paidSoFar = 0;
  let countedSoFar = 0;
  const slips = payslips.filter((slip) => slip.year === year);
  const funds = slips.flatMap(({ fund }) => (fund === null ? [] : [fund.name]));
  const limit = funds.length > 0 && !funds.some(hasLimit) ? null : deductibleLimit(year);
  const months = slips.map((slip) => {
    const employee = -total(slip, "fund");
    const employer = total(slip, "memoEmployer");
    paidSoFar = sum([paidSoFar, employee, employer]);
    if (hasLimit(slip.fund?.name ?? null)) {
      countedSoFar = sum([countedSoFar, employee, employer]);
    }
    return {
      key: slip.key,
      employee,
      employer,
      tfr: total(slip, "memoTfr"),
      paidSoFar,
      countedSoFar,
    };
  });
  return {
    year,
    fund: fundOf(slips),
    limit,
    paid: paidSoFar,
    counted: countedSoFar,
    over: limit === null ? null : round(countedSoFar - limit),
    months,
  };
};

const totals = {
  months: Schema.Number,
  categories: Schema.Array(
    Schema.Struct({ category: Schema.String, label: Schema.String, amount: Schema.Number }),
  ),
  net: Schema.Number,
  /** The pension fund's name, when the payslips agree on one. */
  fund: Schema.NullOr(Schema.String),
  fundEmployer: Schema.Number,
  fundTfr: Schema.Number,
};

/** What one employer paid in a year, with its country's names and only what it has. */
export const EmployerTotals = Schema.Struct({
  country: Country,
  /** Numbered when another one of the year has the same name. */
  employer: Schema.NullOr(Schema.String),
  ...totals,
  /** Null when its payslips never have it. */
  fundEmployer: Schema.NullOr(Schema.Number),
  fundTfr: Schema.NullOr(Schema.Number),
});
export type EmployerTotals = typeof EmployerTotals.Type;

/** Every year has the same categories, so that they line up. */
export const YearTotals = Schema.Struct({
  year: Schema.Number,
  ...totals,
  employers: Schema.Array(EmployerTotals),
});
export type YearTotals = typeof YearTotals.Type;

export const yearsOf = (payslips: ReadonlyArray<Payslip>) => [
  ...new Set(payslips.map((slip) => slip.year)),
];

/** Each employer's payslips, the earliest employer first. */
const byEmployer = (payslips: ReadonlyArray<Payslip>) => {
  const jobs: Array<[Payslip, ...Array<Payslip>]> = [];
  for (const slip of payslips) {
    // One that doesn't name its employer fits any of its country, so the whole job has to agree.
    const job = jobs.findLast((slips) => slips.every((other) => sameEmployer(other, slip)));
    if (job === undefined) jobs.push([slip]);
    else job.push(slip);
  }
  return jobs;
};

const nameOf = (job: ReadonlyArray<Payslip>) =>
  job.findLast((slip) => slip.employer?.name)?.employer?.name ?? null;

const employersIn = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<EmployerTotals> => {
  const jobs = byEmployer(payslips);
  return jobs.map((job) => {
    const name = nameOf(job);
    const namesakes = jobs.filter((other) => nameOf(other) === name);
    // A line of zero counts: it's there, unlike one that its payslips never have.
    const has = (category: Category) =>
      job.some((slip) => slip.items.some((item) => item.category === category));
    const known = totalsOf(
      job,
      categoriesOf(job).filter(([category]) => has(category)),
    );
    return {
      country: job[0].country,
      employer:
        name === null || namesakes.length === 1 ? name : `${name} (${namesakes.indexOf(job) + 1})`,
      ...known,
      fundEmployer: has("memoEmployer") ? known.fundEmployer : null,
      fundTfr: has("memoTfr") ? known.fundTfr : null,
    };
  });
};

const totalsOf = (
  payslips: ReadonlyArray<Payslip>,
  categories: ReadonlyArray<readonly [Category, string]>,
) => {
  const add = (value: (slip: Payslip) => number) => sum(payslips.map(value));
  return {
    months: monthsIn(payslips),
    categories: categories.map(([category, label]) => ({
      category,
      label,
      amount: add((slip) => total(slip, category)),
    })),
    net: add(netOf),
    fund: fundOf(payslips),
    fundEmployer: add((slip) => total(slip, "memoEmployer")),
    fundTfr: add((slip) => total(slip, "memoTfr")),
  };
};

export const years = (payslips: ReadonlyArray<Payslip>): ReadonlyArray<YearTotals> => {
  const used = categoriesOf(payslips).filter(([category]) =>
    payslips.some((slip) => total(slip, category)),
  );
  return yearsOf(payslips).map((year) => {
    const slips = payslips.filter((slip) => slip.year === year);
    return {
      year,
      ...totalsOf(slips, used),
      employers: employersIn(slips),
    };
  });
};

/** A year's categories, with what each employer paid of them and then the total. Null is
 * for an employer that never has that category. */
export const split = ({ categories, employers }: YearTotals) =>
  categories.flatMap(({ amount, category, label }) => {
    const own = employers.map((job) => job.categories.find((one) => one.category === category));
    const [name, ...others] = new Set(own.flatMap((one) => (one ? [one.label] : [])));
    return name === undefined
      ? []
      : {
          // The common name is only for countries that disagree.
          label: others.length === 0 ? name : label,
          amounts: [...own.map((one) => one?.amount ?? null), amount],
        };
  });
