import { Schema } from "effect";
import { monthTitle } from "./Format.ts";
import { parse } from "./Parse.ts";
import type { Payslip } from "./Payslip.ts";
import type { Extraction } from "./Pdf.ts";

/** A PDF to copy into the folder. */
export const Copy = Schema.Struct({
  /** `YYYY-MM`. */
  key: Schema.String,
  from: Schema.String,
  /** Its file name in the folder. */
  name: Schema.String,
});
export type Copy = typeof Copy.Type;

export interface Plan {
  readonly copies: ReadonlyArray<Copy>;
  /** Copies that would replace a different PDF for the same month. */
  readonly replacements: ReadonlyArray<Copy>;
  /** What happened to the files that need no copy, in Italian. */
  readonly notes: ReadonlyArray<{ readonly ok: boolean; readonly text: string }>;
}

/** Decides what to do with new PDFs, given the payslips already there. */
export const plan = (payslips: ReadonlyArray<Payslip>, files: Extraction): Plan => {
  const copies: Array<Copy> = [];
  const replacements: Array<Copy> = [];
  const notes = files.unreadable.map((file) => ({
    ok: false,
    text: `${file}: non è un PDF leggibile.`,
  }));
  const seen = new Map<string, string>();

  for (const document of files.documents) {
    const slip = parse(document);
    if (slip === undefined) {
      notes.push({ ok: false, text: `${document.file}: non sembra una busta paga.` });
      continue;
    }
    const existing = payslips.find((known) => known.key === slip.key);
    const twin = seen.get(slip.key);
    if (existing?.hash === slip.hash) {
      notes.push({ ok: true, text: `${monthTitle(slip)} è già presente.` });
    } else if (twin !== undefined) {
      notes.push({
        ok: false,
        text: `${slip.file}: stesso mese di ${twin}, quindi è stato ignorato.`,
      });
    } else if (existing) {
      // Keep the old file's name, so the month doesn't end up there twice.
      replacements.push({ key: slip.key, from: slip.path, name: existing.file });
    } else {
      copies.push({ key: slip.key, from: slip.path, name: `${slip.key}.pdf` });
    }
    seen.set(slip.key, slip.file);
  }
  return { copies, replacements, notes };
};
