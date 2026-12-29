import { certificateName, isCertificateKey } from "../../src/domain/Certificate.ts";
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

/** What `add` and `sync` brought, by its key: a payslip's month, or `CU 2026` for a
 * certificate, whose key isn't a month. */
export const nameOf = (key: string) =>
  isCertificateKey(key) ? certificateName(key) : titleOf(key);

/** Text that Markdown would otherwise read as its own signs. */
export const plain = (text: string) => text.replace(/[\\`*_{}[\]<>#|~]/g, "\\$&");
