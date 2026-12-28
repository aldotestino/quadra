import { netOf } from "./Analysis.ts";
import { COUNTRIES, EXTRA_SALARY } from "./Countries.ts";
import { type Category, type Payslip, sum } from "./Payslip.ts";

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

/** A few cents that move between months. They stay with the salary. */
const ROUNDING = /^Arrotondamento/;

const FOURTEENTH = /14 ?ma\b|QUATTORDICESIMA/i;
const THIRTEENTH = { name: "13ª", note: "La mensilità in più." };
const BONUS_BACK = {
  name: "Bonus restituito",
  note: "Bonus fiscali ricevuti e non spettanti, ripresi a rate.",
};

/** A payslip in a few lines that add up to the same net. */
export const brief = (slip: Payslip): Brief => {
  const lines = COUNTRIES[slip.country].brief.flatMap(
    ({ category, name, note, only }): ReadonlyArray<BriefLine> => {
      const items = slip.items.filter(
        (item) =>
          (ROUNDING.test(item.label) ? "pay" : item.category) === category &&
          (only === undefined || only(item)),
      );
      const amount = sum(items.map((item) => item.amount));
      if (items.length === 0) return [];
      const line = { name, category, note, amount, count: items.length };
      if (category === "bonus" && amount < 0) return [{ ...line, ...BONUS_BACK }];
      if (category === "fund") return [{ ...line, name: slip.fund?.name ?? name }];
      const isThirteenth =
        items.every((item) => EXTRA_SALARY.test(item.label)) &&
        !items.some((item) => FOURTEENTH.test(item.label));
      return [isThirteenth ? { ...line, ...THIRTEENTH } : line];
    },
  );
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
