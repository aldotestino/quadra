import { Schema } from "effect";
import { monthName, monthTitle } from "./Format.ts";
import { parse } from "./Parse.ts";
import { isSame, monthKey, type Payslip } from "./Payslip.ts";
import { refusal } from "./Plugin.ts";
import type { Extraction } from "./Pdf.ts";

/** A PDF to copy into the folder. */
export const Copy = Schema.Struct({
  /** Its month, or the key of the payslip it replaces. */
  key: Schema.String,
  from: Schema.String,
  /** Its file name in the folder. */
  name: Schema.String,
});
export type Copy = typeof Copy.Type;

export interface Plan {
  readonly copies: ReadonlyArray<Copy>;
  /** Copies that would replace a different PDF of the same employer and month. */
  readonly replacements: ReadonlyArray<Copy>;
  /** What happened to the files that need no copy, in Italian. */
  readonly notes: ReadonlyArray<{ readonly ok: boolean; readonly text: string }>;
}

/** Decides what to do with new PDFs, given the payslips already there and the names of the
 * folder's other PDFs. */
export const plan = (
  payslips: ReadonlyArray<Payslip>,
  files: Extraction,
  ignored: ReadonlyArray<string> = [],
): Plan => {
  const copies: Array<Copy> = [];
  const replacements: Array<Copy> = [];
  const notes = files.unreadable.map((file) => ({
    ok: false,
    text: `${file}: non è un PDF leggibile.`,
  }));
  const seen: Array<Payslip> = [];
  /** `YYYY-MM.pdf`, or with a number after it when another PDF has that name. */
  const freeName = (slip: Payslip) => {
    const names = [
      ...payslips.map(({ file }) => file),
      ...ignored,
      ...copies.map(({ name }) => name),
    ];
    // Macs don't tell capital letters apart in file names.
    const taken = new Set(names.map((name) => name.toLowerCase()));
    let name = `${monthKey(slip)}.pdf`;
    for (let i = 2; taken.has(name); i++) name = `${monthKey(slip)}-${i}.pdf`;
    return name;
  };

  for (const document of files.documents) {
    const slip = parse(document);
    if (slip === undefined) {
      notes.push({
        ok: false,
        text: `${document.file}: ${refusal(document)}.`,
      });
      continue;
    }
    const matches = payslips.filter((known) => isSame(known, slip));
    const existing = matches.find((known) => known.hash === slip.hash) ?? matches[0];
    const twin = seen.find((other) => isSame(other, slip));
    if (existing?.hash === slip.hash) {
      notes.push({ ok: true, text: `${monthTitle(slip)} è già presente.` });
    } else if (twin !== undefined) {
      notes.push({
        ok: false,
        text: `${slip.file}: stesso mese di ${twin.file}, quindi è stato ignorato.`,
      });
    } else if (matches.length > 1) {
      // Its employer can't be read, so any choice could replace the wrong one.
      notes.push({
        ok: false,
        text: `${slip.file}: non dice di quale azienda è, e a ${monthName(slip)} ce n'è più di una. È stato ignorato.`,
      });
      // It would count as a twin of the month's other PDFs.
      continue;
    } else if (existing) {
      // Keep the old file's name, so the payslip doesn't end up there twice.
      replacements.push({ key: existing.key, from: slip.path, name: existing.file });
    } else {
      copies.push({ key: slip.key, from: slip.path, name: freeName(slip) });
    }
    seen.push(slip);
  }
  return { copies, replacements, notes };
};
