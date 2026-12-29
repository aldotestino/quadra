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

/** `1.234,5` with at most `decimals` decimals, or exactly that many when `fixed`. */
export const number = (value: number, decimals = 2, fixed = false) => {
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
export const euroSigned = (value: number) => (value > 0 ? "+" : "") + euro(value);
/** `12 mesi` */
export const months = (count: number) => (count === 1 ? "1 mese" : `${count} mesi`);
/** `151 ore` */
export const hours = (value: number) => `${number(value, 0)} ore`;
/** `10%` */
export const percent = (value: number) => `${number(value)}%`;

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
