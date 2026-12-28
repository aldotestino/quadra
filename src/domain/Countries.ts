import type { Category, Country, Item, Payslip } from "./Payslip.ts";

// What the app says about each country's payslips. How they are read is in
// `Parse.ts`, and what the next ones should say is in `Forecast.ts`.

/** Lines of a payslip that "In breve" shows as one. */
export interface Group {
  readonly category: Category;
  readonly name: string;
  readonly note: string;
  readonly only?: (item: Item) => boolean;
}

interface CountryWords {
  readonly name: string;
  /** Categories with a name of their own. The others are in `Analysis.ts`. */
  readonly categories: Partial<Record<Category, string>>;
  /** The same, where there's little room. */
  readonly short: Partial<Record<Category, string>>;
  /** Where the yearly salary comes from. */
  readonly salary: string;
  /** Whether its payslips can have a pension fund that the app knows how to read. */
  readonly fund: boolean;
  readonly brief: ReadonlyArray<Group>;
}

export const EXTRA_SALARY = /13 ?ma\b|14 ?ma\b|TREDICESIMA|QUATTORDICESIMA/i;
const TICKET = /Ticket/i;
const SPANISH_EXTRA = /^Paga Extra/i;
/** What Spanish employers pay for the costs of working from home. */
export const TELEWORK = /teletrabajo/i;

const OTHER: Group = {
  category: "other",
  name: "Altro",
  note: "Voci che l'app non conosce ancora.",
};

export const COUNTRIES: Record<Country, CountryWords> = {
  it: {
    name: "Italia",
    categories: {
      pay: "Stipendio, con 13ª e 14ª",
      social: "Contributi INPS e di categoria",
    },
    short: {},
    salary: "Lordo mensile × le mensilità del contratto.",
    fund: true,
    brief: [
      {
        category: "pay",
        name: "Stipendio",
        note: "La paga del mese, ferie comprese. Anticipi, recuperi e arrotondamenti sono già compensati.",
        only: (item) => !EXTRA_SALARY.test(item.label),
      },
      {
        category: "pay",
        name: "13ª e 14ª",
        note: "Un pezzetto ogni mese, invece di due mensilità in più.",
        only: (item) => EXTRA_SALARY.test(item.label),
      },
      {
        category: "holiday",
        name: "Festività non godute",
        note: "Feste cadute in un giorno di riposo, pagate a parte.",
      },
      {
        category: "expenses",
        name: "Rimborsi spese",
        note: "Soldi che avevi anticipato tu. Non sono tassati.",
        only: (item) => !TICKET.test(item.label),
      },
      {
        category: "expenses",
        name: "Buoni pasto",
        note: "Buoni ricevuti in più, che l'azienda si riprende.",
        only: (item) => TICKET.test(item.label),
      },
      {
        category: "tfr",
        name: "TFR",
        note: "La liquidazione di fine lavoro, senza la parte già versata al fondo pensione.",
      },
      { category: "bonus", name: "Bonus fiscali", note: "Un aiuto ai redditi più bassi." },
      {
        category: "social",
        name: "Contributi INPS e di categoria",
        note: "Per la tua pensione pubblica e l'assistenza sanitaria.",
      },
      {
        category: "fund",
        name: "Fondo pensione",
        note: "Non è una tassa: va nel tuo fondo pensione.",
      },
      { category: "irpef", name: "IRPEF", note: "L'imposta sul reddito del mese." },
      {
        category: "yearEnd",
        name: "Conguaglio IRPEF",
        note: "A fine anno, o a fine lavoro, l'IRPEF viene ricalcolata su tutto l'anno.",
      },
      {
        category: "local",
        name: "Addizionali",
        note: "Regione e Comune: a rate, quasi tutte sui redditi dell'anno prima.",
      },
      { category: "tax730", name: "730", note: "Il risultato della dichiarazione dei redditi." },
      {
        category: "recovery",
        name: "Penali e recuperi",
        note: "Penali, somme che l'azienda si riprende, e i debiti di una busta sotto zero, che passano a quella dopo.",
      },
      OTHER,
    ],
  },
  es: {
    name: "Spagna",
    categories: {
      pay: "Stipendio, con le paghe extra",
      social: "Contributi alla Seguridad Social",
      irpef: "IRPF",
    },
    short: { irpef: "IRPF", other: "Altro" },
    salary: "Stipendio del mese × 12, paghe extra comprese.",
    fund: false,
    brief: [
      {
        category: "pay",
        name: "Stipendio",
        note: "La paga del mese, compreso quello che l'azienda aggiunge al minimo del contratto.",
        only: (item) => !SPANISH_EXTRA.test(item.label) && !TELEWORK.test(item.label),
      },
      {
        category: "pay",
        name: "Paghe extra",
        note: "Un pezzetto ogni mese, invece di mensilità in più.",
        only: (item) => SPANISH_EXTRA.test(item.label),
      },
      {
        category: "pay",
        name: "Telelavoro",
        note: "Per le spese di chi lavora da casa. È tassato come lo stipendio.",
        only: (item) => TELEWORK.test(item.label),
      },
      {
        category: "expenses",
        name: "Rimborsi spese",
        note: "Somme che non sono stipendio, quindi senza contributi.",
      },
      {
        category: "social",
        name: "Contributi",
        note: "Alla Seguridad Social, per pensione, disoccupazione e formazione.",
      },
      { category: "irpef", name: "IRPF", note: "L'imposta sul reddito, in anticipo ogni mese." },
      OTHER,
    ],
  },
};

/** What fits these payslips together: one country's words, or none when they are mixed. */
export const wordsOf = (payslips: ReadonlyArray<Payslip>): CountryWords | undefined => {
  const [country, ...others] = new Set(payslips.map((slip) => slip.country));
  return country === undefined || others.length > 0 ? undefined : COUNTRIES[country];
};
