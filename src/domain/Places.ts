import towns2025 from "./towns-2025.json" with { type: "json" };
import towns from "./towns.json" with { type: "json" };

// The surtaxes on income of the place where someone lives, for 2026, and what was different
// in 2025. Source: the Finance Department, finanze.gov.it. `scripts/towns.ts` downloads the
// towns'.

/** Rates in percent, each up to an income. The last has no top. */
type Rates = ReadonlyArray<readonly [top: number, rate: number]>;

interface Region {
  readonly name: string;
  readonly provinces: string;
  readonly rates: Rates;
  /** What the region's own rules change, given the income and the tax by brackets. */
  readonly rule?: (income: number, tax: number) => number;
}

const flat = (rate: number): Rates => [[Infinity, rate]];
const three = (a: number, b: number, c: number): Rates => [
  [28_000, a],
  [50_000, b],
  [Infinity, c],
];
const four = (a: number, b: number, c: number, d: number): Rates => [
  [15_000, a],
  [28_000, b],
  [50_000, c],
  [Infinity, d],
];

// Discounts for children and disabilities are left out: payslips don't tell.
const REGIONS: ReadonlyArray<Region> = [
  { name: "Abruzzo", provinces: "AQ CH PE TE", rates: three(1.67, 2.87, 3.33) },
  { name: "Basilicata", provinces: "MT PZ", rates: flat(1.23) },
  {
    name: "Bolzano",
    provinces: "BZ",
    rates: three(1.23, 1.23, 1.73),
    rule: (income, tax) =>
      tax -
      (income <= 90_000 ? 430.5 : 0) -
      Math.min(125, Math.max(0, (125 * (income - 50_000)) / 25_000)),
  },
  { name: "Calabria", provinces: "CS CZ KR RC VV", rates: flat(1.73) },
  { name: "Campania", provinces: "AV BN CE NA SA", rates: four(1.73, 2.96, 3.2, 3.33) },
  {
    name: "Emilia-Romagna",
    provinces: "BO FC FE MO PC PR RA RE RN",
    rates: four(1.33, 1.93, 2.78, 3.33),
  },
  {
    name: "Friuli-Venezia Giulia",
    provinces: "GO PN TS UD",
    rates: flat(1.23),
    rule: (income, tax) => (income <= 15_000 ? income * 0.007 : tax),
  },
  {
    name: "Lazio",
    provinces: "FR LT RI RM VT",
    rates: four(1.73, 3.33, 3.33, 3.33),
    rule: (income, tax) => (income <= 28_000 ? income * 0.0173 : income <= 30_000 ? tax - 60 : tax),
  },
  { name: "Liguria", provinces: "GE IM SP SV", rates: three(1.23, 3.18, 3.23) },
  {
    name: "Lombardia",
    provinces: "BG BS CO CR LC LO MB MI MN PV SO VA",
    rates: four(1.23, 1.58, 1.72, 1.73),
  },
  { name: "Marche", provinces: "AN AP FM MC PU", rates: four(1.23, 1.53, 1.7, 1.73) },
  { name: "Molise", provinces: "CB IS", rates: four(2.03, 2.23, 3.63, 3.63) },
  {
    name: "Piemonte",
    provinces: "AL AT BI CN NO TO VB VC",
    rates: four(1.62, 2.68, 3.31, 3.33),
  },
  { name: "Puglia", provinces: "BA BR BT FG LE TA", rates: four(1.33, 2.13, 3.23, 3.33) },
  { name: "Sardegna", provinces: "CA NU OG OR OT SS SU VS", rates: flat(1.23) },
  { name: "Sicilia", provinces: "AG CL CT EN ME PA RG SR TP", rates: flat(1.23) },
  {
    name: "Toscana",
    provinces: "AR FI GR LI LU MS PI PO PT SI",
    rates: four(1.42, 1.43, 3.32, 3.33),
  },
  {
    name: "Trento",
    provinces: "TN",
    rates: three(1.23, 1.23, 1.73),
    rule: (income, tax) => (income <= 30_000 ? 0 : tax),
  },
  {
    name: "Umbria",
    provinces: "PG TR",
    rates: four(1.73, 3.02, 3.12, 3.33),
    rule: (income, tax) =>
      income <= 28_000 ? income * 0.0123 : income <= 50_000 ? tax - 150 : tax,
  },
  {
    name: "Valle d'Aosta",
    provinces: "AO",
    rates: flat(1.23),
    rule: (income, tax) => (income <= 15_000 ? 0 : tax),
  },
  { name: "Veneto", provinces: "BL PD RO TV VE VI VR", rates: flat(1.23) },
];

/** What was different in 2025: everything else is in the lists of 2026. */
const REGIONS_2025: Readonly<Record<string, Partial<Region>>> = {
  "Emilia-Romagna": { rates: four(1.33, 1.93, 2.93, 3.33) },
  Lazio: {
    rule: (income, tax) => (income <= 28_000 ? income * 0.0173 : income <= 35_000 ? tax - 60 : tax),
  },
  Piemonte: { rates: four(1.62, 2.13, 2.75, 3.33) },
  Puglia: { rates: four(1.33, 1.43, 1.63, 1.85) },
};

export interface Place {
  /** `CORATO;BA`: some towns share their name, never in the same province. */
  readonly id: string;
  /** `Corato` */
  readonly town: string;
  readonly province: string;
  readonly region: string;
  /** The surtaxes due on a year's taxable income. */
  readonly regional: (income: number) => number;
  readonly municipal: (income: number) => number;
}

/** A tax by brackets, each rate on its own slice of the income. */
export const progressive = (income: number, rates: Rates) => {
  let tax = 0;
  let from = 0;
  for (const [top, rate] of rates) {
    if (income <= from) break;
    tax += ((Math.min(income, top) - from) * rate) / 100;
    from = top;
  }
  return tax;
};

const plain = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]+/gi, " ")
    .trim()
    .toUpperCase();

const titled = (name: string) =>
  name
    .toLowerCase()
    .replace(/(^|[\s'/(-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());

const placeOf = (line: string, year?: number): Place | undefined => {
  const [name = "", province = "", exempt = "0", brackets = "0"] = line.split(";");
  const latest = REGIONS.find((known) => known.provinces.split(" ").includes(province));
  if (latest === undefined) return undefined;
  const region: Region = year === 2025 ? { ...latest, ...REGIONS_2025[latest.name] } : latest;
  const rates = brackets.split(",").map((bracket) => {
    const [top = "", rate] = bracket.split(":");
    return rate === undefined
      ? ([Infinity, Number(top)] as const)
      : ([Number(top), Number(rate)] as const);
  });
  return {
    id: `${name};${province}`,
    town: titled(name),
    province,
    region: region.name,
    regional: (income) => {
      const tax = progressive(income, region.rates);
      return Math.max(0, region.rule?.(income, tax) ?? tax);
    },
    municipal: (income) => (income <= Number(exempt) ? 0 : progressive(income, rates)),
  };
};

export const placeById = (id: string): Place | undefined => {
  const line = towns.find((town) => town.startsWith(`${id};`));
  return line === undefined ? undefined : placeOf(line);
};

let known: ReadonlyArray<readonly [name: string, line: string]> | undefined;
/** Every town with its name ready to compare, made once because there are thousands. */
const named = () =>
  (known ??= towns.map((line) => [plain(line.slice(0, line.indexOf(";"))), line] as const));

/** The towns whose name starts with `text`, then those with a later word that does. */
export const searchPlaces = (text: string, most = 6): ReadonlyArray<Place> => {
  // The province in brackets is there when a chosen town is edited.
  const wanted = plain(text.replace(/\(.*/, ""));
  if (wanted === "") return [];
  const rankOf = (name: string) =>
    name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(` ${wanted}`) ? 2 : 3;
  return named()
    .map(([name, line]) => ({ rank: rankOf(name), line }))
    .filter(({ rank }) => rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, most)
    .flatMap(({ line }) => placeOf(line) ?? []);
};

const townOf = (line: string) => line.split(";", 2).join(";");

/** The town with exactly this name, in this region when several share it. The surtaxes are the
 * latest ones, or 2025's when they are asked for. */
export const placeNamed = (town: string, region: string, year?: number): Place | undefined => {
  const wanted = plain(town);
  const then = (line: string) =>
    (year === 2025 ? towns2025.find((old) => townOf(old) === townOf(line)) : undefined) ?? line;
  const found = named().flatMap(([name, line]) =>
    name === wanted ? (placeOf(then(line), year) ?? []) : [],
  );
  return found.find((place) => plain(place.region) === plain(region)) ?? found[0];
};
