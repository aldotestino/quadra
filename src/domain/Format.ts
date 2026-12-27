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
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** `dicembre 2026` */
export const monthName = ({ month, year }: Period) => `${MONTHS[month - 1]} ${year}`;
/** `dicembre` */
export const monthOnly = ({ month }: Period) => MONTHS[month - 1] ?? "";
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
/** `151 ore` */
export const hours = (value: number) => `${number(value, 0)} ore`;
/** `10%` */
export const percent = (value: number) => `${number(value)}%`;
