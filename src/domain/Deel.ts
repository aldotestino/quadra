import { Schema } from "effect";
import { isCertificateKey } from "./Certificate.ts";
import { isFiledKey } from "./Filed.ts";
import type { Plan } from "./Import.ts";
import { Extraction } from "./Pdf.ts";

/** What Deel's command needs, and what this computer has. */
export const DeelStatus = Schema.Struct({
  /** Node.js's version, or null when it isn't installed. */
  node: Schema.NullOr(Schema.String),
  /** The version of Deel's command, or null when it isn't installed. */
  version: Schema.NullOr(Schema.String),
  account: Schema.NullOr(Schema.Struct({ name: Schema.String, organization: Schema.String })),
  error: Schema.NullOr(Schema.String),
});
export type DeelStatus = typeof DeelStatus.Type;

/** The payslips downloaded from Deel that aren't in the folder yet. */
export const Fetched = Schema.Struct({
  ...Extraction.fields,
  /** How many Deel has. */
  total: Schema.Number,
  /** How many are in the folder already, byte for byte. */
  same: Schema.Number,
  /** Months whose download failed. */
  failed: Schema.Array(Schema.String),
});
export type Fetched = typeof Fetched.Type;

export const NODE = "22.18";
export const INSTALL = "npm install -g @deel-org/cli";
export const LOGIN = "deel auth login --read-only";
/** How to sign in on Windows, where Deel's command can't do it with the browser yet. */
export const TOKEN =
  "Su Windows la CLI di Deel non può ancora accedere dal browser. Crea su Deel un token personale in sola lettura e salvalo nella variabile DEEL_TOKEN del tuo account: cerca «variabili di ambiente» nel menu Start. Poi chiudi e riapri Quadra.";

/** Whether Node.js is recent enough for Deel's command. */
export const nodeWorks = (version: string | null) => {
  if (version === null) return false;
  const [major = 0, minor = 0] = version.split(".").map(Number);
  const [wantedMajor = 0, wantedMinor = 0] = NODE.split(".").map(Number);
  return major > wantedMajor || (major === wantedMajor && minor >= wantedMinor);
};

/** What an import found, in Italian. */
export const summary = (fetched: Fetched, plan: Plan) => {
  // Deel has certificates too, which aren't counted among the payslips.
  const payslips = (copies: Plan["copies"]) =>
    copies.filter(({ key }) => !isCertificateKey(key) && !isFiledKey(key)).length;
  const certificates = [...plan.copies, ...plan.replacements].filter(({ key }) =>
    isCertificateKey(key),
  ).length;
  const also =
    certificates === 0
      ? ""
      : certificates === 1
        ? " C'è anche una Certificazione Unica."
        : ` Ci sono anche ${certificates} Certificazioni Uniche.`;
  if (fetched.total === 0) return `Su Deel non ci sono ancora buste paga.${also}`;
  const [copies, replacements] = [payslips(plan.copies), payslips(plan.replacements)];
  const parts = [
    copies > 0 && `${copies} nuove`,
    replacements > 0 && `${replacements} con un PDF diverso dal tuo`,
    fetched.same > 0 && `${fetched.same} già presenti`,
    fetched.failed.length > 0 &&
      `${fetched.failed.length} non scaricate (${fetched.failed.join(", ")})`,
  ].filter((part) => part !== false);
  return (
    (fetched.same === fetched.total
      ? `Su Deel ci sono ${fetched.total} buste paga: le hai già tutte.`
      : `Buste paga su Deel: ${fetched.total}. ${parts.join(", ")}.`) + also
  );
};
