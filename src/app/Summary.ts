import { total } from "../domain/Analysis.ts";
import { type Brief, brief } from "../domain/Brief.ts";
import { euro } from "../domain/Format.ts";
import type { Payslip } from "../domain/Payslip.ts";
import { flow } from "./Charts.ts";
import type { Theme } from "./Theme.ts";
import { card, type H, heading, small, space } from "./Widgets.ts";

const rows = (count: number) => (count === 1 ? "1 riga" : `${count} righe`);

export const flowCard = (h: H, theme: Theme, title: string, note: string, short: Brief) =>
  card(h, theme).children(heading(h, theme, title, note), flow(h, theme, short));

/** A payslip as a diagram, and in words only what the diagram can't show. */
export const summary = (h: H, theme: Theme, slip: Payslip) => {
  const short = brief(slip);
  const { added, cancelled, count, taken } = short;
  const employer = total(slip, "memoEmployer");
  const tfr = total(slip, "memoTfr");
  const notes = [
    ...cancelled.map(
      (line) => `${line.name}: ${rows(line.count)} che si annullano tra loro, quindi 0 €.`,
    ),
    ...(employer + tfr > 0
      ? [
          `Fuori dal netto, nel tuo fondo pensione vanno anche ${euro(employer)} dell'azienda e ${euro(tfr)} di TFR.`,
        ]
      : []),
  ];
  return flowCard(
    h,
    theme,
    "Dal lordo al netto",
    `Le ${rows(count)} della busta paga, riassunte in ${added.length + taken.length}. Passa su una voce per sapere cos'è.`,
    short,
  ).children(
    notes.length > 0 &&
      h.column
        .style({
          gap: 4,
          pt: space.parts,
          border_t: 1,
          border_color: theme.line,
          ...small,
          text_color: theme.muted,
        })
        .children(notes.map((note) => h.div.key(note).children(note))),
  );
};
