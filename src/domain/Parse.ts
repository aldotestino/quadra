import { Result } from "effect";
import { readItalian } from "./Italy.ts";
import { monthKey, type Payslip, sum } from "./Payslip.ts";
import type { Document } from "./Pdf.ts";
import { readPlugin } from "./Plugin.ts";
import { isSpanish, readSpanish } from "./Spain.ts";

/** A plugin goes first: whoever added it wants its reading, even when that fails. */
const readingOf = (document: Document) => {
  if (document.plugin !== undefined) {
    return Result.getOrElse(readPlugin(document.plugin), () => undefined);
  }
  const spanish = isSpanish(document);
  const reading = spanish ? readSpanish(document) : readItalian(document);
  return reading && { country: spanish ? ("es" as const) : ("it" as const), reading };
};

/** Reads a payslip, or returns `undefined` when the PDF isn't one that it can read. */
export const parse = (document: Document): Payslip | undefined => {
  const found = readingOf(document);
  if (found === undefined) return undefined;
  const { country, reading } = found;
  const { items, net } = reading;
  // Another layout, which would count as a month without pay.
  if (items.length === 0 && net === null) return undefined;
  const computedNet = sum(
    items.filter((item) => !item.category.startsWith("memo")).map((item) => item.amount),
  );
  return {
    ...reading,
    country,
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
