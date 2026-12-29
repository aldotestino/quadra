import type { Row } from "../domain/Analysis.ts";
import { hide } from "../domain/Format.ts";
import { Message, type Model } from "./Model.ts";
import * as State from "./State.ts";
import type { Theme } from "./Theme.ts";
import { button, card, type H, icon, small, space } from "./Widgets.ts";

/** How many things there are to check, in words. */
export const checkCount = (rows: number) =>
  rows === 1 ? "1 cosa da controllare" : `${rows} cose da controllare`;

/** A thing to check. It opens its payslip, or the folder with the PDFs that were left out. */
const line = (h: H, theme: Theme, { files, key, text }: Row) => {
  const [message, opens] =
    key !== null
      ? [Message.ChoseMonth({ key }), "Apri la busta paga"]
      : files.length > 0
        ? [Message.OpenedFolder(), "Apri la cartella"]
        : [null, ""];
  const style = {
    flex: true,
    flex_none: true,
    items_start: true,
    justify_start: true,
    gap: 12,
    px: 8,
    py: 6,
    rounded: 8,
  } as const;
  const said = h.column.style({ flex_1: true, min_w: 0, gap: 2 }).children(
    // Written when the folder was read, with its figures.
    h.div.children(hide(text)),
    files.length > 1 &&
      h.div.style({ ...small, text_color: theme.muted }).children(files.join(", ")),
  );
  return message === null
    ? h.div.key(text).style(style).children(said)
    : h.button
        .key(text)
        .label(`${hide(text)} ${opens}`)
        .tooltip(opens)
        .on("click", message)
        .hover({ bg: theme.hover })
        .style(style)
        .children(
          said,
          h.div.style({ flex_none: true, pt: 2 }).children(icon(h, "chevron-right", theme.muted)),
        );
};

/** What there is to check, for the overview. What was hidden is one line, or nothing here
 * when there is nothing at all. */
export const checks = (h: H, theme: Theme, model: Model) => {
  const { hidden, rows } = State.toCheck(model);
  const show = button(h, theme, "Mostra", Message.RestoredChecks()).children("Mostra");
  if (rows.length === 0) {
    return (
      hidden > 0 &&
      h.row
        .key("checks")
        .style({
          flex_none: true,
          justify_between: true,
          gap: 16,
          px: space.parts,
          py: 12,
          rounded: 12,
          bg: theme.card,
          border: 1,
          border_color: theme.line,
          text_size: 13,
        })
        .children(
          h.div
            .style({ flex_1: true, min_w: 0, text_color: theme.muted })
            .children(`${checkCount(hidden)}, ${hidden === 1 ? "nascosta" : "nascoste"}.`),
          show,
        )
    );
  }
  return card(h)
    .key("checks")
    .style({
      border: 1,
      rounded: 12,
      border_color: theme.line,
      gap: 8,
      p: space.parts,
      text_size: 13,
      line_height: "19px",
    })
    .children(
      h.row
        .style({ justify_between: true, gap: 16 })
        .children(
          h.div.style({ font_semibold: true }).children("Da controllare"),
          button(h, theme, "Nascondi", Message.DismissedChecks()).children("Nascondi"),
        ),
      h.column.style({ gap: 2, mx: -8 }).children(rows.map((row) => line(h, theme, row))),
      hidden > 0 &&
        h.row
          .style({ justify_between: true, gap: 16 })
          .children(
            h.div
              .style({ flex_1: true, min_w: 0, text_color: theme.muted })
              .children(hidden === 1 ? "Un'altra è nascosta." : `Altre ${hidden} sono nascoste.`),
            show,
          ),
    );
};
