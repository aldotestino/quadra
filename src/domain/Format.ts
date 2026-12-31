// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// The Raycast extension runs this file, and is under the MIT license.

// Italian formatting by hand: the app's JavaScript engine has no `Intl`.

export const MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre",
];

interface Period {
  readonly year: number;
  readonly month: number;
  /** Tells apart the payslips of one month. */
  readonly tag?: string | null;
}

const tagged = (name: string, { tag }: Period) => (tag == null ? name : `${name} (${tag})`);

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** `dicembre 2026`, or `dicembre 2026 (Acme)` when the month has more payslips. */
export const monthName = (period: Period) =>
  tagged(`${MONTHS[period.month - 1]} ${period.year}`, period);
/** `dicembre` */
export const monthOnly = (period: Period) => tagged(MONTHS[period.month - 1] ?? "", period);
/** `Dicembre 2026` */
export const monthTitle = (period: Period) => capitalize(monthName(period));
/** `Dic` */
export const monthShort = ({ month }: Period) => capitalize((MONTHS[month - 1] ?? "").slice(0, 3));
/** `a dicembre 2026`, `ad agosto 2026` */
export const inMonth = (period: Period) => {
  const name = monthName(period);
  return `${name.startsWith("a") ? "ad" : "a"} ${name}`;
};

/** How long ago, roughly: `3 ore fa`. */
export const ago = (milliseconds: number) => {
  const hours = Math.floor(milliseconds / 3_600_000);
  if (hours < 1) return "da poco";
  if (hours === 1) return "un'ora fa";
  return hours < 24 ? `${hours} ore fa` : "più di un giorno fa";
};

// The window can write every figure as dots while it draws, to show the app to someone.
let hiding = false;

/** What a figure is written as when figures are hidden. */
export const HIDDEN = "•••";

/** Whether figures are being written as dots. */
export const hidden = () => hiding;

/** Runs `draw` with every figure written as dots. Only the window does it, and only
 * while it draws: what the app keeps, and what the command line prints, always have their
 * figures. */
export const withHidden = <A>(on: boolean, draw: () => A): A => {
  const before = hiding;
  hiding = on;
  try {
    return draw();
  } finally {
    hiding = before;
  }
};

/** Hides the figures of a sentence that wasn't written just now, such as a note of the app
 * or a line of "Da controllare": the amounts and the percentages. Years, codes and
 * counts stay. */
export const hide = (text: string) =>
  hiding ? text.replace(/[+−-]?\d[\d.]*(?:,\d+)?(?=\s?[€%])/g, HIDDEN) : text;

/** `1.234,5` with at most `decimals` decimals, or exactly that many when `fixed`. */
export const number = (value: number, decimals = 2, fixed = false) => {
  if (hiding) return HIDDEN;
  const text = Math.abs(value).toFixed(decimals);
  const [whole = "0", fraction = ""] = text.split(".");
  const kept = fixed ? fraction : fraction.replace(/0+$/, "");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ".");
  const minus = value < 0 && Number(text) !== 0 ? "−" : "";
  return minus + grouped + (kept === "" ? "" : `,${kept}`);
};

/** `1.234,56 €` */
export const euro = (value: number) => `${number(value, 2, true)} €`;
/** `3.091 €` */
export const euroRounded = (value: number) => `${number(value, 0)} €`;
/** `+49,88 €` */
export const euroSigned = (value: number) => (value > 0 && !hiding ? "+" : "") + euro(value);
/** `+50 €`. Hidden, neither says which way the amount goes. */
export const euroRoundedSigned = (value: number) =>
  (Math.round(value) > 0 && !hiding ? "+" : "") + euroRounded(value);
/** `12 mesi` */
export const months = (count: number) => (count === 1 ? "1 mese" : `${count} mesi`);
/** `151 ore`, and `1 ora`. */
export const hours = (value: number) => {
  const count = number(value, 0);
  return `${count} ${count === "1" ? "ora" : "ore"}`;
};
/** `1,6 giorni`, and `1 giorno`. */
export const days = (value: number) => {
  const count = number(value, 1);
  return `${count} ${count === "1" ? "giorno" : "giorni"}`;
};
/** `10%` */
export const percent = (value: number) => `${number(value)}%`;

/** An amount as people write one: `1.250`, `350,50`, or `350.50` from somewhere else. A point
 * is between thousands only when three digits follow it. Undefined when it isn't an amount. */
export const typedAmount = (text: string): number | undefined => {
  const plain = text.replace(/[\s€]/g, "");
  if (/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(plain)) {
    return Number(plain.replace(/\./g, "").replace(",", "."));
  }
  return /^\d+\.\d{1,2}$/.test(plain) ? Number(plain) : undefined;
};

/** What is expected where something else was written. */
export const AN_AMOUNT = "an amount in euros, as 1250, 1.250 or 350,50";

/** A number with the article it takes after "da" or "a": `dal 5%`, `dall'8%`, `allo 0,5%`.
 * "Uno", "otto" and "undici" start with a vowel, and so do 80 and 11.000, but not 1.000. */
const articled = (preposition: "da" | "a", text: string) => {
  const ending = text.startsWith("0")
    ? "lo "
    : /^(?:8|11(?!\d)|1(?![\d.]))/.test(text)
      ? "l'"
      : " ";
  return `${preposition}l${ending}${text}`;
};
/** `dal 5,45% al 10%` */
export const fromTo = (before: string, after: string) =>
  `${articled("da", before)} ${articled("a", after)}`;
