import { netOf } from "./Analysis.ts";
import { COUNTRIES, EXTRA_SALARY } from "./Countries.ts";
import { fundOf } from "./Funds.ts";
import { Category, type Country, type Payslip, sum } from "./Payslip.ts";

/** Several lines of a payslip as one. */
export interface BriefLine {
  readonly name: string;
  readonly category: Category;
  readonly amount: number;
  readonly note: string;
  /** How many of the payslips' lines it adds up. */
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
  /** How many of the payslips' lines make up the net. */
  readonly count: number;
}

/** A few cents that move between months. They stay with the salary. */
const ROUNDING = /^Arrotondamento/;

const FOURTEENTH = /14 ?ma\b|QUATTORDICESIMA/i;
const THIRTEENTH = { name: "13ª", note: "La mensilità in più." };
const BONUS_BACK = {
  name: "Bonus restituito",
  note: "Bonus fiscali ricevuti e non spettanti, ripresi a rate.",
};
/** What a payslip below zero leaves to the next one. */
const DEBT = /foglio paga neg/i;
const DEBT_MOVED = {
  name: "Debito rimandato",
  note: "Il mese è finito sotto zero. Quello che manca viene tolto dalla busta paga dopo.",
};

/** One country's payslips in a few lines. What one month gives and another takes back
 * cancels out, like an advance and its recovery in a single payslip. */
const linesOf = (payslips: ReadonlyArray<Payslip>, country: Country) => {
  const all = payslips.flatMap((slip) => slip.items);
  return COUNTRIES[country].brief.flatMap(
    ({ category, name, note, only }): ReadonlyArray<BriefLine> => {
      const items = all.filter(
        (item) =>
          (ROUNDING.test(item.label) ? "pay" : item.category) === category &&
          (only === undefined || only(item)),
      );
      if (items.length === 0) return [];
      const lineOf = (some: typeof items) => ({
        name,
        category,
        note,
        amount: sum(some.map((item) => item.amount)),
        count: some.length,
      });
      const line = lineOf(items);
      if (category === "bonus" && line.amount < 0) return [{ ...line, ...BONUS_BACK }];
      if (category === "recovery" && line.amount > 0) {
        // A debt bigger than the month's penalties isn't there because of them.
        const debt = items.filter((item) => item.amount > 0 && DEBT.test(item.label));
        const others = items.filter((item) => !debt.includes(item));
        return [
          ...(debt.length > 0 ? [{ ...lineOf(debt), ...DEBT_MOVED }] : []),
          ...(others.length > 0 ? [lineOf(others)] : []),
        ];
      }
      if (category === "fund") return [{ ...line, name: fundOf(payslips) ?? name }];
      const isThirteenth =
        items.every((item) => EXTRA_SALARY.test(item.label)) &&
        !items.some((item) => FOURTEENTH.test(item.label));
      return [isThirteenth ? { ...line, ...THIRTEENTH } : line];
    },
  );
};

/** Some payslips, such as a year's, in a few lines that add up to the same net. */
export const briefOf = (payslips: ReadonlyArray<Payslip>): Brief => {
  const lines: Array<BriefLine> = [];
  for (const country of new Set(payslips.map((slip) => slip.country))) {
    const own = payslips.filter((slip) => slip.country === country);
    for (const line of linesOf(own, country)) {
      // Two countries can call a line the same.
      const at = lines.findIndex(
        (known) => known.category === line.category && known.name === line.name,
      );
      const known = lines[at];
      if (known === undefined) lines.push(line);
      else {
        const amount = sum([known.amount, line.amount]);
        lines[at] = { ...known, amount, count: known.count + line.count };
      }
    }
  }
  // Each country's lines are in this order already, so two countries' ones mix.
  const place = (line: BriefLine) => Category.literals.indexOf(line.category);
  const sorted = lines.toSorted((a, b) => place(a) - place(b));
  const added = sorted.filter((line) => line.amount > 0);
  return {
    added,
    taken: sorted.filter((line) => line.amount < 0),
    cancelled: sorted.filter((line) => line.amount === 0),
    start: sum(added.map((line) => line.amount)),
    net: sum(payslips.map(netOf)),
    count: sorted.reduce((count, line) => count + line.count, 0),
  };
};

/** A payslip in a few lines that add up to the same net. */
export const brief = (slip: Payslip): Brief => briefOf([slip]);
