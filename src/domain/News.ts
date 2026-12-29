import { Schema } from "effect";
import { before, lastMonths, netOf } from "./Analysis.ts";
import { euro, euroSigned, monthName, monthOnly, monthTitle } from "./Format.ts";
import { monthKey, type Payslip } from "./Payslip.ts";

// What the app says outside its window, in Italian: the widget and the notifications.

/** What the widget shows. `native/widget/Widget.swift` reads it. */
export const Glance = Schema.Struct({
  /** `Dicembre 2026` */
  month: Schema.String,
  net: Schema.String,
  change: Schema.NullOr(Schema.Struct({ text: Schema.String, up: Schema.Boolean })),
  /** The net of each of the last months, oldest first. */
  bars: Schema.Array(Schema.Struct({ month: Schema.String, net: Schema.Number })),
});
export type Glance = typeof Glance.Type;

/** A notification. */
export const News = Schema.Struct({
  /** One that is still in the Notification Center isn't sent again. */
  id: Schema.String,
  title: Schema.String,
  body: Schema.String,
  /** The payslip that a click opens, by its file's name in the folder. Its key can go to
   * another one when a month gets more payslips, and a corrected PDF has another hash. */
  file: Schema.NullOr(Schema.String),
});
export type News = typeof News.Type;

/** How the net differs from the payslip before: `+35,20 € su novembre`. */
const changeOf = (payslips: ReadonlyArray<Payslip>, slip: Payslip) => {
  const last = before(payslips, slip);
  if (last === undefined) return null;
  const by = netOf(slip) - netOf(last);
  return Math.abs(by) < 0.005
    ? { text: `Come a ${monthOnly(last)}`, up: true }
    : { text: `${euroSigned(by)} su ${monthOnly(last)}`, up: by > 0 };
};

/** The latest payslip, or null when there are none. */
export const glance = (payslips: ReadonlyArray<Payslip>): Glance | null => {
  const slip = payslips.at(-1);
  if (slip === undefined) return null;
  // A month with more payslips is one bar.
  const nets = new Map<string, number>();
  for (const known of lastMonths(payslips, 12)) {
    nets.set(monthKey(known), (nets.get(monthKey(known)) ?? 0) + netOf(known));
  }
  return {
    month: monthTitle(slip),
    net: euro(netOf(slip)),
    change: changeOf(payslips, slip),
    bars: [...nets].map(([month, net]) => ({ month, net })),
  };
};

/** Says that payslips have come. `payslips` has them too. */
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
        file: last.file,
      },
    ];
  }
  return added.map((slip) => {
    const change = changeOf(payslips, slip);
    const good = slip.reconciles && slip.unknown.length === 0;
    return {
      id: `new-${slip.hash}`,
      title: `Busta paga di ${monthName(slip)}`,
      body: `Netto ${euro(netOf(slip))}${change === null ? "" : `. ${change.text}`}.${good ? "" : " C'è qualcosa da controllare."}`,
      file: slip.file,
    };
  });
};

/** Says that Deel has another PDF for payslips that are already there. */
export const differs = (slips: ReadonlyArray<Payslip>): ReadonlyArray<News> =>
  slips.map((slip) => ({
    id: `other-${slip.hash}`,
    title: `Busta paga di ${monthName(slip)}`,
    body: "Su Deel c'è un PDF diverso dal tuo. Fai clic per scegliere quale tenere.",
    file: slip.file,
  }));

export const unreadable = (count: number): ReadonlyArray<News> =>
  count === 0
    ? []
    : [
        {
          id: "unreadable",
          title: "Buste paga da Deel",
          body: `${count === 1 ? "Un PDF nuovo non si può" : `${count} PDF nuovi non si possono`} leggere. Aprili su Deel.`,
          file: null,
        },
      ];

export const SIGNED_OUT: News = {
  id: "signed-out",
  title: "Accedi di nuovo a Deel",
  body: "Finché non lo fai, non posso cercare le nuove buste paga. Nelle impostazioni c'è come fare.",
  file: null,
};
