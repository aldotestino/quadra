import type { Placed } from "../../src/cli/Output.ts";
import { isCertificateKey } from "../../src/domain/Certificate.ts";
import { nameOf } from "./words.ts";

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
      ...added.map((key) => `${nameOf(key)} aggiunta.`),
      ...replaced.map((key) => `${nameOf(key)} sostituita. Il vecchio file è nel Cestino.`),
      ...waiting.map((key) => `${nameOf(key)}: c'è un PDF diverso, non ancora sostituito.`),
      ...first.notes,
    ],
    problems: second.problems,
  };
};

/** The latest payslip that they brought, or undefined. A certificate isn't one, and the
 * app has no page to open by its key. */
export const latestOf = ({ added, replaced }: Placed) =>
  [...added, ...replaced]
    .filter((key) => !isCertificateKey(key))
    .toSorted()
    .at(-1);
