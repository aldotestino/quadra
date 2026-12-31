import { Schema } from "effect";
import {
  type Certificate,
  type Fee,
  feeLine,
  LOWERS_TAX,
  onlyFees,
  saysExempt,
} from "./Certificate.ts";
import { COUNTRIES } from "./Countries.ts";
import { type Filed, filedTitle, lineOf, TOO_LITTLE, totalOf } from "./Filed.ts";
import { bracketsOf, incomeOf, placeOf, taxOn } from "./ForecastItaly.ts";
import { euro, euroRounded } from "./Format.ts";
import { Country, monthsIn, type Payslip, round, sum } from "./Payslip.ts";
import { placeNamed, progressive } from "./Places.ts";

// What the "modello 730" of a year should come to, from the certificates and the payslips. It
// is only for checking the real one: it can't be filed. It goes the way of the form's own
// "prospetto di liquidazione" (730-3), line by line and in whole euros, as in the tax office's
// instructions for the 730/2026.

/** The years of income whose rules and surtaxes the app has. */
export const RETURN_YEARS: ReadonlyArray<number> = [2025, 2026];
/** The form whose lines have these numbers. Another year's can move them. */
const NUMBERED = 2026;

/** How much of the town's surtax is paid ahead for the year after. */
const AHEAD = 0.3;
/** Medical expenses give a credit of this share of what is over this much: line E1. */
const MEDICAL = { rate: 0.19, free: 129.11 };

export const TaxReturn = Schema.Struct({
  /** The year of the income, and the form's, which is the one after. */
  year: Schema.Number,
  form: Schema.Number,
  /** Where each employer's figures come from. */
  sources: Schema.Array(
    Schema.Struct({
      employer: Schema.String,
      from: Schema.Literals(["cu", "payslips"]),
      /** Where the pay is from. Another country's has no certificate. */
      country: Country,
    }),
  ),
  /** The pay of another country, which a year has when the person was resident in Italy and
   * worked there too. Null for a year that has none. */
  abroad: Schema.NullOr(
    Schema.Struct({
      country: Country,
      /** What its payslips say: the pay less the contributions, and the tax withheld. */
      paid: Schema.Number,
      withheld: Schema.Number,
      /** What the return counts of them. They are others when the person says so. */
      income: Schema.Number,
      tax: Schema.Number,
      /** What comes off the Italian tax for it. */
      credit: Schema.Number,
    }),
  ),
  /** The days of work, out of 365. */
  days: Schema.Number,
  /** Where the surtaxes are of. Null when they couldn't be worked out. */
  town: Schema.NullOr(Schema.String),
  /** The steps, in the form's order. `line` is the number that the 730-3 has for it. */
  steps: Schema.Array(
    Schema.Struct({
      line: Schema.NullOr(Schema.String),
      name: Schema.String,
      amount: Schema.Number,
      /** What the real return has on that line. Null when there is none to hold it against. */
      filed: Schema.NullOr(Schema.Number),
    }),
  ),
  /** What each tax comes to: positive is given back, negative is still to pay. */
  results: Schema.Array(
    Schema.Struct({
      line: Schema.NullOr(Schema.String),
      name: Schema.String,
      amount: Schema.Number,
      /** Whether it's too little to be given back or taken, so the total leaves it out. */
      ignored: Schema.Boolean,
      filed: Schema.NullOr(Schema.Number),
    }),
  ),
  total: Schema.Number,
  /** The real return of the year, when its PDF is in the folder, beside this one. */
  real: Schema.NullOr(
    Schema.Struct({
      file: Schema.String,
      /** What its taxes come to. When it is given back, `offset` is the part that pays other
       * taxes with the F24, by the person's choice, and isn't paid out. */
      total: Schema.Number,
      offset: Schema.Number,
      /** Whether every line that both have is the same, and the real one has no other. */
      agrees: Schema.Boolean,
      /** The lines that the real one has and this one doesn't, or has as nothing. */
      extra: Schema.Array(Schema.Struct({ line: Schema.String, amount: Schema.Number })),
      /** The same in a sentence, in Italian. */
      verdict: Schema.String,
    }),
  ),
  /** The same in a sentence, and what to know about it, in Italian. */
  verdict: Schema.String,
  notes: Schema.Array(Schema.String),
});
export type TaxReturn = typeof TaxReturn.Type;

/** What the person's own return has and no employer knows. */
export interface Declared {
  /** The "oneri deducibili", line 13 of the 730-3. */
  readonly deductible?: number | undefined;
  /** The medical expenses of the year, as line E1 has them: their credit is worked out. */
  readonly medical?: number | undefined;
  /** The other credits for expenses and rent, lines 28 to 33, 37 and 38 of the 730-3. With
   * the medical expenses they take the place of the ones that the employer gave, which a
   * return has to have again. */
  readonly credits?: number | undefined;
  /** Where the person was resident for tax in the year. A year with pay of two countries
   * can't be worked out without it. */
  readonly resident?: Country | undefined;
  /** The tax paid for good in the other country, when it isn't the one that its payslips
   * withheld. */
  readonly foreignTax?: number | undefined;
  /** The conventional pay of the work there, which takes the place of the real one for who
   * stays abroad for more than 183 days in twelve months: article 51, comma 8-bis, of the
   * TUIR. Only then does the income count in part, and its tax with it. */
  readonly conventional?: number | undefined;
}

/** The other country that the year's payslips are of, when there is one. */
export const abroadIn = (payslips: ReadonlyArray<Payslip>, year: number): Country | null =>
  payslips.find((slip) => slip.year === year && slip.country !== "it")?.country ?? null;

/** What one employer has of the year. */
interface Source {
  readonly employer: string;
  readonly from: "cu" | "payslips";
  readonly country: Country;
  /** Whether its certificate is on the form of the year before, which can't say every bonus. */
  readonly early: boolean;
  readonly income: number;
  readonly fixedTerm: boolean;
  readonly relief: number;
  readonly days: number;
  /** The first and the last day of the year that the job had, counted from 1. Null when only
   * the days are known. */
  readonly period: readonly [from: number, to: number] | null;
  readonly irpef: number;
  readonly family: number;
  readonly expenses: number;
  /** The surtaxes that were withheld, or will be. Only a certificate says them. */
  readonly surtaxes: {
    readonly regional: number;
    readonly municipal: number;
    /** What the employer takes ahead for the year after. */
    readonly ahead: number;
  } | null;
  /** The bonuses that were paid. Null when only the tax office could say. */
  readonly integrative: number | null;
  readonly exempt: number | null;
}

/** The form has no cents. */
const whole = (amount: number) => Math.round(amount);

/** The lines of what the person's own return has: the deductible expenses, and the credits for
 * expenses and rent. */
export const DEDUCTIBLE = "13";
export const EXPENSES = "28–33, 37–38";
/** The lines of the real return that follow from the others: no row here is of them. */
const DERIVED = [48, 60, 71];
/** The numbers that a row is of: `28–33, 37–38` is eight of them. */
const numbersOf = (line: string) =>
  line.split(",").flatMap((part) => {
    const [from = Number.NaN, to = from] = part.split("–").map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  });
/** The ratios of the credits are cut at four decimals. */
const ratio = (value: number) => Math.floor(round(value * 1_000_000) / 100) / 10_000;

const YEAR = 365;
const daysOf = (slips: ReadonlyArray<Payslip>) => Math.round((monthsIn(slips) * YEAR) / 12);

/** When a certificate's job was, in its year. One that counts another job's days too says only
 * when the last one was. */
const periodOf = ({ days, end, others, start, year }: Certificate): Source["period"] => {
  if (start === null || others !== null) return null;
  const dayOf = (date: string) =>
    Math.round((Date.parse(date) - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  const from = Math.max(1, dayOf(start));
  const to = Math.min(YEAR, end === null ? YEAR : dayOf(end));
  return to - from + 1 >= Math.max(1, days ?? 1) ? [from, to] : null;
};

/** The days of work of all the jobs. The ones that two of them share count once: so there can't
 * be more than the days when there was a job. */
const daysOfAll = (sources: ReadonlyArray<Source>) => {
  const dated = sources.flatMap(({ days, period }) =>
    period === null ? [] : [{ days, period, span: period[1] - period[0] + 1 }],
  );
  const covered = (jobs: typeof dated) =>
    new Set(
      jobs.flatMap(({ period: [from], span }) => Array.from({ length: span }, (_, i) => from + i)),
    ).size;
  const there = covered(dated);
  const added = sum(sources.map(({ days }) => days));
  const known = sum(dated.map(({ days }) => days));
  const days = Math.min(YEAR, added - known + Math.min(known, there));
  const shared = sum(dated.map(({ span }) => span)) > there;
  /** The days that there are for sure: a job's own, or the ones of the jobs that had them all. */
  const least = Math.max(
    covered(dated.filter((job) => job.days >= job.span)),
    ...sources.map((job) => job.days),
  );
  return {
    added,
    days,
    /** Whether some days could still be counted twice: a job without its dates can share any,
     * and so can one that had fewer days than its dates have. */
    unsure:
      days > least &&
      (dated.length < sources.length || (shared && dated.some((job) => job.days < job.span))),
  };
};

/** The certificates that say something of their own: a second employer that counted the first
 * one's income makes the first one's certificate a copy. */
const uncounted = (certificates: ReadonlyArray<Certificate>) => {
  const copies = new Set<Certificate>();
  /** Income of others that no certificate here has: payslips can. */
  const elsewhere: Array<{ readonly by: string; readonly income: number }> = [];
  let unsure = false;
  for (const one of certificates) {
    if (one.others === null) continue;
    const { income } = one.others;
    const rest = certificates.filter((other) => other !== one && !copies.has(other));
    const near = (amount: number) => Math.abs(amount - income) < 1;
    const same = rest.find((other) => near(other.income));
    if (same !== undefined) copies.add(same);
    else if (near(sum(rest.map((other) => other.income))))
      rest.forEach((other) => copies.add(other));
    else {
      elsewhere.push({ by: one.employer.id, income });
      if (rest.length > 0) unsure = true;
    }
  }
  return { own: certificates.filter((one) => !copies.has(one)), elsewhere, unsure };
};

/** Whether payslips have the income that a certificate says. They can round it, or miss a bit. */
const alike = (certified: number, paid: number) =>
  Math.abs(certified - paid) <= Math.max(1, certified * 0.02);

const fromCertificate = (one: Certificate, slips: ReadonlyArray<Payslip>): Source => {
  const own = slips.filter((slip) => slip.employer?.id === one.employer.id);
  return {
    employer: own.find((slip) => slip.employer?.name)?.employer?.name ?? one.employer.name ?? "",
    from: "cu",
    country: "it",
    early: one.early,
    income: one.income,
    fixedTerm: (one.fixedTerm ?? 0) > 0,
    relief: one.relief ?? 0,
    days: one.days ?? (own.length === 0 ? YEAR : daysOf(own)),
    period: one.days === null ? null : periodOf(one),
    irpef: one.irpef ?? 0,
    family: one.family ?? 0,
    expenses: one.expenses ?? 0,
    surtaxes: {
      regional: one.regional ?? 0,
      municipal: (one.municipalPaid ?? 0) + (one.municipal ?? 0),
      ahead: one.municipalAhead ?? 0,
    },
    integrative: one.integrative ?? 0,
    // An unknown form can have the sum in a box that the app doesn't look at, and the form of
    // the year before can have no box for it.
    exempt: saysExempt(one) ? (one.exempt ?? 0) : null,
  };
};

const fromPayslips = (own: ReadonlyArray<Payslip>, before: number): Source => {
  const printed = own.findLast((slip) => slip.taxable !== null)?.taxable ?? null;
  const added = incomeOf(own);
  // The income since January can count an earlier job's, which has a source of its own.
  const counts = printed !== null && before > 0 && printed > added + before / 2;
  const lowered = sum(
    own.flatMap(({ items }) =>
      items.flatMap(({ amount, category, label }) =>
        category === "bonus" && LOWERS_TAX.test(label) ? amount : [],
      ),
    ),
  );
  return {
    employer: own.find((slip) => slip.employer?.name)?.employer?.name ?? "",
    from: "payslips",
    country: "it",
    early: false,
    income: printed === null ? added : counts ? round(printed - before) : printed,
    fixedTerm: false,
    relief: 0,
    days: daysOf(own),
    period: null,
    irpef: round(-taxOn(own) - lowered),
    family: 0,
    expenses: 0,
    surtaxes: null,
    integrative: null,
    exempt: null,
  };
};

/** The employee's credit of article 13, on a year's income: without the 65 € that some get. */
const workCredit = (income: number, part: number, fixedTerm: boolean) => {
  // The least there is doesn't depend on the days.
  if (income <= 15_000) return Math.max(1955 * part, fixedTerm ? 1380 : 690);
  if (income <= 28_000) return (1910 + 1190 * ratio((28_000 - income) / 13_000)) * part;
  return income <= 50_000 ? 1910 * ratio((50_000 - income) / 22_000) * part : 0;
};

/** The credit for occasional work, which takes the employee's one's place when it's more. */
const feeCredit = (income: number) => {
  const more = income > 11_000 && income <= 17_000 ? 50 : 0;
  if (income <= 5500) return 1265;
  if (income <= 28_000) return 500 + 765 * ratio((28_000 - income) / 22_500) + more;
  return income <= 50_000 ? 500 * ratio((50_000 - income) / 22_000) : 0;
};

/** The deduction of the law 207/2024, comma 6. */
const wedgeCredit = (income: number, part: number) => {
  if (income <= 20_000 || income > 40_000) return 0;
  return (income <= 32_000 ? 1000 : 1000 * ratio((40_000 - income) / 8000)) * part;
};

/** Its sum that isn't income, comma 4: the rate is the one of a whole year of that pay. */
const exemptSum = (income: number, reference: number, part: number) => {
  if (reference > 20_000 || income <= 0) return 0;
  const yearly = income / part;
  return income * (yearly <= 8500 ? 0.071 : yearly <= 15_000 ? 0.053 : 0.048);
};

/** The "trattamento integrativo" of DL 3/2020. */
const integrativeOf = (options: {
  readonly reference: number;
  readonly part: number;
  /** The tax on the pay, and the one of the return. */
  readonly onPay: number;
  readonly gross: number;
  readonly work: number;
  readonly family: number;
}) => {
  const { family, gross, onPay, part, reference, work } = options;
  if (onPay <= work - 75 * part || reference > 28_000) return 0;
  if (reference <= 15_000) return 1200 * part;
  return Math.min(1200 * part, Math.max(0, family + work - gross));
};

const listed = (names: ReadonlyArray<string>) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;

/** What the year's employers have to say, or why it isn't enough for a return. */
const sourcesOf = (
  payslips: ReadonlyArray<Payslip>,
  certificates: ReadonlyArray<Certificate>,
  year: number,
  declared: Declared,
) => {
  const slips = payslips.filter((slip) => slip.year === year);
  const italian = slips.filter((slip) => slip.country === "it");
  const foreign = slips.filter((slip) => slip.country !== "it");
  const certified = certificates.filter((one) => one.year === year);
  const jobs = certified.filter((one) => !onlyFees(one));
  const { elsewhere, own, ...rest } = uncounted(jobs);
  let { unsure } = rest;
  // A country taxes all the income of who lives there, and of the others only what is earned
  // there: so the same payslips make another return, or none, by where the person was resident.
  const away = declared.resident ?? abroadIn(payslips, year);
  if (away !== null && away !== "it" && declared.resident === undefined) {
    return {
      why: `Nel ${year} ci sono anche buste paga in ${COUNTRIES[away].name}: il conto dipende da dove avevi la residenza fiscale quell'anno, che di solito è il Paese in cui hai vissuto per più di metà dell'anno. Da residente in Italia il 730 conta anche lo stipendio preso in ${COUNTRIES[away].name}, e scala l'imposta pagata lì.`,
    };
  }
  if (away !== null && away !== "it") {
    return {
      why: `Con la residenza fiscale in ${COUNTRIES[away].name} nel ${year} il 730 non si può usare: è per chi è residente in Italia. L'Italia tassa solo lo stipendio del lavoro fatto in Italia, con il modello Redditi Persone Fisiche, e in ${COUNTRIES[away].name} si dichiara tutto l'anno, scalando l'imposta pagata in Italia. Questo conto l'app non lo fa.`,
    };
  }
  if (own.some(({ unlike }) => (unlike ?? 0) > 0)) {
    return {
      why: `Una CU del ${year} ha anche redditi diversi dal lavoro dipendente, come una pensione: hanno detrazioni loro, che l'app non sa calcolare.`,
    };
  }
  // The others have reductions of their own, or don't go in a 730 at all.
  const other = certified.find(({ fees }) =>
    fees.some((fee) => feeLine(fee) !== "D5" || (fee.final ?? 0) !== 0),
  );
  if (other !== undefined) {
    const reasons = other.fees.flatMap(({ reason }) => reason ?? []);
    return {
      why: `La CU di ${other.employer.name ?? other.employer.id} ha un compenso${reasons.length === 0 ? "" : ` con causale ${listed(reasons)}`}: l'app sa mettere nel 730 solo quelli occasionali, del rigo D5.`,
    };
  }
  const fees = certified.flatMap((one) =>
    one.fees.map((fee) => ({ fee, from: one.employer.name ?? one.employer.id })),
  );
  const sources = own.map((one) => fromCertificate(one, slips));
  const known = new Set(jobs.map(({ employer }) => employer.id));
  const bare = [...new Set(italian.map((slip) => slip.employer?.id ?? null))]
    .filter((id) => id === null || !known.has(id))
    .map((id) => {
      const of = italian.filter((slip) => (slip.employer?.id ?? null) === id);
      return { id, of, income: fromPayslips(of, 0).income };
    });
  /** Whether these payslips end before the last one of that employer: only what came before
   * can be in its certificate. */
  const precedes = (of: ReadonlyArray<Payslip>, by: string) => {
    const its = italian.findLast((slip) => slip.employer?.id === by);
    return its === undefined || its.key > (of.at(-1)?.key ?? "");
  };
  /** Whether a certificate has these payslips' income already, and whether that is certain. */
  const counted = (id: string | null, of: ReadonlyArray<Payslip>, income: number) => {
    // Payslips that don't name their employer fit any, as everywhere in the app.
    if (id === null && jobs.length > 0) {
      return { yes: true, sure: jobs.some((one) => alike(one.income, income)) };
    }
    const could = elsewhere.filter(({ by }) => precedes(of, by));
    const sure = could.some((one) => {
      const before = bare.filter((other) => precedes(other.of, one.by));
      const together = sum(before.map((other) => other.income));
      return alike(one.income, income) || alike(one.income, together);
    });
    // Otherwise it could still be what a later employer counted, and nothing here explains.
    return { yes: could.length > 0, sure: sure || could.length === 0 };
  };
  for (const { id, income, of } of bare) {
    const last = of.at(-1);
    if (last === undefined) continue;
    const already = counted(id, of, income);
    if (!already.sure) unsure = true;
    if (already.yes) continue;
    const later = payslips.some((slip) => slip.key > last.key && slip.employer?.id !== id);
    if (last.month !== 12 && !last.ended && !later) {
      return {
        why: `Le buste paga del ${year} non arrivano a dicembre: il conto si può fare quando l'anno è finito, o con la CU.`,
      };
    }
    sources.push(fromPayslips(of, sum(sources.map(({ income }) => income))));
  }

  // The pay of the other country, which a resident declares with the rest. Its employer
  // withholds nothing for Italy, and pays none of Italy's bonuses.
  const last = foreign.at(-1);
  if (last === undefined) return { sources, fees, unsure, abroad: null };
  if (last.month !== 12 && !payslips.some((slip) => slip.key > last.key)) {
    return {
      why: `Le buste paga del ${year} non arrivano a dicembre: il conto si può fare quando l'anno è finito, o con la CU.`,
    };
  }
  const paid = round(incomeOf(foreign));
  const withheld = round(-taxOn(foreign));
  const income = Math.max(0, declared.conventional ?? paid);
  const tax = Math.max(0, declared.foreignTax ?? withheld);
  const employers = [...new Set(foreign.flatMap((slip) => slip.employer?.name ?? []))];
  sources.push({
    employer: listed(employers),
    from: "payslips",
    country: last.country,
    early: false,
    income,
    fixedTerm: false,
    relief: 0,
    days: daysOf(foreign),
    period: null,
    irpef: 0,
    family: 0,
    expenses: 0,
    surtaxes: { regional: 0, municipal: 0, ahead: 0 },
    integrative: 0,
    exempt: 0,
  });
  return {
    sources,
    fees,
    unsure,
    abroad: {
      country: last.country,
      paid,
      withheld,
      income,
      tax,
      // A conventional pay under the real one makes the income count in part: so does its tax.
      counted: paid > 0 && income < paid ? (tax * income) / paid : tax,
    },
  };
};

/** Works out a year's return. `why` says what is missing for it. Undefined when the year has
 * nothing Italian to declare. */
export const taxReturn = (
  payslips: ReadonlyArray<Payslip>,
  certificates: ReadonlyArray<Certificate>,
  year: number,
  declared: Declared = {},
  /** The real return of that year, to hold this one against. */
  filed?: Filed,
): { readonly found: TaxReturn } | { readonly why: string } | undefined => {
  const something =
    certificates.some((one) => one.year === year) ||
    payslips.some((slip) => slip.year === year && slip.country === "it");
  if (!something) return undefined;
  if (!RETURN_YEARS.includes(year)) {
    return {
      why: `L'app ha le regole del 730 solo per i redditi del ${listed(RETURN_YEARS.map(String))}.`,
    };
  }
  const read = sourcesOf(payslips, certificates, year, declared);
  if (read.sources === undefined) return { why: read.why };
  const { abroad, fees, sources, unsure } = read;

  const add = (amount: (source: Source) => number) => sum(sources.map((one) => whole(amount(one))));
  /** The same when every source says it, and null when one doesn't. */
  const known = (amount: (source: Source) => number | null) =>
    sources.some((one) => amount(one) === null) ? null : add((one) => amount(one) ?? 0);

  const pay = add((one) => one.income);
  const addFees = (amount: (fee: Fee) => number) => sum(fees.map(({ fee }) => whole(amount(fee))));
  const paidFees = addFees(({ exempt, gross }) => gross - exempt);
  const income = pay + paidFees;
  const reference = income + add((one) => one.relief);
  const worked = daysOfAll(sources);
  const { days } = worked;
  const part = days / YEAR;

  // The real return can be held against this one only line by line, by numbers that are known.
  const real = filed !== undefined && filed.year === year && year + 1 === NUMBERED ? filed : null;
  // What it has of the person's own is what they would write, until they do.
  const deductible = Math.max(
    0,
    whole(declared.deductible ?? (real === null ? 0 : lineOf(real, numbersOf(DEDUCTIBLE)))),
  );
  const taxable = Math.max(0, income - deductible);
  const brackets = bracketsOf(year);
  const gross = whole(progressive(taxable, brackets));
  const work =
    sources.length === 0
      ? 0
      : workCredit(
          income,
          part,
          sources.some(({ fixedTerm }) => fixedTerm),
        );
  const middle = sources.length > 0 && income > 25_000 && income <= 35_000 ? 65 : 0;
  // The two can't be added up: the better one counts.
  const forFees = paidFees > 0 ? whole(feeCredit(income)) : 0;
  const isForFees = forFees > whole(work + middle);
  const credit = isForFees ? forFees : whole(work + middle);
  const family = add((one) => one.family);
  const given = add((one) => one.expenses);
  // What was spent on health gives a credit of its own. With the other credits that the person
  // says, it takes the place of the ones that the employer gave.
  const medical = Math.max(0, whole(declared.medical ?? 0));
  const cure = whole(Math.max(0, medical - MEDICAL.free) * MEDICAL.rate);
  const typed = declared.credits !== undefined || declared.medical !== undefined;
  const expenses = typed
    ? Math.max(0, whole(declared.credits ?? 0)) + cure
    : real === null
      ? given
      : lineOf(real, numbersOf(EXPENSES));
  const wedge = whole(wedgeCredit(reference, part));
  const credits = family + credit + expenses + wedge;
  const net = Math.max(0, gross - credits);
  // The tax paid abroad comes off the Italian one, up to the share of the gross tax that the
  // income from abroad has in the whole income, and to the tax that is left: article 165 of the
  // TUIR, and article 22 of the treaty with Spain.
  const offset =
    abroad === null || income === 0
      ? 0
      : Math.min(
          whole(abroad.counted),
          whole((gross * Math.min(whole(abroad.income), income)) / income),
          net,
        );
  const due = net - offset;
  const where = abroad === null ? "" : COUNTRIES[abroad.country].name;
  const withheld = add((one) => one.irpef) + addFees((fee) => fee.withheld ?? 0);

  const bonus = (due: number, paid: number | null) =>
    paid === null ? null : { due: whole(due), paid, change: whole(due) - paid };
  /** The certificates whose form can't say whether the sum of the law 207/2024 was paid. */
  const unsaid = sources.filter((one) => one.early && one.exempt === null);
  const dueExempt = exemptSum(pay, reference, part);
  const paidExempt = known((one) => (unsaid.includes(one) ? 0 : one.exempt));
  // What such a certificate's employer paid isn't known. When no sum is due, what the others
  // paid goes back all the same: otherwise the sum is left as the employers had it.
  const exempt = bonus(
    dueExempt,
    unsaid.length === 0 || (whole(dueExempt) === 0 && (paidExempt ?? 0) > 0) ? paidExempt : null,
  );
  const integrative = bonus(
    integrativeOf({
      reference,
      part,
      onPay: progressive(pay, brackets),
      gross,
      work,
      family,
    }),
    known((one) => one.integrative),
  );

  // A year's surtaxes are withheld the year after. Before that, the town is the latest known.
  const place = placeOf(payslips, year) ?? placeOf(payslips);
  const then = place && (placeNamed(place.town, place.region, year) ?? place);
  const paidRegional = known((one) => one.surtaxes?.regional ?? null);
  const paidMunicipal = known((one) => one.surtaxes?.municipal ?? null);
  const paidAhead = known((one) => one.surtaxes?.ahead ?? null);
  // Who owes no IRPEF owes no surtax: after the credit for the tax paid abroad, too.
  const surtaxes =
    then === null || paidRegional === null || paidMunicipal === null
      ? null
      : {
          regional: { due: due === 0 ? 0 : whole(then.regional(taxable)), paid: paidRegional },
          municipal: { due: due === 0 ? 0 : whole(then.municipal(taxable)), paid: paidMunicipal },
        };

  // Each employer takes the advance on its own income: the return takes the rest.
  const ahead =
    surtaxes === null || paidAhead === null
      ? null
      : { due: whole(surtaxes.municipal.due * AHEAD), paid: paidAhead };

  const numbered = (line: string | null) => (year + 1 === NUMBERED ? line : null);
  const step = (line: string | null, name: string, amount: number) => ({
    line: numbered(line),
    name,
    amount,
    filed: real === null || line === null ? null : lineOf(real, numbersOf(line)),
  });
  /** A step that says nothing when it's zero. */
  const some = (line: string, name: string, amount: number) =>
    amount === 0 ? [] : [step(line, name, amount)];
  const changed = (
    found: ReturnType<typeof bonus>,
    name: string,
    lines: readonly [due: string, given: string, back: string],
  ) =>
    found === null || (found.due === 0 && found.paid === 0)
      ? []
      : [
          step(lines[0], `${name}: spettante`, found.due),
          ...some(lines[1], `${name}: ancora da avere`, Math.max(0, found.change)),
          ...some(lines[2], `${name}: da restituire`, Math.max(0, -found.change)),
        ];

  const result = (line: string, name: string, amount: number) => ({
    line: numbered(line),
    name,
    amount,
    ignored: amount !== 0 && Math.abs(amount) <= TOO_LITTLE,
    filed: real === null ? null : (real.results[line] ?? 0),
  });
  const results = [
    result("91", "IRPEF", withheld - due + (exempt?.change ?? 0) + (integrative?.change ?? 0)),
    ...(surtaxes === null
      ? []
      : [
          result("92", "Addizionale regionale", surtaxes.regional.paid - surtaxes.regional.due),
          result("93", "Addizionale comunale", surtaxes.municipal.paid - surtaxes.municipal.due),
        ]),
  ];
  if (ahead !== null && ahead.due > ahead.paid) {
    results.push(result("97", `Acconto comunale ${year + 1}`, ahead.paid - ahead.due));
  }
  const steps = [
    // Alone it is the same as the whole income, so it is there to be held against the real one.
    ...(fees.length === 0 && abroad === null && real === null
      ? []
      : [step("4", "Redditi di lavoro dipendente", pay)]),
    ...(abroad === null ? [] : [step(null, `di cui dal lavoro in ${where}`, whole(abroad.income))]),
    ...(fees.length === 0 ? [] : [step("5", "Altri redditi, dai compensi", paidFees)]),
    step("11", "Reddito complessivo", income),
    ...some(DEDUCTIBLE, "Oneri deducibili", deductible),
    step("14", "Reddito imponibile", taxable),
    step("16", "Imposta lorda", gross),
    ...some("21–24", "Detrazioni per i familiari", family),
    isForFees
      ? step("27", "Detrazione per altri redditi", credit)
      : step("25", "Detrazione per lavoro dipendente", credit),
    ...some(EXPENSES, "Detrazioni per spese", expenses),
    ...some("34", "Ulteriore detrazione", wedge),
    step("50", "Imposta netta", net),
    ...(abroad === null ? [] : [step("53", `Credito per l'imposta pagata in ${where}`, offset)]),
    step("59", "Ritenute IRPEF", withheld),
    ...changed(exempt, "Somma che non è reddito", ["65", "66", "67"]),
    ...changed(integrative, "Trattamento integrativo", ["68", "69", "70"]),
    ...(surtaxes === null
      ? []
      : [
          step("72", "Addizionale regionale dovuta", surtaxes.regional.due),
          step("73", "Addizionale regionale nella CU", surtaxes.regional.paid),
          step("75", "Addizionale comunale dovuta", surtaxes.municipal.due),
          step("76", "Addizionale comunale nella CU", surtaxes.municipal.paid),
        ]),
    ...(ahead === null
      ? []
      : [
          ...some("78", `Acconto comunale ${year + 1} dovuto`, ahead.due),
          ...some("79", `Acconto comunale ${year + 1} nella CU`, ahead.paid),
        ]),
  ];
  const total = sum(results.flatMap(({ amount, ignored }) => (ignored ? [] : amount)));

  // The real return beside this one: the rows that differ, and what it has that this doesn't.
  const covered = new Set(steps.flatMap(({ line }) => (line === null ? [] : numbersOf(line))));
  const extra =
    real === null
      ? []
      : [
          ...Object.entries(real.lines).filter(
            ([line]) => !covered.has(Number(line)) && !DERIVED.includes(Number(line)),
          ),
          ...Object.entries(real.results).filter(
            ([line]) => !results.some((one) => one.line === line),
          ),
        ].map(([line, amount]) => ({ line, amount }));
  const differing = [...steps, ...results].filter(
    ({ amount, filed }) => filed !== null && filed !== amount,
  );
  const comes = (amount: number) =>
    amount === 0
      ? "chiude in pari"
      : amount > 0
        ? `dà un rimborso di ${euroRounded(amount)}`
        : `chiede ${euroRounded(-amount)}`;
  /** The same of the real one, which can use a part of what comes back to pay other taxes. */
  const paidOut = (amount: number, offset: number) =>
    amount > 0 && offset > 0
      ? `dà un credito di ${euroRounded(amount)}: ${euroRounded(offset)} per pagare altre imposte con l'F24, e ${euroRounded(amount - offset)} a rimborso`
      : comes(amount);
  const apart = differing.length + extra.length;
  const held =
    real === null
      ? null
      : {
          file: real.file,
          total: totalOf(real),
          offset: real.offset,
          agrees: apart === 0 && totalOf(real) === total,
          extra,
          verdict:
            apart === 0 && totalOf(real) === total
              ? `Il tuo ${filedTitle(real)} ${paidOut(totalOf(real), real.offset)}, e la stima torna con lui rigo per rigo.`
              : `Il tuo ${filedTitle(real)} ${paidOut(totalOf(real), real.offset)}. La stima non torna ${apart === 1 ? "in un rigo" : apart === 0 ? "nel totale" : `in ${apart} righi`}.`,
        };

  const bare = sources.filter(({ country, from }) => from === "payslips" && country === "it");
  const named = listed(bare.map(({ employer }) => employer || "un datore di lavoro"));
  /** What of the person's own is the real return's, since they didn't write it. */
  const borrowed =
    real === null
      ? []
      : [
          ...(declared.deductible === undefined && deductible > 0
            ? [`gli oneri deducibili, ${euroRounded(deductible)}`]
            : []),
          ...(typed || expenses === 0 ? [] : [`le detrazioni per spese, ${euroRounded(expenses)}`]),
        ];
  const notes = [
    "È una stima per controllare il 730 vero. Non è una dichiarazione e non si può presentare.",
    `Conta solo il lavoro dipendente${fees.length === 0 ? "" : " e i compensi occasionali delle CU"}. Case, altri redditi, premi di risultato, crediti e acconti dell'anno prima non ci sono.`,
    ...(fees.length === 0
      ? []
      : [
          `${fees.length === 1 ? "Il compenso" : "I compensi"} di ${listed([...new Set(fees.map(({ from }) => from))])} qui ${fees.length === 1 ? "è" : "sono"} al lordo: nel rigo D5 si possono togliere le spese sostenute per ${fees.length === 1 ? "averlo" : "averli"}.`,
        ]),
    ...(bare.length === 0
      ? []
      : [
          `${bare.length === 1 ? "Manca la CU" : "Mancano le CU"} di ${named}: i conti partono dalle buste paga, senza le addizionali e dando per giusti i bonus fiscali.`,
        ]),
    ...(unsaid.length === 0
      ? []
      : [
          `${unsaid.length === 1 ? "La CU" : "Le CU"} di ${listed(unsaid.map(({ employer }) => employer || "un datore di lavoro"))} ${unsaid.length === 1 ? "è" : "sono"} sul modello dell'anno prima, che non ha la casella della somma che non è reddito: quella pagata da ${unsaid.length === 1 ? "questo datore" : "questi datori"} di lavoro qui non è contata. Con la CU definitiva, che è nel cassetto fiscale dell'Agenzia delle Entrate, si controlla anche quella.`,
        ]),
    ...(bare.length === 0 && then === null
      ? ["Le buste paga non dicono in quale Comune abiti, quindi mancano le addizionali."]
      : []),
    ...(surtaxes === null || then === null
      ? []
      : [
          `Le addizionali sono quelle di ${then.town} (${then.province}), preso dalle buste paga. Conta dove abitavi il 1° gennaio ${year}. Gli sconti per i figli e altri casi particolari non ci sono.`,
        ]),
    ...(family === 0
      ? []
      : [
          `Le detrazioni per i familiari, ${euroRounded(family)}, sono quelle della CU e non sono ricalcolate.`,
        ]),
    ...(given === 0
      ? []
      : [
          typed
            ? `Le detrazioni per spese già date dal datore di lavoro, ${euroRounded(given)}, qui non ci sono: contano quelle che hai scritto, come nel 730 vero.`
            : `Le detrazioni per spese, ${euroRounded(given)}, sono quelle già date dal datore di lavoro: nel 730 vero vanno indicate di nuovo.`,
        ]),
    ...(borrowed.length === 0 || real === null
      ? []
      : [
          `Dal tuo ${filedTitle(real)}: ${borrowed.join(" e ")}. Quello che scrivi tu prende il loro posto.`,
        ]),
    ...(extra.length === 0
      ? []
      : [
          `Il tuo 730 ha anche ${listed(extra.map(({ amount, line }) => `il rigo ${line}, ${euroRounded(amount)}`))}: nella stima ${extra.length === 1 ? "non c'è, o vale" : "non ci sono, o valgono"} zero.`,
        ]),
    ...(medical === 0
      ? []
      : [
          cure === 0
            ? `Le spese sanitarie, ${euroRounded(medical)}, non danno detrazione: conta solo quello che supera ${euro(MEDICAL.free)}.`
            : `Le spese sanitarie, ${euroRounded(medical)}, danno ${euroRounded(cure)} di detrazione: il 19% di quello che supera ${euro(MEDICAL.free)}.`,
        ]),
    ...(abroad === null
      ? []
      : [
          `Da residente in Italia nel ${year} dichiari anche lo stipendio preso in ${where}, e l'imposta pagata lì si scala da quella italiana, fino all'IRPEF che pesa su quel reddito: è il rigo G4 del 730.`,
          declared.conventional === undefined
            ? `Il reddito del lavoro in ${where} qui è ${euroRounded(abroad.income)}, la paga meno i contributi delle buste paga. Chi resta all'estero più di 183 giorni in dodici mesi dichiara al suo posto una retribuzione convenzionale, fissata ogni anno con un decreto: se è il tuo caso, scrivila.`
            : `Il reddito del lavoro in ${where} qui è la retribuzione convenzionale che hai scritto, ${euroRounded(abroad.income)}, al posto di ${euroRounded(abroad.paid)} delle buste paga.`,
          ...(abroad.counted < abroad.tax
            ? [
                `È meno della paga vera, quindi dell'imposta pagata in ${where} conta la stessa parte: ${euroRounded(abroad.counted)}.`,
              ]
            : []),
          `L'imposta pagata in ${where} è ${euroRounded(abroad.tax)}, ${declared.foreignTax === undefined ? "quella trattenuta sulle buste paga" : "come hai scritto"}: conta solo quella definitiva, che non può più essere rimborsata.`,
          `Chi nel ${year + 1} non è più residente in Italia non può usare il 730: presenta il modello Redditi Persone Fisiche, con gli stessi conti.`,
        ]),
    ...(worked.added > days
      ? [
          `I giorni di lavoro sommano ${worked.added}, ma quelli in comune tra due lavori contano una volta sola: qui sono ${days}.`,
        ]
      : []),
    ...(worked.unsure
      ? [
          `Di alcuni lavori non si sa quali giorni hanno in comune con gli altri. Se ce ne sono, i giorni di lavoro sono meno di ${days} e le detrazioni più basse di così.`,
        ]
      : []),
    ...(unsure
      ? [
          "Non è chiaro se tutti i redditi delle buste paga e delle CU sono contati una volta sola: controlla il reddito complessivo.",
        ]
      : []),
    ...(results.some(({ ignored }) => ignored)
      ? [
          `Un'imposta fino a ${euro(TOO_LITTLE)} non si rimborsa e non si trattiene: resta fuori dal totale.`,
        ]
      : []),
    ...(due - withheld > 51
      ? [
          `Con un debito IRPEF il 730 può chiedere anche un acconto IRPEF per il ${year + 1}, che qui non c'è.`,
        ]
      : []),
  ];

  return {
    found: {
      year,
      form: year + 1,
      sources: [
        ...sources.map(({ country, employer, from }) => ({ employer, from, country })),
        ...[...new Set(fees.map(({ from }) => from))].map((employer) => ({
          employer,
          from: "cu" as const,
          country: "it" as const,
        })),
      ],
      abroad:
        abroad === null
          ? null
          : {
              country: abroad.country,
              paid: abroad.paid,
              withheld: abroad.withheld,
              income: abroad.income,
              tax: abroad.tax,
              credit: offset,
            },
      days,
      town: surtaxes === null || then === null ? null : `${then.town} (${then.province})`,
      steps,
      results,
      total,
      real: held,
      verdict:
        total === 0
          ? `Il 730 del ${year + 1} dovrebbe chiudersi in pari.`
          : total > 0
            ? `Il 730 del ${year + 1} dovrebbe dare un rimborso di circa ${euroRounded(total)}.`
            : `Il 730 del ${year + 1} dovrebbe chiedere circa ${euroRounded(-total)}.`,
      notes,
    },
  };
};
