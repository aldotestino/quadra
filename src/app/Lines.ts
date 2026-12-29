import { monthsOf } from "../domain/Analysis.ts";
import { euro, euroRounded, inMonth, monthTitle } from "../domain/Format.ts";
import type { Entry, Line } from "../domain/Lines.ts";
import { type Payslip, round, sum } from "../domain/Payslip.ts";
import { columns, groupColor, groupDot } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import * as State from "./State.ts";
import type { Theme } from "./Theme.ts";
import { card, figure, type H, heading, icon, small, space } from "./Widgets.ts";

/** `102 voci in 28 buste paga`, under the page's name. */
export const linesNote = (model: Model) => {
  const { all } = State.shownLines(model);
  const lines = all.length === 1 ? "1 voce" : `${all.length} voci`;
  const payslips =
    model.payslips.length === 1 ? "1 busta paga" : `${model.payslips.length} buste paga`;
  return `${lines} in ${payslips}: dove compare ognuna, e quanto fa in tutto`;
};

const inPayslips = (count: number) => (count === 1 ? "in 1 busta paga" : `in ${count} buste paga`);

/** A line's name and what it comes to, as the lines beside a PDF. */
const row = (h: H, theme: Theme, line: Line, selected: boolean) =>
  h.button
    .key(line.key)
    .label(`${line.label}, ${euro(line.total)} ${inPayslips(line.count)}`)
    .on("click", Message.ChoseLine({ key: line.key }))
    .hover({ bg: selected ? theme.selected : theme.hover })
    .style({
      flex: true,
      flex_none: true,
      justify_between: true,
      gap: 12,
      px: 12,
      py: 5,
      rounded: 7,
      text_size: 13,
      line_height: "18px",
      ...(selected && { bg: theme.selected, font_medium: true }),
    })
    .children(
      h.div.style({ min_w: 0, flex_1: true, truncate: true }).children(line.label),
      h.div
        .style({
          flex_none: true,
          whitespace_nowrap: true,
          // Most lines take money away, so only what adds it stands out.
          text_color: line.total > 0 ? theme.up : theme.ink,
        })
        .children(euro(line.total)),
    );

/** What to look for, and the lines that have it, by kind. */
const list = (h: H, theme: Theme, model: Model) => {
  const { all, chosen, kinds, listed } = State.shownLines(model);
  const found =
    listed.length === 0
      ? "Nessuna voce con queste parole."
      : listed.length === all.length
        ? "Scrivi un nome, un codice o un tipo di voce."
        : `${listed.length} di ${all.length} voci`;
  return h.column.style({ w: 372, flex_none: true, h_full: true }).children(
    h.column.style({ flex_none: true, px: space.page, pt: space.parts, pb: 10, gap: 8 }).children(
      h.row
        .style({
          h: 34,
          px: 10,
          gap: 8,
          rounded: 8,
          border: 1,
          border_color: theme.line,
          bg: theme.card,
        })
        .children(
          icon(h, "search", theme.muted),
          h.input
            .label("Cerca una voce")
            .value(model.lines.search)
            .placeholder("Cerca una voce")
            .on("change", (text) => Message.SearchedLines({ text }))
            .style({ flex_1: true, min_w: 0, text_size: 14, text_color: theme.ink }),
        ),
      h.div.style({ ...small, px: 2, text_color: theme.muted }).children(found),
    ),
    h.column
      .id("voci-di-tutte")
      .style({
        flex_1: true,
        min_h: 0,
        overflow_y_scroll: true,
        px: space.page - 12,
        pb: space.parts,
        gap: space.parts,
      })
      .children(
        kinds.map(([category, name]) => {
          const lines = listed.filter((line) => line.category === category);
          return (
            lines.length > 0 &&
            h.column
              .key(category)
              .style({ flex_none: true })
              .children(
                h.row
                  .style({
                    px: 12,
                    pb: 4,
                    gap: 8,
                    ...small,
                    text_color: theme.muted,
                    font_medium: true,
                  })
                  .children(
                    groupDot(h, theme, category),
                    h.div.style({ flex_1: true, min_w: 0 }).children(name),
                  ),
                ...lines.map((line) => row(h, theme, line, line === chosen)),
              )
          );
        }),
      ),
  );
};

/** A line month by month. A click opens the month's payslip on the line. */
const months = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>, line: Line) => {
  const all = monthsOf(payslips);
  const inMonth = (month: (typeof all)[number]) =>
    line.entries.filter(({ slip }) => month.payslips.some((known) => known.key === slip.key));
  const base = groupColor(theme, line.category) ?? theme.one;
  // A line that goes both ways says which way each month went.
  const both =
    line.entries.some(({ amount }) => amount > 0) && line.entries.some(({ amount }) => amount < 0);
  // By the key that a click on a month gives: its latest payslip's.
  const opens = new Map<string, Entry>();
  const drawn = all.map((month) => {
    const entries = inMonth(month);
    const value = sum(entries.map(({ amount }) => amount));
    const color = both ? (value > 0 ? theme.up : theme.down) : base;
    const last = entries.at(-1);
    if (last !== undefined) opens.set(month.payslips.at(-1)?.key ?? month.key, last);
    return {
      month,
      parts: [{ value: Math.abs(value), color }],
      details: [{ name: line.label, value: last === undefined ? "–" : euro(value), color }],
    };
  });
  const highest = Math.max(...drawn.flatMap(({ parts }) => parts.map((part) => part.value)));
  // Nothing to draw when every amount is zero.
  if (highest === 0) return false;
  return card(h, theme).children(
    heading(
      h,
      theme,
      "Mese per mese",
      "Clicca un mese per aprire la sua busta paga su questa voce.",
    ),
    columns(h, theme, drawn, {
      height: 170,
      // A rounding of a few cents would be "0 €" on every line of the scale.
      format: highest < 10 ? euro : euroRounded,
      names: 12,
      choose: (key) => {
        const entry = opens.get(key);
        return Message.OpenedEntry(
          entry === undefined ? { key, index: null } : { key: entry.slip.key, index: entry.index },
        );
      },
    }),
  );
};

/** The payslips that have a line, the latest first. Each opens on the line. */
const where = (h: H, theme: Theme, line: Line) =>
  card(h, theme).children(
    heading(h, theme, "Dove compare", ""),
    h.column.style({ gap: 2, mx: -8, text_size: 13, line_height: "19px" }).children(
      line.entries.toReversed().map(({ amount, index, slip }) =>
        h.button
          .key(`${slip.key} ${index}`)
          .label(`${monthTitle(slip)}, ${euro(amount)}. Apri la busta paga`)
          .on("click", Message.OpenedEntry({ key: slip.key, index }))
          .hover({ bg: theme.hover })
          .style({
            flex: true,
            flex_none: true,
            justify_between: true,
            gap: 12,
            px: 8,
            py: 6,
            rounded: 8,
          })
          .children(
            h.div.style({ flex_1: true, min_w: 0, truncate: true }).children(monthTitle(slip)),
            h.div
              .style({
                flex_none: true,
                whitespace_nowrap: true,
                text_color: amount > 0 ? theme.up : theme.ink,
              })
              .children(euro(amount)),
          ),
      ),
    ),
  );

/** Everything about one line: what it is, what it comes to, and when. */
const story = (h: H, theme: Theme, model: Model, line: Line, kind: string) => {
  const [first, last] = [line.entries[0]?.slip, line.entries.at(-1)?.slip];
  // Without the employer that tells a month's payslips apart.
  const period = ({ month, year }: Payslip) => ({ year, month });
  const codes =
    line.codes.length === 0
      ? ""
      : ` · ${line.codes.length === 1 ? "codice" : "codici"} ${line.codes.join(", ")}`;
  return h.column
    .id(`voce-${line.key}`)
    .key(line.key)
    .style({
      flex_1: true,
      min_w: 0,
      h_full: true,
      overflow_y_scroll: true,
      border_l: 1,
      border_color: theme.line,
      p: space.page,
      gap: space.cards,
    })
    .children(
      h.column
        .style({ gap: 6, flex_none: true })
        .children(
          h.div
            .style({ text_size: 17, line_height: "22px", font_semibold: true })
            .children(line.label),
          h.row
            .style({ gap: 8, ...small, text_color: theme.muted })
            .children(
              groupDot(h, theme, line.category),
              h.div.style({ flex_1: true, min_w: 0 }).children(`${kind}${codes}`),
            ),
        ),
      card(h, theme)
        .style({ flex: true, flex_row: true, flex_wrap: true, gap: space.card })
        .children(
          figure(h, theme, "In tutto", euro(line.total), inPayslips(line.count)),
          line.count > 1 &&
            figure(h, theme, "In media", euro(round(line.total / line.count)), "a busta paga"),
          last !== undefined &&
            figure(
              h,
              theme,
              "L'ultima volta",
              monthTitle(period(last)),
              first === undefined || first.key === last.key
                ? "l'unica"
                : `la prima ${inMonth(period(first))}`,
            ),
        ),
      months(h, theme, model.payslips, line),
      where(h, theme, line),
    );
};

/** Every line of the payslips on the left, and the story of one of them on the right. */
export const linesView = (h: H, theme: Theme, model: Model) => {
  const { chosen, kinds } = State.shownLines(model);
  const kind = kinds.find(([category]) => category === chosen?.category)?.[1] ?? "";
  return h.div
    .style({ flex: true, flex_1: true, min_h: 0, border_t: 1, border_color: theme.line })
    .children(
      list(h, theme, model),
      chosen === undefined
        ? h.column
            .style({
              flex_1: true,
              h_full: true,
              items_center: true,
              justify_center: true,
              border_l: 1,
              border_color: theme.line,
              text_size: 13,
              text_color: theme.muted,
            })
            .children("Nessuna busta paga ha una voce così.")
        : story(h, theme, model, chosen, kind),
    );
};
