import type { Placed } from "../../src/cli/Output.ts";
import { titleOf } from "./words.ts";

/** What the runs did together: the ones before a yes, and the one after it. The second
 * finds what the first added, and says it's already there. */
export const together = (first: Placed, second: Placed): Placed => {
  const added = [...new Set([...first.added, ...second.added])].toSorted();
  const replaced = [...new Set([...first.replaced, ...second.replaced])].toSorted();
  const { waiting } = second;
  return {
    added,
    replaced,
    waiting,
    notes: first.notes,
    messages: [
      ...added.map((month) => `${titleOf(month)} aggiunta.`),
      ...replaced.map((month) => `${titleOf(month)} sostituita. Il vecchio file è nel Cestino.`),
      ...waiting.map((month) => `${titleOf(month)}: c'è un PDF diverso, non ancora sostituito.`),
      ...first.notes,
    ],
    problems: second.problems,
  };
};

/** The latest payslip that they brought, or undefined. */
export const latestOf = ({ added, replaced }: Placed) => [...added, ...replaced].toSorted().at(-1);
