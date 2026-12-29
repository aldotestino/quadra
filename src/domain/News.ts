import { Schema } from "effect";
import { before, lastMonths, type Library, monthsOf, netOf, rowsOf } from "./Analysis.ts";
import { type Certificate, whereabouts } from "./Certificate.ts";
import { nextChange, upcoming } from "./Forecast.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  hidden,
  monthName,
  monthOnly,
  monthTitle,
} from "./Format.ts";
import { Country, monthKey, type Payslip, round, sum } from "./Payslip.ts";
import { recap, yearSoFar } from "./Recap.ts";

// What the app says outside its window, in Italian: the widgets, the notifications, and the
// figures that the command line and Raycast give.

/** The first card of "Panoramica". Amounts are euros. */
export const Overview = Schema.Struct({
  latest: Schema.NullOr(
    Schema.Struct({
      /** Its key, such as `2026-12`. */
      month: Schema.String,
      title: Schema.String,
      net: Schema.Number,
      /** Against the payslip before. Null for the first one. */
      change: Schema.NullOr(Schema.Number),
      note: Schema.NullOr(Schema.String),
    }),
  ),
  /** The latest payslip's year. */
  year: Schema.NullOr(
    Schema.Struct({
      year: Schema.Number,
      months: Schema.Number,
      net: Schema.Number,
      /** Against the same months of the year before. Null when it doesn't have them all. */
      change: Schema.NullOr(Schema.Number),
      note: Schema.String,
    }),
  ),
  /** The payslip that should come next, as the forecast works it out. */
  next: Schema.NullOr(
    Schema.Struct({
      /** `2027-01` */
      month: Schema.String,
      title: Schema.String,
      net: Schema.Number,
      /** Against the latest payslip, to the euro. */
      change: Schema.Number,
      note: Schema.String,
    }),
  ),
  /** The net of each of the last 12 months that have a payslip, oldest first. */
  history: Schema.Array(Schema.Struct({ month: Schema.String, net: Schema.Number })),
  /** How many lines "Da controllare" has. */
  toCheck: Schema.Number,
  /** What needs a look. PDFs left out for the same reason share a line in the app, not here. */
  problems: Schema.Array(Schema.String),
});
export type Overview = typeof Overview.Type;

/** A figure of the widgets: what it is, how much, and how it compares. */
const Figure = Schema.Struct({
  title: Schema.String,
  net: Schema.String,
  note: Schema.String,
  /** Null when there's nothing to compare it with, or no difference. */
  up: Schema.NullOr(Schema.Boolean),
});

/** What the widgets show. `native/widget/Widget.swift` reads it. */
export const Glance = Schema.Struct({
  /** `Dicembre 2026` */
  month: Schema.String,
  net: Schema.String,
  change: Schema.NullOr(Schema.Struct({ text: Schema.String, up: Schema.Boolean })),
  /** The net of each of the last months, oldest first. */
  bars: Schema.Array(Schema.Struct({ month: Schema.String, net: Schema.Number })),
  year: Schema.NullOr(Figure),
  next: Schema.NullOr(Figure),
});
export type Glance = typeof Glance.Type;

/** The payslip that a notification is about. Its key and its file's name can go to another
 * one, and a corrected PDF has another hash. */
export const Subject = Schema.Struct({
  hash: Schema.String,
  /** `2026-12` */
  month: Schema.String,
  country: Country,
  /** Its employer's ID, when the payslip says it. */
  employer: Schema.NullOr(Schema.String),
});
export type Subject = typeof Subject.Type;

const subjectOf = (slip: Payslip): Subject => ({
  hash: slip.hash,
  month: monthKey(slip),
  country: slip.country,
  employer: slip.employer?.id ?? null,
});

/** The same PDF, or else the one that took its place: the same employer's in that month.
 * Without an employer it could be anyone's, so there's none. */
export const findSubject = (payslips: ReadonlyArray<Payslip>, subject: Subject) =>
  payslips.find((slip) => slip.hash === subject.hash) ??
  payslips.find(
    (slip) =>
      subject.employer !== null &&
      slip.employer?.id === subject.employer &&
      slip.country === subject.country &&
      monthKey(slip) === subject.month,
  );

/** A notification. */
export const News = Schema.Struct({
  /** One that is still in the Notification Center isn't sent again. */
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  /** What a click opens. */
  about: Schema.NullOr(Subject),
});
export type News = typeof News.Type;

/** How the net differs from the payslip before: `+35,20 € su novembre`. */
const changeOf = (payslips: ReadonlyArray<Payslip>, slip: Payslip) => {
  const last = before(payslips, slip);
  if (last === undefined) return null;
  const by = round(netOf(slip) - netOf(last));
  return by === 0
    ? { by, text: `Come a ${monthOnly(last)}` }
    : { by, text: `${euroSigned(by)} su ${monthOnly(last)}` };
};

/** The net of the last months. One with more payslips adds them up. */
const historyOf = (payslips: ReadonlyArray<Payslip>) =>
  monthsOf(lastMonths(payslips, 12)).map(({ key, payslips: own }) => ({
    month: key,
    net: sum(own.map(netOf)),
  }));

/** The latest payslip, its year so far and the one that should come next. */
export const overview = ({
  checks,
  payslips,
  problems,
}: Pick<Library, "checks" | "payslips" | "problems">): Overview => {
  const attention = { toCheck: rowsOf(checks).length, problems };
  const slip = payslips.at(-1);
  if (slip === undefined) {
    return { latest: null, year: null, next: null, history: [], ...attention };
  }
  const change = changeOf(payslips, slip);
  const year = recap(payslips, slip.year);
  const sofar = year && yearSoFar(year);
  const next = upcoming(payslips);
  const step = next && nextChange(next, slip);
  return {
    latest: {
      month: slip.key,
      title: monthTitle(slip),
      net: netOf(slip),
      change: change?.by ?? null,
      note: change?.text ?? null,
    },
    year:
      year === undefined || sofar === undefined
        ? null
        : {
            year: year.year,
            months: year.months,
            net: year.net,
            change: year.before === undefined ? null : sofar.effect,
            note: sofar.note,
          },
    next:
      next === undefined || step === undefined
        ? null
        : {
            month: monthKey(next),
            title: monthTitle(next),
            net: netOf(next),
            change: step.effect,
            note: step.note,
          },
    history: historyOf(payslips),
    ...attention,
  };
};

const upOf = (change: number | null) => (change === null || change === 0 ? null : change > 0);

/** What the widgets show, or null when there are no payslips. */
export const glance = (payslips: ReadonlyArray<Payslip>): Glance | null => {
  const { history, latest, next, year } = overview({ payslips, checks: [], problems: [] });
  if (latest === null) return null;
  return {
    month: latest.title,
    net: euro(latest.net),
    change: latest.note === null ? null : { text: latest.note, up: (latest.change ?? 0) >= 0 },
    bars: history,
    year: year && {
      title: `Netto del ${year.year}`,
      net: euro(year.net),
      note: year.note,
      up: upOf(year.change),
    },
    next: next && {
      title: `Previsto: ${next.title.toLowerCase()}`,
      net: euroRounded(next.net),
      note: next.note,
      up: upOf(next.change),
    },
  };
};

/** Says that payslips have come. `payslips` has them too. A notification is on screen for
 * whoever is looking, so it has no figures while they are hidden. */
export const arrived = (
  payslips: ReadonlyArray<Payslip>,
  added: ReadonlyArray<Payslip>,
): ReadonlyArray<News> => {
  const [first, last] = [added[0], added.at(-1)];
  if (first === undefined || last === undefined) return [];
  if (added.length > 3) {
    return [
      {
        id: `new-${last.hash}`,
        title: `${added.length} nuove buste paga`,
        body: `Da ${monthName(first)} a ${monthName(last)}.`,
        about: subjectOf(last),
      },
    ];
  }
  return added.map((slip) => {
    const change = changeOf(payslips, slip);
    const good = slip.reconciles && slip.unknown.length === 0;
    const news = hidden()
      ? "È arrivata."
      : `Netto ${euro(netOf(slip))}${change === null ? "" : `. ${change.text}`}.`;
    return {
      id: `new-${slip.hash}`,
      title: `Busta paga di ${monthName(slip)}`,
      body: `${news}${good ? "" : " C'è qualcosa da controllare."}`,
      about: subjectOf(slip),
    };
  });
};

/** Says that a year's certificate has come. It has no figures to hide. `payslips` are the
 * folder's, which say whether its year has a page. */
export const certificatesArrived = (
  certificates: ReadonlyArray<Certificate>,
  payslips: ReadonlyArray<Payslip>,
): ReadonlyArray<News> =>
  certificates.map((certificate) => ({
    id: `cu-${certificate.hash}`,
    title: `Certificazione Unica ${certificate.year + 1}`,
    body: `È arrivata quella di ${certificate.employer.name ?? certificate.employer.id}: ${whereabouts(certificate, payslips)}.`,
    about: null,
  }));

/** Says that Deel has another PDF for payslips that are already there. */
export const differs = (slips: ReadonlyArray<Payslip>): ReadonlyArray<News> =>
  slips.map((slip) => ({
    id: `other-${slip.hash}`,
    title: `Busta paga di ${monthName(slip)}`,
    body: "Su Deel c'è un PDF diverso dal tuo. Fai clic per scegliere quale tenere.",
    about: subjectOf(slip),
  }));

export const unreadable = (count: number): ReadonlyArray<News> =>
  count === 0
    ? []
    : [
        {
          id: "unreadable",
          title: "Buste paga da Deel",
          body: `${count === 1 ? "Un PDF nuovo non si può" : `${count} PDF nuovi non si possono`} leggere. Aprili su Deel.`,
          about: null,
        },
      ];

export const SIGNED_OUT: News = {
  id: "signed-out",
  title: "Accedi di nuovo a Deel",
  body: "Finché non lo fai, non posso cercare le nuove buste paga. Nelle impostazioni c'è come fare.",
  about: null,
};
