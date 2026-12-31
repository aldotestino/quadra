import { monthTitle } from "../../src/domain/Format.ts";

/** `2026-12`, or `2026-12-2` for the month's second payslip. */
const partsOf = (key: string) => {
  const [year = 0, month = 1, place = 1] = key.split("-").map(Number);
  return { year, month, place };
};

export const yearOf = (key: string) => partsOf(key).year;

/** `Dicembre 2026`, or `Dicembre 2026 (2)` for the month's second payslip. */
export const titleOf = (key: string) => {
  const { month, place, year } = partsOf(key);
  return monthTitle({ month, year, tag: place > 1 ? String(place) : null });
};

/** A certificate's key, `cu-2026-01234567890`, which isn't a month. It is read here and not
 * with the app's own code for it, which needs packages that the extension doesn't have. */
const CERTIFICATE = /^cu-(\d{4})-/;
/** A tax return's key, `730-2026`, which isn't a month either. */
const RETURN = /^730-(\d{4})$/;
/** Whether a key is of something that isn't a payslip. */
export const isCertificate = (key: string) => CERTIFICATE.test(key) || RETURN.test(key);

/** What `add` and `sync` brought, by its key: a payslip's month, `CU 2026` for a certificate,
 * or `730/2026` for a tax return. */
export const nameOf = (key: string) => {
  const year = CERTIFICATE.exec(key)?.[1];
  const form = RETURN.exec(key)?.[1];
  return year !== undefined ? `CU ${year}` : form !== undefined ? `730/${form}` : titleOf(key);
};

/** Text that Markdown would otherwise read as its own signs. */
export const plain = (text: string) => text.replace(/[\\`*_{}[\]<>#|~]/g, "\\$&");
