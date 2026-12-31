import { Schema } from "effect";
import { euro } from "./Format.ts";
import { Employer, type Payslip, round, sum } from "./Payslip.ts";
import type { Document } from "./Pdf.ts";

// The "Certificazione Unica": what an employer tells the tax office, and the employee, about
// a year. It is one form for everybody, drawn by whoever prints it, with a number in each
// box. So it is read by those numbers, and by where things are on the page.

/** What a certificate says of itself, whoever prints it: the law it is for, or the title of its
 * page about a job or about fees. The tax office's own copies can have the first as a drawing,
 * not as text. */
const SAYS = [
  "COMMI 6-ter e 6-quater",
  "CERTIFICAZIONE LAVORO DIPENDENTE, ASSIMILATI ED ASSISTENZA FISCALE",
  "CERTIFICAZIONE LAVORO AUTONOMO, PROVVIGIONI E REDDITI DIVERSI",
];

/** The boxes whose numbers change with the year of the form, which is the year after the
 * income's. A form that isn't here is one whose boxes the app doesn't know yet. */
const FORMS: Readonly<
  Record<
    number,
    {
      /** What another employer paid and withheld, which this one counted too. */
      readonly others: {
        readonly income: ReadonlyArray<number>;
        readonly irpef: number;
        readonly regional: number;
        readonly municipal: number;
      };
      /** The sum that isn't income, of the law 207/2024. Older forms don't have it. */
      readonly exempt: number | null;
      /** The days of work again, in a box whose number is its own. */
      readonly days: number | null;
      /** Income left out for who moved to Italy, which still counts for the bonuses. */
      readonly relief: number | null;
    }
  >
> = {
  2025: {
    others: { income: [531, 532, 533, 534, 535], irpef: 543, regional: 544, municipal: 546 },
    exempt: null,
    days: null,
    relief: 463,
  },
  2026: {
    others: { income: [531, 532, 533, 534, 535, 536], irpef: 545, regional: 546, municipal: 548 },
    exempt: 725,
    days: 721,
    relief: 463,
  },
};

/** What the fees of a certificate are for, by their "causale", and where they go in the 730's
 * "quadro D". Null is for the ones that only the "modello Redditi" has. From the instructions of
 * the CU and the 730 of 2026. */
const FEES: Readonly<Record<string, { readonly name: string; readonly line: string | null }>> = {
  A: { name: "lavoro autonomo abituale", line: null },
  B: { name: "diritti d'autore e brevetti", line: "D3" },
  C: { name: "associazione in partecipazione", line: "D3" },
  D: { name: "utili di soci promotori e fondatori", line: "D3" },
  E: { name: "levata di protesti", line: "D3" },
  L: { name: "diritti d'autore e brevetti ricevuti gratis", line: "D4" },
  L1: { name: "diritti d'autore e brevetti comprati", line: "D4" },
  M: { name: "lavoro autonomo occasionale", line: "D5" },
  M1: { name: "obblighi di fare, non fare o permettere", line: "D5" },
  M2: { name: "lavoro autonomo occasionale", line: "D5" },
  N: { name: "compensi di cori, bande e filodrammatiche", line: "D4" },
  O: { name: "lavoro autonomo occasionale", line: "D5" },
  O1: { name: "obblighi di fare, non fare o permettere", line: "D5" },
  Q: { name: "provvigioni di un agente", line: null },
  R: { name: "provvigioni di un agente", line: null },
  S: { name: "provvigioni di un commissionario", line: null },
  T: { name: "provvigioni di un mediatore", line: null },
  U: { name: "provvigioni di un procacciatore d'affari", line: null },
  V: { name: "vendite a domicilio", line: null },
  V1: { name: "attività commerciali occasionali", line: "D5" },
  V2: { name: "vendite a domicilio occasionali", line: null },
};
/** Box 7 has what tax isn't withheld on. With this code it is income all the same. */
const STILL_INCOME = 21;

const Amount = Schema.NullOr(Schema.Number);

/** What was paid for something that isn't a job, on a page of its own. */
export const Fee = Schema.Struct({
  /** The code of what it is for, such as `M1`. Null when it can't be read. */
  reason: Schema.NullOr(Schema.String),
  /** Before tax, and how much of it isn't income. */
  gross: Schema.Number,
  exempt: Schema.Number,
  /** What tax is withheld on, and the tax: ahead of the return's, or for good. */
  base: Amount,
  withheld: Amount,
  final: Amount,
});
export type Fee = typeof Fee.Type;

/** The line of the 730's "quadro D" that a fee goes in, or null when it goes in none. */
export const feeLine = ({ reason }: Fee) => (reason === null ? null : (FEES[reason]?.line ?? null));

/** A year with an employer, as the employer certifies it. It has nothing about the person:
 * the app has no use for a tax code or a date of birth. An amount is null when its box is
 * empty. */
export const Certificate = Schema.Struct({
  /** The year of the income, which is the one before the form's. */
  year: Schema.Number,
  employer: Employer,
  file: Schema.String,
  path: Schema.String,
  hash: Schema.String,
  /** Whether the app knows the boxes of this year's form. Without it, only what every
   * year's form has in the same place is read. */
  known: Schema.Boolean,
  /** Whether it is on the form of the year before its own. An employer certifies a job when
   * it ends, and during the year that form is all there is: it has no box for what the year's
   * own form added, and the employer gives the right one by March of the year after. */
  early: Schema.Boolean,
  /** Income that IRPEF is paid on. */
  income: Schema.Number,
  /** How much of it comes from contracts with an end, and how much isn't an employee's, such
   * as a pension: their tax credits are others. */
  fixedTerm: Amount,
  unlike: Amount,
  /** The days that the employee's tax credit is for. */
  days: Amount,
  /** The first and the last day of the job, as `YYYY-MM-DD`. The last is null when it goes on,
   * or can't be read. */
  start: Schema.NullOr(Schema.String),
  end: Schema.NullOr(Schema.String),
  /** Income left out for who moved to Italy, which still counts for the bonuses. */
  relief: Amount,
  irpef: Amount,
  /** The credits that the employer gave for the family, and for expenses and rent. */
  family: Amount,
  expenses: Amount,
  regional: Amount,
  /** The town's surtax on the year: what was paid ahead for it, what is left, and what is paid
   * ahead for the year after. */
  municipalPaid: Amount,
  municipal: Amount,
  municipalAhead: Amount,
  /** The "trattamento integrativo" and the sum of the law 207/2024, as paid. */
  integrative: Amount,
  exempt: Amount,
  /** What went to a pension fund from the employee and the employer. */
  fund: Amount,
  /** What another employer paid and withheld in the year, counted in the amounts above. */
  others: Schema.NullOr(
    Schema.Struct({ income: Schema.Number, irpef: Amount, regional: Amount, municipal: Amount }),
  ),
  /** INPS: what contributions are paid on, and the employee's own. */
  socialBase: Amount,
  social: Amount,
  /** TFR: paid out, its tax, left with the employer, moved to a pension fund, and the tax
   * on what it earned. */
  tfrPaid: Amount,
  tfrTax: Amount,
  tfrKept: Amount,
  tfrMoved: Amount,
  tfrGrowthTax: Amount,
  /** What isn't an employee's pay. A certificate that has only this has no income above. */
  fees: Schema.Array(Fee),
});
export type Certificate = typeof Certificate.Type;

interface Word {
  readonly text: string;
  readonly page: number;
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
}

const flat = (text: string) => text.split(/\s+/).join(" ");

export const isCertificate = (document: Document) => {
  const text = flat(document.text);
  return SAYS.some((said) => text.includes(said));
};

/** `1.234,56`, `12345,67`. */
const AMOUNT = /^[-−]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/;
const amountOf = (text: string) =>
  Number(text.replace("−", "-").replace(/\./g, "").replace(",", "."));

/** A box's number is small, and above or beside what the box has. */
const ABOVE = 16;
const BELOW = 5;

/** Reads a certificate, or returns `undefined` when the PDF isn't one that it can read. */
export const parseCertificate = (document: Document): Certificate | undefined => {
  if (!isCertificate(document)) return undefined;
  const words: ReadonlyArray<Word> = document.rows.flatMap(({ page, tokens, y }) =>
    tokens.map((token) => ({ ...token, page, y })),
  );
  // A native side from before certificates joins words into longer tokens, and loses
  // digits of these forms.
  if (words.some(({ text }) => /\s/.test(text))) return undefined;

  const labels = words.filter(({ text }) => /^\d{1,3}$/.test(text));
  /** The number of the box that an amount is in: the nearest one that starts on its left,
   * on its line or just above. */
  const boxOf = (amount: Word) => {
    const near = labels
      .filter(
        (label) =>
          label.page === amount.page &&
          label.x0 <= amount.x0 + 2 &&
          label.y - amount.y <= ABOVE &&
          amount.y - label.y <= BELOW,
      )
      .toSorted((a, b) => amount.x0 - a.x0 - (amount.x0 - b.x0));
    return near[0];
  };
  const amounts = words.flatMap((word) => {
    if (!AMOUNT.test(word.text)) return [];
    const box = boxOf(word);
    return box === undefined
      ? []
      : [{ box: box.text, page: word.page, value: amountOf(word.text) }];
  });
  /** A number of days, which isn't an amount: between its box's number and the next one's. */
  const daysIn = (number: number, next: number, pages?: ReadonlyArray<number>) => {
    for (const label of labels) {
      if (label.text !== String(number)) continue;
      if (pages !== undefined && !pages.includes(label.page)) continue;
      const end = labels
        .filter(
          (other) =>
            other.text === String(next) &&
            other.page === label.page &&
            Math.abs(other.y - label.y) < 4 &&
            other.x0 > label.x0,
        )
        .toSorted((a, b) => b.x0 - a.x0)[0];
      const found = labels.find(
        (word) =>
          word !== label &&
          word !== end &&
          word.page === label.page &&
          word.x0 > label.x0 &&
          (end === undefined ? word.x0 - label.x0 < 60 : word.x0 < end.x0) &&
          label.y - word.y <= ABOVE &&
          word.y - label.y <= BELOW &&
          Number(word.text) >= 1 &&
          Number(word.text) <= 366,
      );
      if (found !== undefined) return Number(found.text);
    }
    return null;
  };
  /** A date: the first three numbers after its box's one, when they are a day, a month and a
   * year. The next box's number can't end it, as a day or a month can be the same number. */
  const dateIn = (number: number, pages: ReadonlyArray<number>) => {
    for (const label of labels) {
      if (label.text !== String(number) || !pages.includes(label.page)) continue;
      const [day = "", month = "", year = ""] = words
        .filter(
          (word) =>
            word !== label &&
            word.page === label.page &&
            word.x0 > label.x0 &&
            word.x0 - label.x0 < 110 &&
            label.y - word.y <= ABOVE &&
            word.y - label.y <= BELOW &&
            /^\d+$/.test(word.text),
        )
        .toSorted((a, b) => a.x0 - b.x0)
        .map(({ text }) => text);
      const date = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
      if (/^(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(date)) return date;
    }
    return null;
  };
  /** A code, which is just under its box's number. */
  const beneath = (number: number, page: number, code: RegExp) => {
    for (const label of labels) {
      if (label.page !== page || label.text !== String(number)) continue;
      const found = words.find(
        (word) =>
          word !== label &&
          word.page === page &&
          code.test(word.text) &&
          word.x0 >= label.x0 - 2 &&
          word.x0 - label.x0 < 30 &&
          label.y - word.y <= ABOVE &&
          word.y - label.y <= BELOW,
      );
      if (found !== undefined) return found.text;
    }
    return null;
  };
  /** The pages that have all of these words, which are a part's title. */
  const pagesWith = (...titles: ReadonlyArray<string>) =>
    document.pages.flatMap((_, page) =>
      titles.every((title) => words.some((word) => word.page === page && word.text === title))
        ? [page]
        : [],
    );
  /** What a box has, anywhere or on some pages. Numbers under 100 are used more than once. */
  const box = (number: number, pages?: ReadonlyArray<number>) =>
    amounts.find(
      (amount) =>
        amount.box === String(number) && (pages === undefined || pages.includes(amount.page)),
    )?.value ?? null;

  // "RELATIVA ALL'ANNO 2025": the year is the word beside those, wherever the text has it.
  const said = words.find(({ text }) => /ALL.ANNO$/.test(text));
  const beside =
    said &&
    words
      .filter(
        (word) =>
          word.page === said.page &&
          /^20\d\d$/.test(word.text) &&
          Math.abs(word.y - said.y) < 8 &&
          word.x0 >= said.x1 - 2,
      )
      .toSorted((a, b) => a.x0 - b.x0)[0];
  // The employer's tax number is the first of the form, with its name beside it.
  // The tax office's copies have a number as long above it, which is the one of the filing.
  const codes = words.filter(
    (word) =>
      /^\d{11}$/.test(word.text) &&
      !words.some(
        ({ page, text, y }) =>
          page === word.page && Math.abs(y - word.y) < 4 && text === "dichiarazione:",
      ),
  );
  const first = codes[0];
  if (first === undefined) return undefined;
  // Where the form is a drawing, its year is alone above the employer.
  const alone = words.find(
    (word) => word.page === first.page && word.y > first.y && /^20\d\d$/.test(word.text),
  );
  const year = Number(
    beside?.text ??
      /PERIODO D.IMPOSTA (20\d\d)/.exec(flat(document.text))?.[1] ??
      (said === undefined ? alone?.text : undefined),
  );
  if (!Number.isInteger(year)) return undefined;

  const named = codes.flatMap((code) => {
    const name = words
      .filter(
        (word) =>
          word.page === code.page &&
          Math.abs(word.y - code.y) < 4 &&
          word.x0 > code.x1 &&
          !/^\d{1,2}$/.test(word.text),
      )
      .toSorted((a, b) => a.x0 - b.x0)
      .map(({ text }) => text)
      .join(" ");
    return name === "" ? [] : [{ id: code.text, name }];
  });
  const employer = named.find(({ id }) => id === first.text) ?? { id: first.text, name: null };

  const fiscal = pagesWith("FISCALI", "RITENUTE");
  const paid = pagesWith("AUTONOMO,", "PROVVIGIONI");
  // The page of a fee has contributions too, in boxes of its own.
  const inps = pagesWith("PREVIDENZIALI").filter((page) => !paid.includes(page));
  const incomes = [1, 2, 3, 4].flatMap((number) => box(number, fiscal) ?? []);
  const fees = paid.flatMap((page): ReadonlyArray<Fee> => {
    const gross = box(4, [page]);
    if (gross === null) return [];
    const code = beneath(6, page, /^\d{1,2}$/);
    const unheld = code === String(STILL_INCOME) ? 0 : (box(7, [page]) ?? 0);
    return [
      {
        reason: beneath(1, page, /^[A-Z][0-9O]?$/),
        gross,
        exempt: sum([box(5, [page]) ?? 0, code === null ? 0 : unheld]),
        base: box(8, [page]),
        withheld: box(9, [page]),
        final: box(10, [page]),
      },
    ];
  });
  // A certificate of something else, such as a short rental.
  if (incomes.length === 0 && fees.length === 0) return undefined;

  // The form's own year is in its title, as `UNICA2026` or as two words. One of a job that
  // ended during the year can be on the form of the year before: its boxes are that form's.
  const title = words.flatMap((word, i) => {
    if (word.page !== first.page) return [];
    const joined = /^UNICA(20\d\d)$/.exec(word.text)?.[1];
    if (joined !== undefined) return [Number(joined)];
    const next = words[i + 1];
    return word.text === "UNICA" &&
      next !== undefined &&
      next.page === word.page &&
      Math.abs(next.y - word.y) < 4 &&
      next.x0 - word.x1 < 12 &&
      /^20\d\d$/.test(next.text)
      ? [Number(next.text)]
      : [];
  })[0];
  const early = title === year;
  const form = FORMS[early ? year : year + 1];
  const other = form && sum(form.others.income.flatMap((number) => box(number) ?? []));
  /** What these boxes have together, or null when they are all empty. */
  const together = (...found: ReadonlyArray<number | null>) => {
    const there = found.flatMap((amount) => amount ?? []);
    return there.length === 0 ? null : sum(there);
  };
  return {
    year,
    employer,
    file: document.file,
    path: document.path,
    hash: document.hash,
    known: form !== undefined,
    early,
    income: sum(incomes),
    fixedTerm: box(2, fiscal),
    unlike: together(box(3, fiscal), box(4, fiscal)),
    days:
      daysIn(6, 7, fiscal) ??
      (form === undefined || form.days === null ? null : daysIn(form.days, form.days + 1)),
    start: dateIn(8, fiscal),
    end: dateIn(9, fiscal),
    relief: form === undefined || form.relief === null ? null : box(form.relief),
    irpef: box(21, fiscal),
    family: box(362),
    expenses: together(box(369), box(370)),
    regional: box(22, fiscal),
    municipalPaid: box(26, fiscal),
    municipal: box(27, fiscal),
    municipalAhead: box(29, fiscal),
    integrative: box(391),
    exempt: form === undefined || form.exempt === null ? null : box(form.exempt),
    fund: together(box(412), box(413)),
    others:
      form === undefined || other === undefined || other === 0
        ? null
        : {
            income: other,
            irpef: box(form.others.irpef),
            regional: box(form.others.regional),
            municipal: box(form.others.municipal),
          },
    socialBase: box(4, inps),
    social: box(6, inps),
    tfrPaid: box(801),
    tfrTax: box(804),
    tfrKept: box(810),
    tfrMoved: box(813),
    tfrGrowthTax: box(920),
    fees,
  };
};

/** Whether its form has a box for the sum of the law 207/2024, so that an empty one means that
 * nothing was paid. The form of 2025 doesn't, and a job that ended in 2025 can be on it. */
export const saysExempt = ({ early, known, year }: Pick<Certificate, "early" | "known" | "year">) =>
  known && FORMS[early ? year : year + 1]?.exempt != null;

/** Whether it is only about fees, so no payslip has anything to do with it. */
export const onlyFees = ({ fees, income }: Pick<Certificate, "fees" | "income">) =>
  income === 0 && fees.length > 0;

/** Two certificates of the same year and employer are two versions of one. Who paid a job and a
 * fee can certify them apart, and those are two. */
export const sameCertificate = (a: Certificate, b: Certificate) =>
  a.year === b.year && a.employer.id === b.employer.id && onlyFees(a) === onlyFees(b);

/** What tells a certificate from the others, and its file's name: `cu-2026-01234567890`,
 * with the year of the form, as everybody calls it. One about fees says so. */
export const certificateKey = (
  certificate: Pick<Certificate, "employer" | "fees" | "income" | "year">,
) =>
  `cu-${certificate.year + 1}-${certificate.employer.id}${onlyFees(certificate) ? "-autonomo" : ""}`;

/** Where the window has a certificate: on its year's page, which is there when the year
 * has payslips. */
export const whereabouts = (certificate: Certificate, payslips: ReadonlyArray<Payslip>) =>
  payslips.some((slip) => slip.year === certificate.year)
    ? `è nella pagina del ${certificate.year}`
    : `è nella cartella: del ${certificate.year} non ci sono buste paga, quindi non ha una pagina`;

/** Whether a key is a certificate's, not a payslip's month. */
export const isCertificateKey = (key: string) => key.startsWith("cu-");

/** `CU 2026 di Esempio`. */
export const certificateTitle = ({ employer, year }: Pick<Certificate, "employer" | "year">) =>
  `CU ${year + 1} di ${employer.name ?? employer.id}`;

/** One amount as the certificate has it and as the payslips add it up. */
export interface Certified {
  readonly name: string;
  readonly certified: number;
  /** Null when the payslips don't say. */
  readonly payslips: number | null;
  /** Null when there is nothing to compare, or the payslips only have a part of it. */
  readonly agrees: boolean | null;
  /** What explains the two amounts, when it takes saying. */
  readonly note: string;
}

/** Amounts are written to the cent, and a year of them is added up from months. */
const CLOSE = 0.05;
const close = (a: number, b: number) => Math.abs(round(a - b)) <= CLOSE;

/** What the payslips have of these kinds of line together, or null when none has one: a
 * line that isn't there doesn't say zero. */
const said = (slips: ReadonlyArray<Payslip>, ...categories: ReadonlyArray<string>) => {
  const amounts = slips.flatMap(({ items }) =>
    items.flatMap((item) => (categories.includes(item.category) ? item.amount : [])),
  );
  return amounts.length === 0 ? null : sum(amounts);
};

const less = (amount: number | null) => (amount === null ? null : round(-amount));

/** INPS's own contributions among the ones of a payslip, which has other funds' too. A
 * discount on them is a line of its own, and the certificate has them before it. */
const INPS = /\b(inps|ivs|cigs|fis)\b/i;
const DISCOUNT = /\beson/i;

/** The law 207/2024 pays a sum or lowers the tax. A payslip can have the second as a line that
 * gives money back, and the certificate has the tax already without it. */
export const LOWERS_TAX = /\bUlt\. ?detr/i;

/** A certificate beside the payslips of its employer in its year: each amount that both
 * have, and whether they agree. */
export const certified = (certificate: Certificate, payslips: ReadonlyArray<Payslip>) => {
  const slips = payslips.filter(
    (slip) => slip.year === certificate.year && slip.employer?.id === certificate.employer.id,
  );
  const { others } = certificate;
  /** What is this employer's own, when it counted another one's too. */
  const own = (all: number, other: number | null | undefined) => round(all - (other ?? 0));
  const rows: Array<Certified> = [];
  const row = (
    name: string,
    amount: number | null,
    found: number | null,
    /** Another amount that the payslips can have, and why. */
    or?: { readonly amount: number; readonly note: string },
    /** What the payslips leave out of theirs, when they only have a part of it. */
    part?: string,
  ) => {
    if (amount === null) return;
    if (found === null || slips.length === 0) {
      rows.push({ name, certified: amount, payslips: null, agrees: null, note: "" });
    } else if (!close(found, amount) && or !== undefined && close(found, or.amount)) {
      rows.push({ name, certified: amount, payslips: found, agrees: true, note: or.note });
    } else if (!close(found, amount) && part !== undefined) {
      // A part that differs from the whole says nothing against it.
      rows.push({ name, certified: amount, payslips: found, agrees: null, note: part });
    } else {
      rows.push({
        name,
        certified: amount,
        payslips: found,
        agrees: close(found, amount),
        note: "",
      });
    }
  };

  const { fees } = certificate;
  if (fees.length > 0) {
    const all = (amount: (fee: Fee) => number | null) => {
      const found = fees.flatMap((fee) => amount(fee) ?? []);
      return found.length === 0 ? null : sum(found);
    };
    row(
      "Compenso lordo",
      all(({ gross }) => gross),
      null,
    );
    row(
      "Imponibile della ritenuta",
      all(({ base }) => base),
      null,
    );
    row(
      "Ritenuta d'acconto",
      all(({ withheld }) => withheld),
      null,
    );
    row(
      "Ritenuta a titolo d'imposta",
      all(({ final }) => final),
      null,
    );
  }
  if (onlyFees(certificate)) return { slips: [], rows, agrees: true };

  // Payslips have the income since January, so the year's is on the last one that says it.
  const taxable = slips.findLast((slip) => slip.taxable !== null)?.taxable ?? null;
  row(
    "Reddito imponibile",
    own(certificate.income, others?.income),
    taxable,
    // A second employer can count on from the first one's.
    others === null ? undefined : { amount: certificate.income, note: "" },
  );

  // The tax on the TFR is a line among the others on a payslip, and apart on a certificate.
  const onTfr = round((certificate.tfrTax ?? 0) + (certificate.tfrGrowthTax ?? 0));
  const bonusLines = slips.flatMap(({ items }) =>
    items.filter(({ category }) => category === "bonus"),
  );
  const lowered = sum(
    bonusLines.flatMap(({ amount, label }) => (LOWERS_TAX.test(label) ? amount : [])),
  );
  const withheld = less(said(slips, "irpef", "yearEnd"));
  row(
    "IRPEF trattenuta",
    certificate.irpef === null ? null : own(certificate.irpef, others?.irpef),
    withheld === null ? null : round(withheld - lowered),
    certificate.irpef === null || onTfr === 0
      ? undefined
      : {
          amount: round(own(certificate.irpef, others?.irpef) + onTfr),
          note: `Le buste paga hanno qui anche ${euro(onTfr)} di imposta sul TFR, che la CU certifica a parte.`,
        },
  );

  const inps = slips.flatMap(({ items }) =>
    items.filter(
      (item) => item.category === "social" && INPS.test(item.label) && !DISCOUNT.test(item.label),
    ),
  );
  row(
    "Contributi INPS",
    certificate.social,
    inps.length === 0 ? null : round(-sum(inps.map((item) => item.amount))),
  );

  // The employer's share is beside the pay, on the payslips that print it.
  const yours = said(slips, "fund");
  const theirs = said(slips, "memoEmployer");
  row(
    "Fondo pensione, tu e l'azienda",
    certificate.fund,
    yours === null && theirs === null ? null : round((theirs ?? 0) - (yours ?? 0)),
    undefined,
    theirs === null
      ? "Le buste paga non dicono quanto ha versato l'azienda al fondo pensione."
      : yours === null
        ? "Le buste paga non dicono quanto hai versato tu al fondo pensione."
        : undefined,
  );
  row("TFR al fondo pensione", certificate.tfrMoved, said(slips, "memoTfr"));
  row(
    "TFR liquidato",
    certificate.tfrPaid,
    said(slips, "tfr"),
    certificate.tfrPaid === null || (certificate.tfrGrowthTax ?? 0) === 0
      ? undefined
      : {
          amount: round(certificate.tfrPaid + (certificate.tfrGrowthTax ?? 0)),
          note: `Le buste paga hanno il TFR prima di togliere ${euro(certificate.tfrGrowthTax ?? 0)} di imposta sulla sua rivalutazione.`,
        },
  );

  // Only what the employer says it paid: a bonus that wasn't due isn't certified, and
  // comes back in the payslips of the year after.
  const bonuses = [certificate.integrative, certificate.exempt].flatMap((amount) => amount ?? []);
  const paid = bonusLines.flatMap(({ amount, label }) => (LOWERS_TAX.test(label) ? [] : amount));
  row(
    "Bonus fiscali",
    bonuses.length === 0 ? null : sum(bonuses),
    paid.length === 0 ? null : sum(paid),
    undefined,
    // The form of the year before can have no box for one of them, which the payslips have.
    certificate.early && !saysExempt(certificate)
      ? `Il modello ${certificate.year} non ha una casella per la somma che non è reddito: le buste paga possono averla, questa CU no.`
      : undefined,
  );

  return { slips, rows, agrees: rows.every(({ agrees }) => agrees !== false) };
};

const payslipsOf = (count: number) =>
  count === 1 ? "la sua busta paga" : `le sue ${count} buste paga`;

/** What a certificate and its payslips say together, in a sentence. `good` is null when
 * there is nothing to hold against it. */
export const verdict = (
  certificate: Certificate,
  { rows, slips }: ReturnType<typeof certified>,
): { readonly text: string; readonly good: boolean | null } => {
  if (onlyFees(certificate)) {
    return {
      text: "È un compenso, non lavoro dipendente: non ha buste paga da confrontare.",
      good: null,
    };
  }
  if (slips.length === 0) {
    return {
      text: `Nessuna busta paga di questo datore di lavoro nel ${certificate.year}: non c'è niente da confrontare.`,
      good: null,
    };
  }
  const compared = rows.filter(({ agrees }) => agrees !== null);
  const off = compared.filter(({ agrees }) => agrees === false).length;
  if (compared.length === 0) {
    return { text: "Niente di quello che certifica è nelle buste paga.", good: null };
  }
  return off === 0
    ? { text: `Torna con ${payslipsOf(slips.length)} del ${certificate.year}.`, good: true }
    : {
        text: `${off === 1 ? "Un importo non torna" : `${off} importi non tornano`} con ${payslipsOf(slips.length)} del ${certificate.year}.`,
        good: false,
      };
};

/** What a fee is for, and where it is declared. */
const feeNote = (fee: Fee) => {
  if (fee.reason === null) return "La causale del compenso non si legge.";
  const known = FEES[fee.reason];
  if (known === undefined) return `Causale ${fee.reason}, che l'app non conosce.`;
  return `Causale ${fee.reason}, ${known.name}. ${
    known.line === null
      ? "Secondo le istruzioni della CU non va nel 730, ma nel modello Redditi Persone Fisiche."
      : `Nel 730 va nel quadro D, rigo ${known.line}.`
  }`;
};

/** What the form says that payslips can't be held against. */
export const asides = (certificate: Certificate): ReadonlyArray<string> => {
  const { municipal, municipalAhead, others, regional, year } = certificate;
  const own = (all: number | null, other: number | null | undefined) =>
    all === null ? null : round(all - (other ?? 0));
  const surtaxes = (
    [
      ["regionale", own(regional, others?.regional)],
      ["comunale", own(municipal, others?.municipal)],
    ] as const
  ).flatMap(([name, amount]) => (amount !== null && amount !== 0 ? `${name} ${euro(amount)}` : []));
  const ahead =
    municipalAhead === null
      ? ""
      : `, e ${euro(municipalAhead)} di acconto comunale per il ${year + 1}`;
  return [
    ...certificate.fees.map(feeNote),
    ...(others === null
      ? []
      : [
          `Conta anche ${euro(others.income)} di reddito da un altro datore di lavoro, già nella sua CU. Qui sopra c'è solo quello di questo.`,
        ]),
    ...(surtaxes.length === 0
      ? []
      : [
          `Addizionali sul ${year}: ${surtaxes.join(", ")}${ahead}. Si trattengono a rate l'anno dopo, o tutte insieme a fine lavoro: qui non sono confrontate con le buste paga.`,
        ]),
    ...(certificate.known
      ? []
      : [
          `L'app non conosce ancora il modello ${year + 1}: legge solo le caselle che non cambiano da un anno all'altro.`,
        ]),
    ...(certificate.early
      ? [
          `È sul modello ${year}, quello dell'anno prima: è la copia che si riceve quando un lavoro finisce durante l'anno. Le caselle nuove del modello ${year + 1} non le ha: la CU definitiva è nel cassetto fiscale dell'Agenzia delle Entrate.`,
        ]
      : []),
  ];
};

/** A certificate held against its payslips, for the command line and the assistants. */
export const Checked = Schema.Struct({
  /** The year of the income, and the form's, which is the one after. */
  year: Schema.Number,
  form: Schema.Number,
  employer: Employer,
  file: Schema.String,
  path: Schema.String,
  /** A payslip of the year, whose page has the certificate. Null when the year has none. */
  month: Schema.NullOr(Schema.String),
  /** How many payslips of this employer the year has. */
  payslips: Schema.Number,
  /** Null when there is nothing to compare. */
  agrees: Schema.NullOr(Schema.Boolean),
  /** The same in a sentence, in Italian. */
  verdict: Schema.String,
  amounts: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      certified: Schema.Number,
      /** Null when the payslips don't say. */
      payslips: Schema.NullOr(Schema.Number),
      agrees: Schema.NullOr(Schema.Boolean),
      note: Schema.String,
    }),
  ),
  /** What else the form says, in Italian. */
  notes: Schema.Array(Schema.String),
});
export type Checked = typeof Checked.Type;

export const checked = (certificate: Certificate, payslips: ReadonlyArray<Payslip>): Checked => {
  const found = certified(certificate, payslips);
  const { good, text } = verdict(certificate, found);
  return {
    year: certificate.year,
    form: certificate.year + 1,
    employer: certificate.employer,
    file: certificate.file,
    path: certificate.path,
    month: payslips.findLast((slip) => slip.year === certificate.year)?.key ?? null,
    payslips: found.slips.length,
    agrees: good,
    verdict: text,
    amounts: found.rows,
    notes: asides(certificate),
  };
};
