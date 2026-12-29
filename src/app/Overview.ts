import {
  before,
  deductionsOf,
  fundYear,
  grossOf,
  lastMonths,
  type Measure,
  type Month,
  monthsOf,
  netOf,
  type Pace,
  split,
  trend,
  type Unit,
  years,
  yearsOf,
} from "../domain/Analysis.ts";
import { COUNTRIES, wordsOf } from "../domain/Countries.ts";
import { upcoming } from "../domain/Forecast.ts";
import {
  euro,
  euroRounded,
  euroRoundedSigned,
  euroSigned,
  hours,
  monthName,
  monthOnly,
  MONTHS,
  months,
  number,
  percent,
} from "../domain/Format.ts";
import { fundOf, fundTitle, toFund } from "../domain/Funds.ts";
import { monthKey, monthsIn, type Payslip, round, sameEmployer, sum } from "../domain/Payslip.ts";
import { moments, type Recap, recap } from "../domain/Recap.ts";
import { type Callout, columns, inShares, monthly, timeline } from "./Charts.ts";
import { checks } from "./Checks.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import {
  card,
  cell,
  figure,
  type H,
  heading,
  segments,
  small,
  space,
  swatch,
  toneOf,
} from "./Widgets.ts";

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

/** How a year so far compares with the one before, or with the same months of it while
 * the year isn't over: `+1.200,00 € su gen–nov 2025`. Without them, how long the year has
 * been. It has to fit under a figure, so it's short. */
export const yearSoFar = ({ before: last, months: count, net, payslips, year }: Recap) => {
  if (last === undefined) return { note: `in ${months(count)}`, effect: 0 };
  const effect = round(net - last.net);
  const latest = Math.max(...payslips.map((slip) => slip.month));
  const short = (month: number) => (MONTHS[month - 1] ?? "").slice(0, 3);
  const than =
    count === 12
      ? `sul ${year - 1}`
      : count === 1
        ? `su ${MONTHS[latest - 1]} ${year - 1}`
        : // Every month from January, as in a year that is going on.
          latest === count
          ? `su ${short(1)}–${short(latest)} ${year - 1}`
          : `su ${count} mesi del ${year - 1}`;
  return { note: `${euroSigned(effect)} ${than}`, effect };
};

/** How the payslip that should come next differs from the latest. A forecast is to the
 * euro, so the difference is too, and less than a euro is none. */
export const nextChange = (next: Payslip, latest: Payslip) => {
  // To the cent before it is weighed: 75 cents aren't a euro more, and a euro is one even
  // when the subtraction leaves 0,9999….
  const by = round(netOf(next) - netOf(latest));
  const effect = Math.abs(by) < 1 ? 0 : Math.round(by);
  // Without the employer that tells a month's payslips apart: the latest is beside it.
  const month = monthOnly({ year: latest.year, month: latest.month });
  const note =
    effect === 0
      ? `come ${month.startsWith("a") ? "ad" : "a"} ${month}`
      : `${euroRoundedSigned(effect)} su ${month}`;
  return { note, effect };
};

/** As wide as a figure's note gets. Narrower than this, a figure goes to the next row. */
const WIDE = 200;

/** A figure that opens the page it sums up. */
const opening = (
  h: H,
  theme: Theme,
  name: string,
  value: string,
  { effect, note }: { readonly note: string; readonly effect: number },
  message: Message,
  opens: string,
) =>
  h.button
    .key(name)
    .label(`${name}: ${value}, ${note}. ${opens}`)
    .tooltip(opens)
    .on("click", message)
    .hover({ bg: theme.hover })
    .style({
      flex: true,
      flex_col: true,
      flex_1: true,
      items_start: true,
      min_w: WIDE,
      gap: 4,
      // The hover goes around the figure, which stays in line with the others.
      m: -8,
      p: 8,
      rounded: 8,
      whitespace_nowrap: true,
    })
    .children(
      h.row
        .style({ gap: 2 })
        .children(
          h.div.style({ ...small, text_color: theme.muted }).children(name),
          h.svg
            .path("icons/chevron-right.svg")
            .style({ size: 12, flex_none: true, text_color: theme.muted }),
        ),
      h.div.style({ text_size: 21, line_height: "28px", font_semibold: true }).children(value),
      h.div.style({ ...small, text_color: toneOf(theme, effect) }).children(note),
    );

/** The latest payslip at a glance, with its year so far and the payslip that should come
 * next. Those two open their pages. */
const glance = (h: H, theme: Theme, payslips: ReadonlyArray<Payslip>, slip: Payslip) => {
  const previous = before(payslips, slip);
  const change = previous ? round(netOf(slip) - netOf(previous)) : 0;
  const year = recap(payslips, slip.year);
  const next = upcoming(payslips);
  return card(h, theme)
    .style({ flex: true, flex_row: true, flex_wrap: true, gap: space.card })
    .children(
      figure(
        h,
        theme,
        `Netto di ${monthOnly(slip)}`,
        euro(netOf(slip)),
        previous ? `${euroSigned(change)} su ${monthOnly(previous)}` : "",
        toneOf(theme, change),
      ).style({ min_w: WIDE }),
      figure(
        h,
        theme,
        "Lordo",
        euro(grossOf(slip)),
        `${euro(deductionsOf(slip))} trattenuti`,
      ).style({ min_w: WIDE }),
      year !== undefined &&
        opening(
          h,
          theme,
          `Netto del ${year.year}`,
          euro(year.net),
          yearSoFar(year),
          Message.ChoseYear({ year: year.year }),
          `Apri il ${year.year}`,
        ),
      next !== undefined &&
        opening(
          h,
          theme,
          `Netto previsto per ${monthOnly({ year: next.year, month: next.month })}`,
          euroRounded(netOf(next)),
          nextChange(next, slip),
          Message.ChoseView({ view: "forecast" }),
          "Apri Previsione",
        ),
    );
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
const money = (h: H, theme: Theme, model: Model) => {
  const { pace, unit } = model;
  const payslips = inSpan(model.payslips, model.span);
  const marks = marksOf(model.payslips, payslips);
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
      h.row.style({ gap: space.controls }).children(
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
      ),
      chosen === undefined
        ? monthly(h, theme, payslips, null, undefined, { unit, marks })
        : timeline(
            h,
            theme,
            unit === "share"
              ? inShares(trend(payslips, chosen.measure, pace), pace)
              : trend(payslips, chosen.measure, pace),
            { name: chosen.name, color: chosen.color, pace, unit, marks },
          ),
    );
};

const fundCard = (h: H, theme: Theme, slips: ReadonlyArray<Payslip>, year: number) => {
  const { counted, fund, limit, months, over, paid } = fundYear(slips, year);
  const against =
    over === null
      ? ""
      : over > 0
        ? `, ${euro(over)} oltre il limite`
        : `, ${euro(-over)} sotto il limite`;
  const part = limit === null || counted === paid ? "" : `, ${euro(counted)} contano per il limite`;
  const note = `Nel ${year} versati ${euro(paid)} senza TFR${part}${against}.`;
  const rate = slips.at(-1)?.fund?.rate ?? null;
  return card(h, theme)
    .style({ flex_1: true, min_w: 0 })
    .children(
      latestOf(
        h,
        theme,
        `${fundTitle(fund)}${limit === null ? ", senza limite deducibile" : " e limite deducibile"}`,
        note,
        rate === null ? "–" : percent(rate),
        "la tua quota",
      ),
      columns(
        h,
        theme,
        monthsOf(slips).flatMap((month) => {
          // A month's payslips add up, and the last one tells the year so far.
          const own = months.filter(({ key }) => month.payslips.some((slip) => slip.key === key));
          const last = own.at(-1);
          if (last === undefined) return [];
          const paid = (part: "employee" | "employer" | "tfr") =>
            sum(own.map((entry) => entry[part]));
          // Without a limit, everything is within it.
          const shown = limit === null ? last.paidSoFar : last.countedSoFar;
          const within = Math.min(shown, limit ?? Infinity);
          return {
            month,
            parts: [
              { value: within, color: theme.fund },
              { value: shown - within, color: theme.down },
            ],
            details: [
              ...(limit === null
                ? []
                : [{ name: "Entro il limite", value: euro(within), color: theme.fund }]),
              ...(shown > within
                ? [
                    {
                      name: "Oltre il limite",
                      value: euro(shown - within),
                      color: theme.down,
                    },
                  ]
                : []),
              { name: "Da inizio anno, senza TFR", value: euro(last.paidSoFar), strong: true },
              { name: "Nel mese, da te", value: euro(paid("employee")) },
              { name: "Nel mese, dall'azienda", value: euro(paid("employer")) },
              { name: "Nel mese, TFR", value: euro(paid("tfr")) },
            ],
          };
        }),
        {
          height: 170,
          format: euroRounded,
          ...(limit !== null && {
            limit: { value: limit, text: `Limite ${euroRounded(limit)}` },
          }),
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
  valueOf: (month: Month) => number | null,
  color: Color,
  format: (value: number) => string,
  options: { readonly line?: boolean; readonly names?: number } = {},
) => {
  const known = monthsOf(payslips).flatMap((month) => {
    const value = valueOf(month);
    return value === null ? [] : { month, value };
  });
  const highest = Math.max(...known.map(({ value }) => value));
  return columns(
    h,
    theme,
    known.map(({ month, value }, i) => {
      const previous = known[i - 1]?.value;
      const changed = previous === undefined || Math.abs(value - previous) > highest * 0.02;
      return {
        month,
        parts: [{ value: Math.max(0, value), color }],
        details: [{ name, value: format(value), color }],
        ...(options.line && changed && { label: format(value) }),
      };
    }),
    { height: 170, format, names: options.names ?? 24, ...(options.line && { line: color }) },
  );
};

/** The years side by side, or one year with what each employer paid. */
const totals = (h: H, theme: Theme, { payslips, splitYear }: Model) => {
  const all = years(payslips);
  const shared = all.filter(({ employers }) => employers.length > 1);
  const chosen = shared.find(({ year }) => year === splitYear);
  const columns =
    chosen === undefined
      ? all.map((year) => ({ ...year, name: `${year.year}`, note: months(year.months) }))
      : [
          ...chosen.employers.map((job) => ({
            ...job,
            name: job.employer ?? "Datore di lavoro",
            note: `${COUNTRIES[job.country].name}, ${months(job.months)}`,
          })),
          { ...chosen, name: `Totale ${chosen.year}`, note: months(chosen.months) },
        ];
  // Every year has the same categories.
  const rows =
    chosen === undefined
      ? (all[0]?.categories ?? []).map(({ label }, i) => ({
          label,
          amounts: all.map((year) => year.categories[i]?.amount ?? 0),
        }))
      : split(chosen);
  const withFund =
    chosen === undefined
      ? payslips.some((slip) => COUNTRIES[slip.country].fund)
      : chosen.employers.some((job) => job.fundEmployer !== null || job.fundTfr !== null);
  const to = toFund(chosen === undefined ? fundOf(payslips) : chosen.fund);
  const width = chosen === undefined ? 130 : Math.min(190, 680 / columns.length);
  const line = (name: string, amounts: ReadonlyArray<number | null>) =>
    h.row
      .style({ py: 8, border_b: 1, border_color: theme.line })
      .children(
        cell(h, name),
        ...amounts.map((amount) => cell(h, amount === null ? "–" : euro(amount), width)),
      );
  const last = { border_b: 0, pb: 0 } as const;

  return card(h, theme).children(
    h.div.style({ flex: true, items_start: true, justify_between: true, gap: 16 }).children(
      heading(
        h,
        theme,
        "Totali per anno",
        shared.length > 0 ? "Scegli un anno per vedere quanto viene da ogni datore di lavoro." : "",
      ),
      shared.length > 0 &&
        segments(h, theme, [
          { name: "Tutti", selected: !chosen, message: Message.SplitYear({ year: null }) },
          ...shared.map((year) => ({
            name: `${year.year}`,
            selected: year === chosen,
            message: Message.SplitYear({ year: year.year }),
          })),
        ]),
    ),
    h.column.style({ text_size: 13 }).children(
      h.row.style({ pb: 8, border_b: 1, border_color: theme.line }).children(
        cell(h, ""),
        ...columns.map(({ name, note }, i) =>
          h.column
            .key(`${i}`)
            .style({ w: width, flex_none: true, items_end: true, pl: 12 })
            .children(
              h.div.style({ max_w: "100%", truncate: true, font_semibold: true }).children(name),
              h.div.style({ ...small, text_color: theme.muted }).children(note),
            ),
        ),
      ),
      ...rows.map(({ amounts, label }) => line(label, amounts)),
      line(
        "Netto",
        columns.map(({ net }) => net),
      ).style({ font_semibold: true, ...(!withFund && last) }),
      ...(withFund
        ? [
            line(
              `Versato in più ${to} dall'azienda`,
              columns.map(({ fundEmployer }) => fundEmployer),
            ).style({ text_color: theme.muted }),
            line(
              `TFR versato ${to}`,
              columns.map(({ fundTfr }) => fundTfr),
            ).style({ text_color: theme.muted, ...last }),
          ]
        : []),
    ),
  );
};

/** The yearly salary of a month: the new job's, when two of them overlap. */
const salaryOf = ({ payslips }: Month) =>
  payslips.findLast((slip) => slip.ral !== null)?.ral ?? null;

/** The hours of holiday left with every employer of a month. Null when no payslip says. */
const leaveOf = ({ payslips }: Month) => {
  const known = payslips.flatMap(({ leave }) => (leave === null ? [] : [leave]));
  return known.length === 0 ? null : sum(known);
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
    (slip) => slip.year === latest.year && COUNTRIES[slip.country].fund,
  );

  return h.column.style({ gap: space.cards, flex_none: true }).children(
    checks(h, theme, model),
    glance(h, theme, payslips, latest),
    money(h, theme, model),
    h.div.style({ flex: true, gap: space.cards, flex_none: true }).children(
      thisYear.length > 0 && fundCard(h, theme, thisYear, latest.year),
      card(h, theme)
        .style({ flex_1: true, min_w: 0 })
        .children(
          heading(h, theme, "Retribuzione annua lorda (RAL)", salary),
          history(h, theme, salaried, "RAL", salaryOf, theme.net, euroRounded, {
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
        history(h, theme, payslips, "Ferie residue", leaveOf, theme.social, hours),
      ),
    totals(h, theme, model),
  );
};
