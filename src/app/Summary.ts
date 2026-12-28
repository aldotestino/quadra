import { total } from "../domain/Analysis.ts";
import { type Brief, brief, type BriefLine } from "../domain/Brief.ts";
import { euro } from "../domain/Format.ts";
import type { Payslip } from "../domain/Payslip.ts";
import { funnel, groupDot } from "./Charts.ts";
import type { Theme } from "./Theme.ts";
import { card, type H, heading, small, space } from "./Widgets.ts";

const rows = (count: number) => (count === 1 ? "1 riga" : `${count} righe`);

export const funnelCard = (h: H, theme: Theme, title: string, note: string, short: Brief) =>
  card(h, theme).children(heading(h, theme, title, note), funnel(h, theme, short));

/** A payslip in a few lines, each saying what it is. */
export const summary = (h: H, theme: Theme, slip: Payslip) => {
  const short = brief(slip);
  const { added, cancelled, count, taken } = short;

  const line = ({ amount, category, count, name, note }: BriefLine) =>
    h.row
      .key(name)
      .style({ gap: 10, py: 9, items_start: true, border_t: 1, border_color: theme.line })
      .children(
        h.div.style({ pt: 5, flex_none: true }).children(groupDot(h, theme, category)),
        h.column
          .style({ flex_1: true, min_w: 0, gap: 1 })
          .children(
            h.div.style({ text_size: 13, font_medium: true }).children(name),
            h.div.style({ ...small, text_color: theme.muted }).children(note),
          ),
        h.column
          .style({ flex_none: true, items_end: true, gap: 1, whitespace_nowrap: true })
          .children(
            h.div
              .style({
                text_size: 13,
                font_medium: true,
                text_color: amount > 0 ? theme.up : amount < 0 ? theme.ink : theme.muted,
              })
              .children(euro(amount)),
            h.div.style({ ...small, text_color: theme.muted }).children(rows(count)),
          ),
      );
  const section = (title: string, note: string, lines: ReadonlyArray<BriefLine>) =>
    lines.length > 0 &&
    h.column
      .key(title)
      .children(
        h.row
          .style({ gap: 6, pb: 6, ...small, text_color: theme.muted })
          .children(h.div.style({ font_semibold: true }).children(title), note),
        ...lines.map(line),
      );

  const employer = total(slip, "memoEmployer");
  const tfr = total(slip, "memoTfr");
  const shown = added.length + taken.length;
  return h.column.style({ gap: space.cards, flex_none: true }).children(
    funnelCard(
      h,
      theme,
      "Dal lordo al netto",
      `Le ${rows(count)} della busta paga, riassunte in ${shown}.`,
      short,
    ),
    card(h, theme).children(
      heading(h, theme, "Cosa c'è dentro", ""),
      section("Entra", "", added),
      section("Esce", "", taken),
      section("Si annulla", "righe che si compensano tra loro e non cambiano il netto", cancelled),
      employer + tfr > 0 &&
        h.div
          .style({
            ...small,
            text_color: theme.muted,
            pt: 12,
            border_t: 1,
            border_color: theme.line,
          })
          .children(
            `Fuori dal netto, nel tuo fondo pensione vanno anche ${euro(employer)} dell'azienda e ${euro(tfr)} di TFR.`,
          ),
    ),
  );
};
