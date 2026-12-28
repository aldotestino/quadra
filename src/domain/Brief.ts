import { netOf } from "./Analysis.ts";
import { type Category, type Item, type Payslip, sum } from "./Payslip.ts";

/** Several lines of a payslip as one. */
export interface BriefLine {
  readonly name: string;
  readonly category: Category;
  readonly amount: number;
  readonly note: string;
  /** How many of the payslip's lines it adds up. */
  readonly count: number;
}

export interface Brief {
  /** What adds to the net, then what lowers it. */
  readonly added: ReadonlyArray<BriefLine>;
  readonly taken: ReadonlyArray<BriefLine>;
  /** Lines that add up to nothing, such as an advance and its recovery. */
  readonly cancelled: ReadonlyArray<BriefLine>;
  /** Everything added, before anything is taken. */
  readonly start: number;
  readonly net: number;
  /** How many of the payslip's lines make up the net. */
  readonly count: number;
}

const EXTRA_SALARY = /13 ?ma\b|14 ?ma\b|TREDICESIMA|QUATTORDICESIMA/i;
const TICKET = /Ticket/i;
/** A few cents that move between months. They stay with the salary. */
const ROUNDING = /^Arrotondamento/;

interface Group {
  readonly category: Category;
  readonly name: string;
  readonly note: string;
  readonly only?: (item: Item) => boolean;
}

const ITALIAN: ReadonlyArray<Group> = [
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
  {
    category: "bonus",
    name: "Bonus fiscali",
    note: "Un aiuto ai redditi più bassi.",
  },
  {
    category: "social",
    name: "Contributi INPS e di categoria",
    note: "Per la tua pensione pubblica e l'assistenza sanitaria.",
  },
  {
    category: "fonte",
    name: "Fon.Te.",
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
  { category: "other", name: "Altro", note: "Voci che l'app non conosce ancora." },
];

const SPANISH_EXTRA = /^Paga Extra/i;
const TELEWORK = /teletrabajo/i;

const SPANISH: ReadonlyArray<Group> = [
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
  { category: "other", name: "Altro", note: "Voci che l'app non conosce ancora." },
];

const FOURTEENTH = /14 ?ma\b|QUATTORDICESIMA/i;
const THIRTEENTH = { name: "13ª", note: "La mensilità in più." };
const BONUS_BACK = {
  name: "Bonus restituito",
  note: "Bonus fiscali ricevuti e non spettanti, ripresi a rate.",
};

/** A payslip in a few lines that add up to the same net. */
export const brief = (slip: Payslip): Brief => {
  const groups = slip.country === "es" ? SPANISH : ITALIAN;
  const lines = groups.flatMap(({ category, name, note, only }): ReadonlyArray<BriefLine> => {
    const items = slip.items.filter(
      (item) =>
        (ROUNDING.test(item.label) ? "pay" : item.category) === category &&
        (only === undefined || only(item)),
    );
    const amount = sum(items.map((item) => item.amount));
    if (items.length === 0) return [];
    const line = { name, category, note, amount, count: items.length };
    if (category === "bonus" && amount < 0) return [{ ...line, ...BONUS_BACK }];
    const isThirteenth =
      items.every((item) => EXTRA_SALARY.test(item.label)) &&
      !items.some((item) => FOURTEENTH.test(item.label));
    return [isThirteenth ? { ...line, ...THIRTEENTH } : line];
  });
  const added = lines.filter((line) => line.amount > 0);
  return {
    added,
    taken: lines.filter((line) => line.amount < 0),
    cancelled: lines.filter((line) => line.amount === 0),
    start: sum(added.map((line) => line.amount)),
    net: netOf(slip),
    count: lines.reduce((count, line) => count + line.count, 0),
  };
};
