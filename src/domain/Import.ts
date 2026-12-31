import { Schema } from "effect";
import {
  type Certificate,
  certificateKey,
  certificateTitle,
  parseCertificate,
  sameCertificate,
} from "./Certificate.ts";
import { type Filed, filedKey, filedTitle, parseFiled, sameFiled } from "./Filed.ts";
import { monthName, monthTitle } from "./Format.ts";
import { parse } from "./Parse.ts";
import { isSame, monthKey, type Payslip } from "./Payslip.ts";
import { refusal } from "./Plugin.ts";
import type { Extraction } from "./Pdf.ts";

/** A PDF to copy into the folder. */
export const Copy = Schema.Struct({
  /** Its month, or the key of the payslip it replaces. A certificate's is its own. */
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

/** Decides what to do with new PDFs, given the payslips and the certificates already there
 * and the names of the folder's other PDFs. */
export const plan = (
  payslips: ReadonlyArray<Payslip>,
  files: Extraction,
  ignored: ReadonlyArray<string> = [],
  certificates: ReadonlyArray<Certificate> = [],
  filed: ReadonlyArray<Filed> = [],
): Plan => {
  const copies: Array<Copy> = [];
  const replacements: Array<Copy> = [];
  const notes = files.unreadable.map((file) => ({
    ok: false,
    text: `${file}: non è un PDF leggibile.`,
  }));
  const seen: Array<Payslip> = [];
  const certified: Array<Certificate> = [];
  const returned: Array<Filed> = [];
  /** `YYYY-MM.pdf`, or with a number after it when another PDF has that name. */
  const freeName = (wanted: string) => {
    const names = [
      ...payslips.map(({ file }) => file),
      ...certificates.map(({ file }) => file),
      ...filed.map(({ file }) => file),
      ...ignored,
      ...copies.map(({ name }) => name),
    ];
    // Macs don't tell capital letters apart in file names.
    const taken = new Set(names.map((name) => name.toLowerCase()));
    let name = `${wanted}.pdf`;
    for (let i = 2; taken.has(name); i++) name = `${wanted}-${i}.pdf`;
    return name;
  };

  for (const document of files.documents) {
    const slip = parse(document);
    const certificate = slip === undefined ? parseCertificate(document) : undefined;
    if (certificate !== undefined) {
      // One for each year and employer: another PDF of it is a newer version. One on the form of
      // the year before says less, so it never takes the place of one on the year's own.
      const known = certificates.find((other) => sameCertificate(other, certificate));
      // Of the ones among these files, the one that stays: the first on the year's own form.
      const twins = certified.filter((other) => sameCertificate(other, certificate));
      const twin = twins.find((other) => !other.early) ?? twins[0];
      const key = certificateKey(certificate);
      const better = (than: Certificate | undefined) =>
        than !== undefined && than.early && !certificate.early;
      const same = (stays: Certificate, left: Certificate) => ({
        ok: false,
        text: `${left.file}: stessa certificazione di ${stays.file}, quindi è stato ignorato.`,
      });
      /** Where the other one of these files is, among what is to copy. */
      const planned = [copies, replacements].flatMap((list) => {
        const index = list.findIndex(({ from }) => from === twin?.path);
        const copy = list[index];
        return copy === undefined ? [] : [{ list, index, copy }];
      })[0];
      if (known?.hash === certificate.hash) {
        // It is in the folder already, so it isn't among the ones that are coming: a newer
        // version after it still takes the folder's place.
        notes.push({ ok: true, text: `La ${certificateTitle(certificate)} è già presente.` });
        continue;
      }
      if (twin !== undefined && better(twin) && planned !== undefined) {
        planned.list[planned.index] = { ...planned.copy, from: certificate.path };
        notes.push(same(certificate, twin));
      } else if (twin !== undefined && !better(twin)) {
        notes.push(same(twin, certificate));
      } else if (known !== undefined && certificate.early && !known.early) {
        notes.push({
          ok: false,
          text: `${certificate.file}: è sul modello dell'anno prima, e ${known.file} è la stessa certificazione sul suo: quindi è stato ignorato.`,
        });
      } else if (known !== undefined) {
        replacements.push({ key, from: certificate.path, name: known.file });
      } else {
        copies.push({ key, from: certificate.path, name: freeName(key) });
      }
      certified.push(certificate);
      continue;
    }
    const real = slip === undefined ? parseFiled(document) : undefined;
    if (real !== undefined) {
      // One for a year: another PDF of it is a newer version, such as the one that was filed
      // after the one that the tax office filled in.
      const known = filed.find((other) => sameFiled(other, real));
      const twin = returned.find((other) => sameFiled(other, real));
      const key = filedKey(real);
      if (known?.hash === real.hash) {
        notes.push({ ok: true, text: `Il ${filedTitle(real)} è già presente.` });
        continue;
      }
      if (twin !== undefined) {
        notes.push({
          ok: false,
          text: `${real.file}: stesso 730 di ${twin.file}, quindi è stato ignorato.`,
        });
      } else if (known !== undefined) {
        replacements.push({ key, from: real.path, name: known.file });
      } else {
        copies.push({ key, from: real.path, name: freeName(key) });
      }
      returned.push(real);
      continue;
    }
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
      copies.push({ key: slip.key, from: slip.path, name: freeName(monthKey(slip)) });
    }
    seen.push(slip);
  }
  return { copies, replacements, notes };
};
