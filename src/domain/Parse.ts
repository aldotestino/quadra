import { readItalian } from "./Italy.ts";
import { monthKey, type Payslip, sum } from "./Payslip.ts";
import type { Document } from "./Pdf.ts";
import { isSpanish, readSpanish } from "./Spain.ts";

/** Reads a payslip, or returns `undefined` when the PDF isn't one that it can read. */
export const parse = (document: Document): Payslip | undefined => {
  const spanish = isSpanish(document);
  const reading = spanish ? readSpanish(document) : readItalian(document);
  if (reading === undefined) return undefined;
  const { items, net } = reading;
  // Another layout, which would count as a month without pay.
  if (items.length === 0 && net === null) return undefined;
  const computedNet = sum(
    items.filter((item) => !item.category.startsWith("memo")).map((item) => item.amount),
  );
  return {
    ...reading,
    country: spanish ? "es" : "it",
    key: monthKey(reading),
    tag: null,
    file: document.file,
    path: document.path,
    hash: document.hash,
    pages: document.pages,
    computedNet,
    reconciles: net !== null && Math.abs(computedNet - net) < 0.02,
  };
};
