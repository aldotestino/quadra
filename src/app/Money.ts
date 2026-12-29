// The top of "Panoramica": one figure that leads, and one row that is
// both the chart's legend and what chooses what it draws.

import {
  before,
  deductionsOf,
  grossOf,
  lastMonths,
  type Measure,
  netOf,
  type Pace,
  total,
  trend,
  type Unit,
  yearsOf,
} from "../domain/Analysis.ts";
import { wordsOf } from "../domain/Countries.ts";
import { upcoming } from "../domain/Forecast.ts";
import { euro, euroRounded, euroSigned, monthOnly } from "../domain/Format.ts";
import { fundOf, fundTitle } from "../domain/Funds.ts";
import { monthKey, type Payslip, round, sameEmployer, sum } from "../domain/Payslip.ts";
import { moments, recap } from "../domain/Recap.ts";
import { type Callout, inShares, monthly, timeline } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Colors, Theme } from "./Theme.ts";
import { type H, icon, picker, segments, small, swatch, toneOf } from "./Widgets.ts";

/** The latest payslip: its net, and beside it what else is worth knowing. */
export const hero = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>, slip: Payslip) => {
  const previous = before(payslips, slip);
  const change = previous ? round(netOf(slip) - netOf(previous)) : 0;
  const year = recap(payslips, slip.year);
  const next = upcoming(payslips);
  const row = (name: string, value: string, message?: Message, opens = "") => {
    const inside = [
      h.row
        .style({ flex_1: true, min_w: 0, gap: 3, text_color: theme.muted })
        .children(name, message !== undefined && icon(h, "chevron-right", theme.muted)),
      h.div.style({ flex_none: true }).children(value),
    ];
    const style = {
      flex: true,
      flex_none: true,
      items_center: true,
      gap: 8,
      h: 30,
      px: 10,
      rounded: 6,
      text_size: 13,
      whitespace_nowrap: true,
    } as const;
    return message === undefined
      ? h.div.key(name).style(style).children(inside)
      : h.button
          .key(name)
          .label(`${name}: ${value}. ${opens}`)
          .tooltip(opens)
          .on("click", message)
          .hover({ bg: theme.hover })
          .style(style)
          .children(inside);
  };
  return h.div
    .key("hero")
    .style({ flex: true, flex_none: true, items_center: true, gap: 40, pb: 28 })
    .children(
      h.column
        .style({ flex_1: true, min_w: 0, gap: 4, whitespace_nowrap: true })
        .children(
          h.div
            .style({ text_size: 13, text_color: theme.muted })
            .children(`Netto di ${monthOnly(slip)}`),
          h.div
            .style({ text_size: 40, line_height: "50px", font_semibold: true })
            .children(euro(netOf(slip))),
          previous !== undefined &&
            h.row
              .style({ gap: 5, text_size: 13 })
              .children(
                h.div
                  .style({ text_color: toneOf(theme, change), font_medium: true })
                  .children(euroSigned(change)),
                h.div
                  .style({ text_color: theme.muted })
                  .children(`rispetto a ${monthOnly(previous)}`),
              ),
        ),
      h.column
        .style({ w: 310, mr: -10, flex_none: true })
        .children(
          row("Lordo", euro(grossOf(slip))),
          row("Trattenute", euro(deductionsOf(slip))),
          year !== undefined &&
            row(
              `Netto del ${year.year}`,
              euro(year.net),
              Message.ChoseYear({ year: year.year }),
              `Apri il ${year.year}`,
            ),
          next !== undefined &&
            row(
              `Previsto per ${monthOnly({ year: next.year, month: next.month })}`,
              euroRounded(netOf(next)),
              Message.ChoseView({ view: "forecast" }),
              "Apri Previsione",
            ),
        ),
    );
};

const MEASURES: ReadonlyArray<readonly [Measure, string, keyof Colors]> = [
  ["net", "Netto", "net"],
  ["taxes", "Tasse in tutto", "ink"],
  ["irpef", "IRPEF", "irpef"],
  ["social", "Contributi", "social"],
  ["local", "Addizionali", "local"],
  ["tax730", "730", "tax730"],
];

/** Everything in the chart, before the parts it is made of: what they add up to, called as
 * "Tasse in tutto" is at the other end of the row. It isn't "Totale": a column's own total,
 * on hover, is another sum. There a tax that gives money back is money that came in, and
 * here it is less tax. The name is short for the row to fit in a narrow window. */
const WHOLE = "In tutto";

const PACES: ReadonlyArray<readonly [Pace, string]> = [
  ["month", "Mese per mese"],
  ["total", "Totale nel tempo"],
];

const UNITS: ReadonlyArray<readonly [Unit, string, string]> = [
  ["euro", "€", "In euro"],
  ["share", "%", "In percentuale di quello che entra ogni mese"],
];

/** What happened in the payslips on a chart, by month. A job that ends as another one
 * starts, in the same month or the one beside it, is a change of job: only the new one is
 * pointed out, and the old one's end is still told on hover. */
export const marksOf = (all: ReadonlyArray<Payslip>, shown: ReadonlyArray<Payslip>) => {
  const news = moments(all);
  const month = ({ slip }: (typeof news)[number]) => slip.year * 12 + slip.month;
  // The new job is another employer's, and it has to be on the chart to say so.
  const changed = (ended: (typeof news)[number]) =>
    news.some(
      (other) =>
        other.kind === "started" &&
        shown.includes(other.slip) &&
        !sameEmployer(other.slip, ended.slip) &&
        Math.abs(month(other) - month(ended)) <= 1,
    );
  const marks = new Map<string, Callout>();
  for (const moment of news) {
    const { kind, slip, text, title } = moment;
    if (!shown.includes(slip)) continue;
    const known = marks.get(monthKey(slip));
    const words = [known?.label, kind === "ended" && changed(moment) ? null : title];
    marks.set(monthKey(slip), {
      label: words.filter((word) => word != null).join(" · ") || null,
      note: known === undefined ? text : `${known.note} ${text}`,
    });
  }
  return marks;
};

const inSpan = (payslips: ReadonlyArray<Payslip>, span: string) =>
  span === "all"
    ? payslips
    : span === "12"
      ? lastMonths(payslips, 12)
      : payslips.filter((slip) => slip.year === Number(span));

/** Where the money goes: everything stacked by month, or one amount as a line. */
export const money = (h: H, theme: Theme, model: Model) => {
  const { pace, unit } = model;
  const payslips = inSpan(model.payslips, model.span);
  const marks = marksOf(model.payslips, payslips);
  if (payslips.length === 0) return h.div;
  const shown = MEASURES.flatMap(([measure, name, color]) => {
    const used = payslips.some((slip) => trend([slip], measure, "month")[0]?.value !== 0);
    const all = trend(payslips, measure, "total").at(-1)?.value ?? 0;
    const called = (measure === "irpef" && wordsOf(payslips)?.short.irpef) || name;
    return used ? { measure, name: called, color: theme[color], all } : [];
  });
  const chosen = shown.find(({ measure }) => measure === model.measure);
  const fund = -sum(payslips.map((slip) => total(slip, "fund")));
  // What the amounts beside it add up to: the net and all that is taken from it. It is
  // more than the gross pay when bonuses, refunds or TFR came with it, which is why it
  // isn't called that.
  const whole = sum([
    ...shown.flatMap(({ all, measure }) => (measure === "taxes" ? [] : [all])),
    Math.max(0, fund),
  ]);

  /** A part of the chart: what color it has, how much it is, and a way to see it alone. */
  const part = (name: string, all: number, color: Color | null, message: Message | null) => {
    const selected = message !== null && name === (chosen?.name ?? WHOLE);
    const inside = [
      h.row
        .style({
          gap: 6,
          ...small,
          text_color: selected ? theme.ink : theme.muted,
        })
        .children(color !== null && swatch(h, color), name),
      h.div
        .style({ text_size: 14, line_height: "20px", font_medium: true })
        .children(euroRounded(all)),
    ];
    const style = {
      flex: true,
      flex_col: true,
      flex_none: true,
      items_start: true,
      gap: 1,
      px: 10,
      py: 7,
      rounded: 7,
      whitespace_nowrap: true,
      ...(selected && { bg: theme.selected }),
    } as const;
    return message === null
      ? h.div.key(name).style(style).children(inside)
      : h.button
          .key(name)
          .label(`${name}, ${euro(all)} in tutto`)
          .tooltip(`${name}: ${euroRounded(all / payslips.length)} in media a busta paga`)
          .on("click", message)
          .hover({ bg: selected ? theme.selected : theme.hover })
          .style(style)
          .children(inside);
  };
  const fundPart = fund > 0 && part(fundTitle(fundOf(payslips)), fund, theme.fund, null);
  const order: ReadonlyArray<Measure> = ["net", "social", "irpef", "local", "tax730", "taxes"];
  // As they are stacked, and the sum of some of them last.
  const parts = order.flatMap((measure) => {
    const found = shown.find((one) => one.measure === measure);
    const own =
      found === undefined
        ? []
        : [
            part(
              found.name,
              found.all,
              measure === "taxes" ? null : found.color,
              Message.ChoseMeasure({ measure }),
            ),
          ];
    return measure === "social" ? [...own, fundPart] : own;
  });
  const spans = [
    ["all", "Tutto"],
    ["12", "Ultimi 12 mesi"],
    ...yearsOf(model.payslips)
      .toReversed()
      .map((y) => [`${y}`, `${y}`]),
  ];
  return h.column
    .key("money")
    .style({ flex_none: true, gap: 14, pb: 32 })
    .children(
      h.row.style({ justify_between: true, gap: 16 }).children(
        h.div
          .style({ text_size: 14, line_height: "20px", font_semibold: true })
          .children("Dove vanno i soldi"),
        h.row.style({ gap: 12 }).children(
          chosen !== undefined &&
            segments(
              h,
              theme,
              PACES.map(([choice, name]) => ({
                name,
                selected: pace === choice,
                message: Message.ChosePace({ pace: choice }),
              })),
            ),
          picker(
            h,
            theme,
            "Periodo",
            spans.map(([span = "", name = ""]) => ({
              name,
              selected: model.span === span,
              message: Message.ChoseSpan({ span }),
            })),
            "",
            { w: 144, h: 28 },
          ),
          segments(
            h,
            theme,
            UNITS.map(([choice, name, tooltip]) => ({
              name,
              tooltip,
              selected: unit === choice,
              message: Message.ChoseUnit({ unit: choice }),
            })),
          ),
        ),
      ),
      h.div
        .style({ flex: true, flex_wrap: true, gap: 4, mx: -10 })
        .children(part(WHOLE, whole, null, Message.ChoseMeasure({ measure: null })), ...parts),
      chosen === undefined
        ? monthly(h, theme, payslips, null, undefined, { unit, marks, legend: false })
        : timeline(
            h,
            theme,
            unit === "share"
              ? inShares(trend(payslips, chosen.measure, pace), pace)
              : trend(payslips, chosen.measure, pace),
            {
              name: chosen.name,
              color: chosen.measure === "taxes" ? theme.muted : chosen.color,
              pace,
              unit,
              marks,
            },
          ),
    );
};
