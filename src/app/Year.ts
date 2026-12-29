import {
  euro,
  euroSigned,
  monthOnly,
  months,
  monthShort,
  monthTitle,
  number,
} from "../domain/Format.ts";
import { type Payslip, round } from "../domain/Payslip.ts";
import { type MonthNet, type Recap, recap, type Totals } from "../domain/Recap.ts";
import { monthly } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import { summaryOf } from "./Summary.ts";
import type { Theme } from "./Theme.ts";
import { card, figure, type H, heading, small, space, toneOf } from "./Widgets.ts";

/** `Da gennaio a dicembre · 13 buste paga, tutte tornano al centesimo` */
export const yearNote = (payslips: ReadonlyArray<Payslip>) => {
  const [first, last] = [payslips[0], payslips.at(-1)];
  if (first === undefined || last === undefined) return "";
  // Without what tells a month's payslips apart.
  const name = ({ month, year }: Payslip) => monthOnly({ year, month });
  const period =
    first.month === last.month ? `Solo ${name(first)}` : `Da ${name(first)} a ${name(last)}`;
  const good = payslips.filter((slip) => slip.reconciles).length;
  const adding =
    good < payslips.length
      ? `${good} su ${payslips.length} tornano al centesimo`
      : payslips.length === 1
        ? "1 busta paga, che torna al centesimo"
        : `${payslips.length} buste paga, tutte tornano al centesimo`;
  return `${period} · ${adding}`;
};

/** How much of the gross goes in taxes and contributions. */
const taxed = ({ gross, taxes }: Totals) =>
  gross > 0 ? `${number((taxes / gross) * 100, 1)}%` : undefined;

/** The year in a few figures, against the same months of the year before. */
const figures = (h: H, theme: Theme, found: Recap) => {
  const { before, gross, months: count, net, taxes, year } = found;
  const change = (now: number, then: number) => `${euroSigned(round(now - then))} sul ${year - 1}`;
  const share = taxed(found);
  const was = before && taxed(before);
  return card(h, theme)
    .style({ flex: true, flex_row: true, flex_wrap: true, gap: space.card })
    .children(
      figure(
        h,
        theme,
        `Netto del ${year}`,
        euro(net),
        before ? change(net, before.net) : "",
        before && toneOf(theme, net - before.net),
      ),
      figure(
        h,
        theme,
        "Lordo",
        euro(gross),
        before ? change(gross, before.gross) : "",
        before && toneOf(theme, gross - before.gross),
      ),
      figure(
        h,
        theme,
        "Tasse e contributi",
        euro(taxes),
        share === undefined
          ? ""
          : `${share} del lordo${was === undefined ? "" : `, ${was} nel ${year - 1}`}`,
      ),
      count > 1 &&
        figure(
          h,
          theme,
          "Netto al mese",
          euro(round(net / count)),
          `in media, su ${months(count)}`,
        ),
      // A year that isn't over is only like the part of the last one that was.
      before &&
        count < 12 &&
        h.div
          .style({ w_full: true, ...small, text_color: theme.muted })
          .children(
            `Il confronto è con ${count === 1 ? "lo stesso mese" : `gli stessi ${count} mesi`} del ${year - 1}.`,
          ),
    );
};

/** What the payslips say that happened, each line opening its own. */
const happened = (h: H, theme: Theme, { moments }: Recap) =>
  card(h, theme).children(
    heading(h, theme, "Cosa è successo", "Clicca una riga per aprire la sua busta paga."),
    h.column.style({ gap: 2, mx: -8, text_size: 13, line_height: "19px" }).children(
      moments.map(({ slip, text }, i) =>
        h.button
          .key(`${slip.key} ${i}`)
          .label(`${monthTitle(slip)}: ${text}`)
          .on("click", Message.ChoseMonth({ key: slip.key }))
          .hover({ bg: theme.hover })
          .style({
            flex: true,
            flex_none: true,
            items_start: true,
            justify_start: true,
            gap: 12,
            px: 8,
            py: 6,
            rounded: 8,
          })
          .children(
            h.div
              .style({ w: 30, flex_none: true, text_color: theme.muted })
              .children(monthShort(slip)),
            h.div.style({ flex_1: true, min_w: 0 }).children(text),
          ),
      ),
    ),
  );

const byMonth = (h: H, theme: Theme, { payslips, range }: Recap) => {
  const [lowest, highest] = range ?? [];
  // A month's bars are apart, so their sum isn't in the chart.
  const netOf = (month: MonthNet) =>
    `${monthOnly(month)}, ${euro(month.net)}${month.payslips > 1 ? ` in ${month.payslips} buste paga` : ""}`;
  const extremes =
    lowest === undefined || highest === undefined
      ? ""
      : `Il netto più alto è di ${netOf(highest)}; il più basso di ${netOf(lowest)}. `;
  return card(h, theme).children(
    heading(h, theme, "Mese per mese", `${extremes}Clicca un mese per aprirlo.`),
    monthly(h, theme, payslips, null),
  );
};

/** A year on one page. */
export const yearView = (h: H, theme: Theme, model: Model, year: number) => {
  const found = recap(model.payslips, year);
  if (found === undefined) return h.div;
  return h.column
    .style({ gap: space.cards, flex_none: true })
    .children(
      figures(h, theme, found),
      summaryOf(h, theme, found.payslips),
      found.moments.length > 0 && happened(h, theme, found),
      found.months > 1 && byMonth(h, theme, found),
    );
};
