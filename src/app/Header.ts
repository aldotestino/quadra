import type { Gpui } from "effect-gpui";
import { monthOnly } from "../domain/Format.ts";
import type { Payslip } from "../domain/Payslip.ts";
import { linesNote } from "./Lines.ts";
import { Message, type Model } from "./Model.ts";
import * as State from "./State.ts";
import type { Theme } from "./Theme.ts";
import { button, type H, icon, segments, small, space } from "./Widgets.ts";

/** Moves the window when dragged, unlike the library's own `dragRegion()`. */
export const titlebar = (h: H, style: Gpui.Style) => h.el("titlebar").prop("style", style);

/** The panel starts 6 under the window's edge, so its title is 26 from the top, as far as the
 * first window button is from the left. */
export const HEADER = 40;

export const capital = (text: string) => text.slice(0, 1).toUpperCase() + text.slice(1);

/** `13 buste paga su 13 tornano al centesimo`, and `1 busta paga su 1 torna al centesimo`. */
export const reconciled = (good: number, all: number) =>
  good === 1
    ? `1 busta paga su ${all} torna al centesimo`
    : `${good} buste paga su ${all} tornano al centesimo`;

/** The bar on top of a page: where it is, and what can be done with it. */
export const header = (
  h: H,
  theme: Theme,
  model: Model,
  place: string,
  month: Payslip | undefined,
) => {
  const strong = { text_size: 13, font_medium: true, flex_none: true } as const;
  const step = (name: string, glyph: string, by: number) =>
    button(h, theme, name, Message.SteppedMonth({ by }), { quiet: true })
      .tooltip(name)
      .style({ w: 26, h: 26, px: 0, rounded: 6 })
      .children(icon(h, glyph, theme.muted));
  const tabs = [
    ["summary", "In breve"],
    ["changes", "Cosa è cambiato"],
    ["pdf", "PDF e voci"],
  ] as const;
  /** Whether the payslips say what their lines add up to. */
  const checked = (good: boolean, text: string) =>
    h.row
      .key("checked")
      .style({
        gap: 5,
        flex_none: true,
        ...small,
        whitespace_nowrap: true,
        text_color: good ? theme.muted : theme.down,
      })
      .children(icon(h, good ? "check" : "triangle-alert", good ? theme.up : theme.down), text);
  const year = model.view === "year" ? State.shownYear(model) : undefined;
  const checkable =
    year === undefined ? model.payslips : model.payslips.filter((slip) => slip.year === year);
  const good = checkable.filter((slip) => slip.reconciles).length;
  return titlebar(h, {
    h: HEADER,
    pl: space.page,
    pr: 12,
    gap: 16,
    flex: true,
    flex_none: true,
    items_center: true,
    justify_between: true,
    // Those two pages start with a line of their own.
    ...(model.view !== "lines" &&
      model.view !== "pdf" && { border_b: 1, border_color: theme.line }),
  }).children(
    h.row.style({ gap: 6, flex_1: true, min_w: 0, whitespace_nowrap: true }).children(
      ...(month === undefined
        ? [
            h.div.style(strong).children(place),
            model.view === "lines" &&
              h.div
                .style({ ...small, pl: 6, min_w: 0, truncate: true, text_color: theme.muted })
                .children(linesNote(model)),
          ]
        : [
            h.button
              .key("year")
              .label(`Apri il ${month.year}`)
              .tooltip(`Apri il ${month.year}`)
              .on("click", Message.ChoseYear({ year: month.year }))
              .hover({ bg: theme.hover })
              .style({
                flex: true,
                flex_none: true,
                px: 6,
                mx: -6,
                h: 24,
                items_center: true,
                rounded: 6,
                text_size: 13,
                text_color: theme.muted,
              })
              .children(String(month.year)),
            h.div.style({ text_size: 13, text_color: theme.muted, px: 2 }).children("/"),
            h.div
              .style(strong)
              .children(capital(monthOnly({ year: month.year, month: month.month }))),
            month.tag !== null &&
              h.div
                .style({ min_w: 0, truncate: true, text_size: 13, text_color: theme.muted })
                .children(month.tag),
            h.row
              .style({ pl: 6, flex_none: true })
              .children(
                step("Mese precedente (↓)", "chevron-left", -1),
                step("Mese successivo (↑)", "chevron-right", 1),
              ),
            !month.reconciles && checked(false, "le voci non tornano con il netto"),
          ]),
    ),
    (model.view === "overview" || year !== undefined) &&
      h.row
        .style({ pr: 20 })
        .children(checked(good === checkable.length, reconciled(good, checkable.length))),
    month !== undefined &&
      segments(
        h,
        theme,
        tabs.map(([view, name]) => ({
          name,
          selected: model.view === view,
          message: Message.ChoseView({ view }),
        })),
      ),
    model.view === "lines" &&
      button(h, theme, "Esporta CSV", Message.ExportedLines())
        .tooltip("Tutte le voci di tutte le buste paga, per un foglio di calcolo")
        .children("Esporta CSV…"),
  );
};
