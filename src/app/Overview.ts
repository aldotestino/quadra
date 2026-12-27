import {
  CATEGORIES,
  deductionsOf,
  fonte,
  fonteLimit,
  grossOf,
  type Measure,
  netOf,
  type Pace,
  total,
  trend,
  years,
  yearsOf,
} from "../domain/Analysis.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  hours,
  monthName,
  monthOnly,
  number,
  percent,
} from "../domain/Format.ts";
import { type Payslip, round } from "../domain/Payslip.ts";
import { columns, monthly, timeline } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import { card, cell, type H, heading, segments, small, space, swatch, toneOf } from "./Widgets.ts";

/** The latest month at a glance: one card, on more lines when the window is narrow. */
const glance = (h: H, theme: Theme, slip: Payslip, previous: Payslip | undefined) => {
  const part = (name: string, value: string, note: string, color: Color = theme.muted) =>
    h.column
      .key(name)
      .style({ flex_1: true, min_w: 150, gap: 4, whitespace_nowrap: true })
      .children(
        h.div.style({ ...small, text_color: theme.muted }).children(name),
        h.div.style({ text_size: 21, line_height: "28px", font_semibold: true }).children(value),
        h.div.style({ ...small, text_color: color }).children(note),
      );
  const change = previous ? round(netOf(slip) - netOf(previous)) : 0;
  const { fonteRate, leave, ral } = slip;
  const parts = [
    part(
      `Netto di ${monthOnly(slip)}`,
      euro(netOf(slip)),
      previous ? `${euroSigned(change)} su ${monthOnly(previous)}` : "",
      toneOf(theme, change),
    ),
    part("Lordo", euro(grossOf(slip)), `${euro(deductionsOf(slip))} trattenuti`),
    part("RAL", ral === null ? "–" : euroRounded(ral), "lordo mensile × 14"),
    part(
      "La tua quota Fon.Te.",
      fonteRate === null ? "–" : percent(fonteRate),
      `${euro(-total(slip, "fonte"))} al mese`,
    ),
    part(
      "Ferie residue",
      leave === null ? "–" : hours(leave),
      leave === null ? "" : `circa ${number(leave / 8, 1)} giorni`,
    ),
  ];
  return card(h, theme)
    .style({ flex: true, flex_row: true, flex_wrap: true, gap: space.card })
    .children(parts);
};

const MEASURES: ReadonlyArray<readonly [Measure, string, keyof Theme]> = [
  ["net", "Netto", "net"],
  ["taxes", "Tasse e contributi", "ink"],
  ["irpef", "IRPEF", "irpef"],
  ["social", "Contributi INPS", "social"],
  ["local", "Addizionali", "local"],
  ["tax730", "Rate del 730", "tax730"],
];

const PACES: ReadonlyArray<readonly [Pace, string]> = [
  ["month", "Mese per mese"],
  ["year", "Anno per anno"],
  ["total", "Totale nel tempo"],
];

/** The net and every tax: the total of all payslips, and a line for the chosen one. */
const trends = (h: H, theme: Theme, model: Model) => {
  const { pace, payslips } = model;
  const [first, last] = [payslips[0], payslips.at(-1)];
  if (first === undefined || last === undefined) return h.div;
  const shown = MEASURES.flatMap(([measure, name, color]) => {
    const points = trend(payslips, measure, pace);
    const used = trend(payslips, measure, "month").some((point) => point.value !== 0);
    const all = trend(payslips, measure, "total").at(-1)?.value ?? 0;
    return used ? { measure, name, color: theme[color], points, all } : [];
  });
  const chosen = shown.find(({ measure }) => measure === model.measure) ?? shown[0];
  if (chosen === undefined) return h.div;

  const tile = ({ all, color, measure, name }: (typeof shown)[number]) => {
    const selected = measure === chosen.measure;
    return h.button
      .key(measure)
      .label(`${name}, ${euro(all)} in tutto`)
      .on("click", Message.ChoseMeasure({ measure }))
      .hover({ bg: theme.hover })
      .style({
        flex: true,
        flex_col: true,
        items_start: true,
        flex_1: true,
        min_w: 132,
        gap: 2,
        px: 12,
        py: 10,
        rounded: 8,
        border: 1,
        border_color: selected ? color : theme.line,
        ...(selected && { bg: theme.background }),
        whitespace_nowrap: true,
      })
      .children(
        h.row.style({ gap: 6, ...small, text_color: theme.muted }).children(swatch(h, color), name),
        h.div
          .style({ text_size: 17, line_height: "24px", font_semibold: true })
          .children(euroRounded(all)),
        h.div
          .style({ ...small, text_color: theme.muted })
          .children(`${euroRounded(all / payslips.length)} al mese`),
      );
  };

  return card(h, theme)
    .key("trends")
    .children(
      h.div.style({ flex: true, items_start: true, justify_between: true, gap: 16 }).children(
        heading(
          h,
          theme,
          "Netto e tasse nel tempo",
          `Totali di ${payslips.length} buste paga, da ${monthName(first)} a ${monthName(last)}.`,
        ),
        segments(
          h,
          theme,
          PACES.map(([choice, name]) => ({
            name,
            selected: pace === choice,
            message: Message.ChosePace({ pace: choice }),
          })),
        ),
      ),
      h.div.style({ flex: true, flex_wrap: true, gap: space.controls }).children(shown.map(tile)),
      timeline(h, theme, chosen.points, { name: chosen.name, color: chosen.color, pace }),
    );
};

const inSpan = (payslips: ReadonlyArray<Payslip>, span: string) =>
  span === "all"
    ? payslips
    : span === "12"
      ? payslips.slice(-12)
      : payslips.filter((slip) => slip.year === Number(span));

const fonteCard = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>, year: number) => {
  const { limit, months, over, paid } = fonte(payslips, year);
  const note = `Nel ${year} versati ${euro(paid)} senza TFR, ${
    over > 0 ? `${euro(over)} oltre il limite` : `${euro(-over)} sotto il limite`
  }.`;
  const slips = payslips.filter((slip) => slip.year === year);
  return card(h, theme)
    .style({ flex_1: true, min_w: 0 })
    .children(
      heading(h, theme, "Fon.Te. e limite deducibile", note),
      columns(
        h,
        theme,
        slips.flatMap((slip, i) => {
          const month = months[i];
          if (month === undefined) return [];
          const within = Math.min(month.paidSoFar, limit);
          return {
            slip,
            parts: [
              { value: within, color: theme.fonte },
              { value: month.paidSoFar - within, color: theme.down },
            ],
            details: [
              { name: "Entro il limite", value: euro(within), color: theme.fonte },
              ...(month.paidSoFar > within
                ? [
                    {
                      name: "Oltre il limite",
                      value: euro(month.paidSoFar - within),
                      color: theme.down,
                    },
                  ]
                : []),
              { name: "Da inizio anno, senza TFR", value: euro(month.paidSoFar), strong: true },
              { name: "Nel mese, da te", value: euro(month.employee) },
              { name: "Nel mese, dall'azienda", value: euro(month.employer) },
              { name: "Nel mese, TFR", value: euro(month.tfr) },
            ],
          };
        }),
        {
          height: 170,
          format: euroRounded,
          limit: { value: limit, text: `Limite ${euroRounded(fonteLimit(year))}` },
        },
      ),
    );
};

/** One value per month: columns, or a line labelled where it changes. */
const history = (
  h: H,
  theme: Theme,
  payslips: ReadonlyArray<Payslip>,
  name: string,
  valueOf: (slip: Payslip) => number | null,
  color: Color,
  format: (value: number) => string,
  options: { readonly line?: boolean; readonly names?: number } = {},
) => {
  const known = payslips.flatMap((slip) => {
    const value = valueOf(slip);
    return value === null ? [] : { slip, value };
  });
  const highest = Math.max(...known.map(({ value }) => value));
  return columns(
    h,
    theme,
    known.map(({ slip, value }, i) => {
      const previous = known[i - 1]?.value;
      const changed = previous === undefined || Math.abs(value - previous) > highest * 0.02;
      return {
        slip,
        parts: [{ value: Math.max(0, value), color }],
        details: [{ name, value: format(value), color }],
        ...(options.line && changed && { label: format(value) }),
      };
    }),
    { height: 170, format, names: options.names ?? 24, ...(options.line && { line: color }) },
  );
};

const totals = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>) => {
  const all = years(payslips);
  const width = 130;
  const line = (name: string, value: (year: (typeof all)[number]) => string) =>
    h.row
      .style({ py: 8, border_b: 1, border_color: theme.line })
      .children(cell(h, name), ...all.map((year) => cell(h, value(year), width)));
  return h.column.style({ text_size: 13 }).children(
    line("", (year) => `${year.year} (${year.months} mesi)`).style({
      text_color: theme.muted,
      font_semibold: true,
    }),
    ...CATEGORIES.filter(([category]) =>
      all[0]?.categories.some((entry) => entry.category === category),
    ).map(([category, name]) =>
      line(name, (year) =>
        euro(year.categories.find((entry) => entry.category === category)?.amount ?? 0),
      ),
    ),
    line("Netto", (year) => euro(year.net)).style({ font_semibold: true }),
    line("Versato in più a Fon.Te. dall'azienda", (year) => euro(year.fonteEmployer)).style({
      text_color: theme.muted,
    }),
    line("TFR versato a Fon.Te.", (year) => euro(year.fonteTfr)).style({
      text_color: theme.muted,
      border_b: 0,
      pb: 0,
    }),
  );
};

export const overview = (h: H, theme: Theme, model: Model) => {
  const { payslips } = model;
  const latest = payslips.at(-1);
  if (latest === undefined) return h.div;
  const spans = [
    ["all", "Tutti"],
    ["12", "Ultimi 12"],
    ...yearsOf(payslips).map((y) => [`${y}`, `${y}`]),
  ];

  return h.column.style({ gap: space.cards, flex_none: true }).children(
    glance(h, theme, latest, payslips.at(-2)),
    trends(h, theme, model),
    card(h, theme).children(
      h.div.style({ flex: true, items_start: true, justify_between: true, gap: 16 }).children(
        heading(
          h,
          theme,
          "Dove vanno i soldi ogni mese",
          "Netto e trattenute. Clicca un mese per vedere cosa è cambiato.",
        ),
        segments(
          h,
          theme,
          spans.map(([span = "", name = ""]) => ({
            name,
            selected: model.span === span,
            message: Message.ChoseSpan({ span }),
          })),
        ),
      ),
      monthly(h, theme, inSpan(payslips, model.span), null),
    ),
    h.div.style({ flex: true, gap: space.cards, flex_none: true }).children(
      fonteCard(h, theme, payslips, latest.year),
      card(h, theme)
        .style({ flex_1: true, min_w: 0 })
        .children(
          heading(h, theme, "Retribuzione annua lorda (RAL)", "Lordo mensile × 14."),
          history(h, theme, payslips, "RAL", (slip) => slip.ral, theme.net, euroRounded, {
            line: true,
            names: 12,
          }),
        ),
    ),
    card(h, theme).children(
      heading(h, theme, "Ore di ferie residue", "8 ore sono 1 giorno."),
      history(h, theme, payslips, "Ferie residue", (slip) => slip.leave, theme.social, hours),
    ),
    card(h, theme).children(heading(h, theme, "Totali per anno", ""), totals(h, theme, payslips)),
  );
};
