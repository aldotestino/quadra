import { total } from "../domain/Analysis.ts";
import { type Brief, briefOf } from "../domain/Brief.ts";
import { euro, euroRounded } from "../domain/Format.ts";
import { type Payslip, sum } from "../domain/Payslip.ts";
import { flow } from "./Charts.ts";
import type { Theme } from "./Theme.ts";
import { card, type H, heading, small, space } from "./Widgets.ts";

const rows = (count: number) => (count === 1 ? "1 riga" : `${count} righe`);

export const flowCard = (
  h: H,
  theme: Theme,
  title: string,
  note: string,
  short: Brief,
  counted?: string,
) => card(h, theme).children(heading(h, theme, title, note), flow(h, theme, short, counted));

/** Payslips as a diagram, and in words only what the diagram can't show. */
export const summaryOf = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>) => {
  const short = briefOf(payslips);
  const { added, cancelled, count, taken } = short;
  const one = payslips.length === 1;
  const employer = sum(payslips.map((slip) => total(slip, "memoEmployer")));
  const tfr = sum(payslips.map((slip) => total(slip, "memoTfr")));
  const notes = [
    ...cancelled.map(
      (line) =>
        `${line.name}: ${rows(line.count)} che si annullano tra loro, quindi ${euroRounded(0)}.`,
    ),
    ...(employer + tfr > 0
      ? [
          `Fuori dal netto, nel tuo fondo pensione ${one ? "vanno" : "sono andati"} anche ${euro(employer)} dell'azienda e ${euro(tfr)} di TFR.`,
        ]
      : []),
  ];
  return flowCard(
    h,
    theme,
    "Dal lordo al netto",
    `Le ${rows(count)} ${one ? "della busta paga" : `di ${payslips.length} buste paga`}, riassunte in ${added.length + taken.length}. Passa su una voce per sapere cos'è.`,
    short,
    one ? undefined : "Righe nelle buste paga",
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

export const summary = (h: H, theme: Theme, slip: Payslip) => summaryOf(h, theme, [slip]);
