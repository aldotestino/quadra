import {
  before,
  deductionsOf,
  fonte,
  fonteLimit,
  grossOf,
  lastMonths,
  type Measure,
  netOf,
  type Pace,
  trend,
  years,
  yearsOf,
} from "../domain/Analysis.ts";
import { COUNTRIES, wordsOf } from "../domain/Countries.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  hours,
  monthName,
  monthOnly,
  months,
  number,
  percent,
} from "../domain/Format.ts";
import { monthKey, monthsIn, type Payslip, round, sum } from "../domain/Payslip.ts";
import { columns, monthly, timeline } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import { card, cell, type H, heading, segments, small, space, swatch, toneOf } from "./Widgets.ts";

/** A chart's heading, with its latest value beside it. */
const latestOf = (h: H, theme: Theme, title: string, note: string, value: string, detail: string) =>
  h.div
    .style({ flex: true, items_start: true, justify_between: true, gap: 16 })
    .children(
      heading(h, theme, title, note),
      h.column
        .style({ flex_none: true, items_end: true, gap: 3, whitespace_nowrap: true })
        .children(
          h.div.style({ text_size: 17, line_height: "20px", font_semibold: true }).children(value),
          h.div.style({ ...small, text_color: theme.muted }).children(detail),
        ),
    );

/** The latest month at a glance. */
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
  const parts = [
    part(
      `Netto di ${monthOnly(slip)}`,
      euro(netOf(slip)),
      previous ? `${euroSigned(change)} su ${monthOnly(previous)}` : "",
      toneOf(theme, change),
    ),
    part("Lordo", euro(grossOf(slip)), `${euro(deductionsOf(slip))} trattenuti`),
  ];
  return card(h, theme)
    .style({ flex: true, flex_row: true, flex_wrap: true, gap: space.card })
    .children(parts);
};

const MEASURES: ReadonlyArray<readonly [Measure, string, keyof Theme]> = [
  ["net", "Netto", "net"],
  ["taxes", "Tasse in tutto", "ink"],
  ["irpef", "IRPEF", "irpef"],
  ["social", "Contributi", "social"],
  ["local", "Addizionali", "local"],
  ["tax730", "730", "tax730"],
];

const PACES: ReadonlyArray<readonly [Pace, string]> = [
  ["month", "Mese per mese"],
  ["total", "Totale nel tempo"],
];

const inSpan = (payslips: ReadonlyArray<Payslip>, span: string) =>
  span === "all"
    ? payslips
    : span === "12"
      ? lastMonths(payslips, 12)
      : payslips.filter((slip) => slip.year === Number(span));

/** Where the money goes: everything stacked by month, or one amount as a line. */
const money = (h: H, theme: Theme, model: Model) => {
  const { pace } = model;
  const payslips = inSpan(model.payslips, model.span);
  const [first, last] = [payslips[0], payslips.at(-1)];
  if (first === undefined || last === undefined) return h.div;
  const shown = MEASURES.flatMap(([measure, name, color]) => {
    const used = payslips.some((slip) => trend([slip], measure, "month")[0]?.value !== 0);
    const all = trend(payslips, measure, "total").at(-1)?.value ?? 0;
    const short = wordsOf(payslips)?.short ?? {};
    const called = (measure === "irpef" && short.irpef) || name;
    return used ? { measure, name: called, color: theme[color], all } : [];
  });
  const chosen = shown.find(({ measure }) => measure === model.measure);
  const gross = sum(payslips.map(grossOf));

  const tile = (measure: Measure | null, name: string, all: number, color: Color) => {
    const selected = measure === (chosen?.measure ?? null);
    return h.button
      .key(name)
      .label(`${name}, ${euro(all)} in tutto`)
      .on("click", Message.ChoseMeasure({ measure }))
      .hover({ bg: theme.hover })
      .style({
        flex: true,
        flex_col: true,
        items_start: true,
        flex_1: true,
        min_w: 118,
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
          .children(`${euroRounded(all / monthsIn(payslips))} al mese`),
      );
  };

  const spans = [
    ["all", "Tutti"],
    ["12", "Ultimi 12"],
    ...yearsOf(model.payslips).map((y) => [`${y}`, `${y}`]),
  ];
  const months = payslips.length === 1 ? "1 busta paga" : `${payslips.length} buste paga`;
  return card(h, theme)
    .key("money")
    .children(
      h.div.style({ flex: true, items_start: true, justify_between: true, gap: 16 }).children(
        heading(
          h,
          theme,
          "Dove vanno i soldi",
          `Totali di ${months}, da ${monthName(first)} a ${monthName(last)}. Scegli un importo per seguirlo nel tempo.`,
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
      h.div
        .style({ flex: true, flex_wrap: true, gap: space.controls })
        .children(
          tile(null, "Tutto il lordo", gross, theme.one),
          ...shown.map(({ all, color, measure, name }) => tile(measure, name, all, color)),
        ),
      chosen !== undefined &&
        h.row.children(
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
      chosen === undefined
        ? monthly(h, theme, payslips, null)
        : timeline(h, theme, trend(payslips, chosen.measure, pace), {
            name: chosen.name,
            color: chosen.color,
            pace,
          }),
    );
};

const fonteCard = (h: H, theme: Theme, slips: ReadonlyArray<Payslip>, year: number) => {
  const { limit, months, over, paid } = fonte(slips, year);
  const note = `Nel ${year} versati ${euro(paid)} senza TFR, ${
    over > 0 ? `${euro(over)} oltre il limite` : `${euro(-over)} sotto il limite`
  }.`;
  const rate = slips.at(-1)?.fonteRate ?? null;
  return card(h, theme)
    .style({ flex_1: true, min_w: 0 })
    .children(
      latestOf(
        h,
        theme,
        "Fon.Te. e limite deducibile",
        note,
        rate === null ? "–" : percent(rate),
        "la tua quota",
      ),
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
  const withFonte = payslips.some((slip) => COUNTRIES[slip.country].fonte);
  const width = 130;
  const line = (name: string, value: (year: (typeof all)[number]) => string) =>
    h.row
      .style({ py: 8, border_b: 1, border_color: theme.line })
      .children(cell(h, name), ...all.map((year) => cell(h, value(year), width)));
  return h.column.style({ text_size: 13 }).children(
    line("", (year) => `${year.year} (${months(year.months)})`).style({
      text_color: theme.muted,
      font_semibold: true,
    }),
    // Every year has the same categories.
    ...(all[0]?.categories ?? []).map(({ label }, i) =>
      line(label, (year) => euro(year.categories[i]?.amount ?? 0)),
    ),
    line("Netto", (year) => euro(year.net)).style({
      font_semibold: true,
      ...(!withFonte && { border_b: 0, pb: 0 }),
    }),
    ...(withFonte
      ? [
          line("Versato in più a Fon.Te. dall'azienda", (year) => euro(year.fonteEmployer)).style({
            text_color: theme.muted,
          }),
          line("TFR versato a Fon.Te.", (year) => euro(year.fonteTfr)).style({
            text_color: theme.muted,
            border_b: 0,
            pb: 0,
          }),
        ]
      : []),
  );
};

export const overview = (h: H, theme: Theme, model: Model) => {
  const { payslips } = model;
  const latest = payslips.at(-1);
  if (latest === undefined) return h.div;
  const { leave } = latest;
  const salary = wordsOf(payslips)?.salary ?? "Lordo mensile × le mensilità del contratto.";
  // The last payslips of the old job overlap with the new one's, whose salary counts.
  const salaried = payslips.filter(
    (slip, i) =>
      slip.ral !== null &&
      !payslips.slice(i + 1).some((next) => next.ral !== null && monthKey(next) === monthKey(slip)),
  );
  const thisYear = payslips.filter(
    (slip) => slip.year === latest.year && COUNTRIES[slip.country].fonte,
  );

  return h.column.style({ gap: space.cards, flex_none: true }).children(
    glance(h, theme, latest, before(payslips, latest)),
    money(h, theme, model),
    h.div.style({ flex: true, gap: space.cards, flex_none: true }).children(
      thisYear.length > 0 && fonteCard(h, theme, thisYear, latest.year),
      card(h, theme)
        .style({ flex_1: true, min_w: 0 })
        .children(
          heading(h, theme, "Retribuzione annua lorda (RAL)", salary),
          history(h, theme, salaried, "RAL", (slip) => slip.ral, theme.net, euroRounded, {
            line: true,
            names: 12,
          }),
        ),
    ),
    // Spanish payslips don't say.
    payslips.some((slip) => slip.leave !== null) &&
      card(h, theme).children(
        latestOf(
          h,
          theme,
          "Ore di ferie residue",
          "8 ore sono 1 giorno.",
          leave === null ? "–" : hours(leave),
          leave === null ? "" : `circa ${number(leave / 8, 1)} giorni`,
        ),
        history(h, theme, payslips, "Ferie residue", (slip) => slip.leave, theme.social, hours),
      ),
    card(h, theme).children(heading(h, theme, "Totali per anno", ""), totals(h, theme, payslips)),
  );
};
