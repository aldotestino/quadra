import type { Category, Payslip } from "./Payslip.ts";

// Italian pension funds. The law treats almost all of them the same way, so a payslip only
// has to tell which one it is, and who pays what.

/** The funds of the national contracts, from COVIP's list of 2026, and the two that many
 * managers have. Others are read too when the payslip says that they are pension funds. */
const FUNDS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Agrifondo", /\bAGRIFONDO\b/i],
  ["Alifond", /\bALIFOND\b/i],
  // Not "nell'arco".
  ["Arco", /(?<!')\bARCO\b/i],
  ["Astri", /\bASTRI\b/i],
  ["Byblos", /\bBYBLOS\b/i],
  ["Cometa", /\bCOMETA\b/i],
  ["Concreto", /\bCONCRETO\b/i],
  ["Espero", /\bESPERO\b/i],
  ["Eurofer", /\bEUROFER\b/i],
  // Not "ritenuta alla fonte", which is a tax, nor Fontemp, which is another fund.
  ["Fon.Te.", /(?<!\balla )\bFON\.?\s?TE\b/i],
  ["Foncer", /\bFONCER\b/i],
  ["Fonchim", /\bFONCHIM\b/i],
  ["Fondaereo", /\bFONDAEREO\b/i],
  ["Fondapi", /\bFONDAPI\b/i],
  ["Fondemain", /\b(?:FONDEMAIN|FOPADIVA)\b/i],
  ["Fondenergia", /\bFONDENERGIA\b/i],
  ["Fondoposte", /\bFONDOPOSTE\b/i],
  // In one word. A "fondo sanità" is a health fund.
  ["Fondosanità", /\bFONDOSANIT/i],
  ["Fopen", /\bFOPEN\b/i],
  ["Gomma Plastica", /\bGOMMA\s?PLASTICA\b/i],
  ["Laborfonds", /\bLABORFONDS\b/i],
  ["Mario Negri", /\bM(?:ARIO|\.)\s?NEGRI\b/i],
  ["Mediafond", /\bMEDIAFOND\b/i],
  ["Pegaso", /\bPEGASO\b/i],
  ["Perseo Sirio", /\b(?:PERSEO|SIRIO)\b/i],
  ["Prevaer", /\bPREVAER\b/i],
  ["Prevedi", /\bPREVEDI\b/i],
  ["Previambiente", /\bPREVIAMBIENTE\b/i],
  ["Previdenza Cooperativa", /\bPREVIDENZA COOPERATIVA\b/i],
  ["Previmoda", /\bPREVIMODA\b/i],
  ["Previndai", /\bPREVINDAI\b/i],
  ["Priamo", /\bPRIAMO\b/i],
  ["Quadri e Capi Fiat", /\bQUADRI E CAPI\b/i],
  ["Solidarietà Veneto", /\bSOLIDARIET\S* VENETO\b/i],
  ["Telemaco", /\bTELEMACO\b/i],
];

/** Whether the yearly deductible limit applies. It doesn't to Mario Negri, for article 20,
 * paragraph 7, of Legislative Decree 252/2005: www.fondonegri.it/contributi. A few other old
 * funds may be like it, but nothing on a payslip tells. */
export const hasLimit = (name: string | null) => name !== "Mario Negri";

/** How a line says that it's about a pension fund, whatever its name. Zucchetti's say that
 * the basic or voluntary share is worked out on the same pay as the TFR. */
const UNNAMED =
  /\b(?:fond[oi]|f\.?d[oi]\.?)\s?pens(?:ione\b|\.)|\bprev(?:idenza|id\.?|\.)?\s?(?:compl|integr)|T\.?F\.?R\.? (?:trasferito|- fond[oi]\b)|\bcontr\S* (?:base|vol)\S* .*\bsu retr/i;
/** INPS has a "fondo pensioni" too, and one for the TFR. */
const PUBLIC = /\bINPS\b|\bINPDAP\b|tesoreria|\bpens\S* lav/i;
/** What the employer pays to INPS on top of its share: it doesn't reach the fund. */
const LEVY = /\bsolid(?!ariet\S* veneto)/i;

const TFR = /\bT\.?F\.?R\b/i;
/** What a contribution is worked out on. */
const BASE = /\bsu(?:l|lla)? (?:retr\S*\s?)?(?:utile )?T\.?F\.?R\b/i;
const EMPLOYER = /\bC\/\s?AZ|\bditta\b|\bazienda(?:le)?\b|\bdatore\b/i;

export interface FundLine {
  /** Null when the line doesn't name it. */
  readonly name: string | null;
  readonly category: Extract<Category, "fund" | "memoEmployer" | "memoTfr">;
}

/** What a payslip's line says about a pension fund, if it's about one. */
export const fundIn = (line: string): FundLine | undefined => {
  const name = FUNDS.find(([, pattern]) => pattern.test(line))?.[0] ?? null;
  if (LEVY.test(line) || (name === null && (!UNNAMED.test(line) || PUBLIC.test(line)))) {
    return undefined;
  }
  const category = TFR.test(line.replace(BASE, ""))
    ? "memoTfr"
    : EMPLOYER.test(line)
      ? "memoEmployer"
      : "fund";
  return { name, category };
};

/** The only name there is. Null when there's none, or more than one. */
export const sameName = (names: ReadonlyArray<string | null>): string | null => {
  const [name = null, ...others] = new Set(names);
  return others.length === 0 ? name : null;
};

/** The fund that these payslips have in common. */
export const fundOf = (payslips: ReadonlyArray<Pick<Payslip, "fund">>) =>
  sameName(payslips.flatMap(({ fund }) => (fund === null ? [] : [fund.name])));

export const fundTitle = (name: string | null) => name ?? "Fondo pensione";

/** "a Cometa", as in what is paid to it. */
export const toFund = (name: string | null) =>
  name === null ? "al fondo pensione" : `${/^a/i.test(name) ? "ad" : "a"} ${name}`;
