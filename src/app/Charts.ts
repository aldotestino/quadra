import {
  type Change,
  type Comparison,
  type Month,
  monthsOf,
  netOf,
  type Pace,
  type Point,
  total,
  type Unit,
} from "../domain/Analysis.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  monthName,
  monthOnly,
  monthShort,
  monthTitle,
  number,
} from "../domain/Format.ts";
import { fundOf, fundTitle } from "../domain/Funds.ts";
import type { Brief } from "../domain/Brief.ts";
import { wordsOf } from "../domain/Countries.ts";
import { type Category, type Payslip, round, sum } from "../domain/Payslip.ts";
import { Message } from "./Model.ts";
import type { Color, Colors, Theme } from "./Theme.ts";
import { type H, small, swatch, toneOf } from "./Widgets.ts";

const AXIS = 60;

/** Round steps from zero to just past `max`, and to just below a negative `min`. */
export const ticks = (max: number, min = 0) => {
  if (max <= min) return [0, 1];
  const raw = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * magnitude >= raw) ?? 10) * magnitude;
  const below = Math.floor(min / step);
  return Array.from({ length: Math.ceil(max / step) - below + 1 }, (_, i) => (below + i) * step);
};

/** Fewer month names when there are many, counted from January, so that every
 * year names the same ones. */
const namesEvery = (months: number, fit = 24) =>
  [1, 2, 3, 6].find((step) => months / step <= fit) ?? 12;

/** The lines across a chart, with their values on the left. */
const gridlines = (
  h: H,
  theme: Theme,
  scale: ReadonlyArray<number>,
  format: (value: number) => string,
) => {
  const low = scale[0] ?? 0;
  const high = scale.at(-1) ?? 1;
  return scale.map((tick) =>
    h.div
      .key(`tick-${tick}`)
      .style({
        absolute: true,
        left: 0,
        right: 0,
        bottom: percent((tick - low) / (high - low)),
        h: 0,
      })
      .children(
        h.div.style({ absolute: true, left: AXIS, right: 0, top: 0, h: 1, bg: theme.line }),
        h.row
          .style({
            absolute: true,
            left: 0,
            top: -8,
            w: AXIS - 8,
            justify_end: true,
            whitespace_nowrap: true,
            text_size: 11,
            line_height: "16px",
            text_color: theme.muted,
          })
          .children(format(tick)),
      ),
  );
};

interface Part {
  readonly value: number;
  readonly color: Color;
  /** Text inside the part. */
  readonly text?: string;
}

/** A row of what hovering shows. */
interface Detail {
  readonly name: string;
  readonly value: string;
  /** The color it has in the chart, if it's drawn. */
  readonly color?: Color;
  readonly strong?: boolean;
}

interface Column {
  readonly month: Month;
  /** Stacked from the bottom. */
  readonly parts: ReadonlyArray<Part>;
  readonly details: ReadonlyArray<Detail>;
  /** Text above the point of a line. */
  readonly label?: string;
  /** What happened that month. */
  readonly mark?: Callout;
}

/** What happened in a month: the whole story for who hovers, and a few words to point it
 * out above the chart, unless another month's words already tell it. */
export interface Callout {
  readonly label: string | null;
  readonly note: string;
}

interface Options {
  readonly height: number;
  readonly format: (value: number) => string;
  readonly limit?: { readonly value: number; readonly text: string };
  /** Where the scale ends, when it isn't up to the columns. */
  readonly top?: number;
  readonly selected?: string | null;
  /** How many month names fit side by side. */
  readonly names?: number;
  /** Draws a filled line of this color instead of columns. */
  readonly line?: Color;
  /** What clicking a month does, instead of opening it. Null is a month that a click
   * leaves alone, and that doesn't look as if it could be clicked. */
  readonly choose?: (key: string) => Message | null;
}

/** The payslip that a click on a month opens: the latest, which is the new job's. */
const opened = (month: Month) => month.payslips.at(-1)?.key ?? month.key;

const percent = (ratio: number) => `${ratio * 100}%` as const;

/** Covers the element it's in, and shows the details when hovered. */
const hint = (h: H, title: string, details: ReadonlyArray<Detail>, note = "") =>
  h
    .el("hint")
    .prop("title", title)
    .prop("note", note)
    .prop("rows", details)
    .prop("style", { absolute: true, top: 0, bottom: 0, left: 0, right: 0 });

const spoken = (title: string, details: ReadonlyArray<Detail>) =>
  [title, ...details.map(({ name, value }) => `${name}: ${value}`)].join("\n");

/** How tall a row of labels above a chart is. */
const FLAG = 14;
/** How wide a chart and a letter of a label are taken to be, to tell which labels are close. */
const CHART = 850;
const LETTER = 6.2;

interface Flag {
  /** Its column, and how high the column gets. */
  readonly at: number;
  readonly bottom: `${number}%`;
  readonly key: string;
  readonly label: string;
}

interface Place {
  /** Counted from the chart, so the lowest is 0. */
  readonly row: number;
  /** Whether the text runs to the left of its line, so that it stays in the chart. */
  readonly right: boolean;
}

/** Where the labels above a chart go. Each one takes the lowest row where its text is
 * clear of the other texts, and where no line down to a column runs through a text. */
export const flagPlaces = (
  flagged: ReadonlyArray<Pick<Flag, "at" | "label">>,
  columns: number,
): ReadonlyArray<Place> => {
  const wides = flagged.map(({ label }) => ((label.length * LETTER + 8) / CHART) * columns);
  // A text that would run out of the chart goes to the left of its line. So do the ones
  // before it whose lines it would cover.
  const rights: Array<boolean> = [];
  // A line is in the middle of its column, and its text starts from there.
  const middle = (at: number) => at + 0.5;
  for (const [i, { at }] of [...flagged.entries()].toReversed()) {
    const [x, wide] = [middle(at), wides[i] ?? 0];
    const covered = flagged.some(
      (later, j) => j > i && rights[j] === true && middle(later.at) - (wides[j] ?? 0) <= x,
    );
    rights[i] = x - wide >= 0 && (x + wide > columns || covered);
  }
  const spans = flagged.map(({ at }, i) => {
    const [x, wide, right] = [middle(at), wides[i] ?? 0, rights[i] === true];
    return { x, right, from: right ? x - wide : x, to: right ? x : x + wide };
  });
  type Placed = (typeof spans)[number] & { readonly row: number };
  const placed = new Map<number, Placed>();
  /** Whether a line, which comes down from its own label, goes through a text. */
  const crosses = (line: Placed, text: Placed) =>
    line.x !== text.x && line.x >= text.from && line.x <= text.to && line.row > text.row;
  const clashes = (one: Placed, other: Placed) =>
    (one.row === other.row && one.from <= other.to && other.from <= one.to) ||
    crosses(one, other) ||
    crosses(other, one);
  // The texts on the left of their lines go up towards the end of the chart, and then the
  // others go up towards its start: each is above the lines that pass under it.
  const order = [
    ...spans.flatMap(({ right }, i) => (right ? [i] : [])),
    ...spans.flatMap(({ right }, i) => (right ? [] : [i])).toReversed(),
  ];
  for (const i of order) {
    const span = spans[i];
    if (span === undefined) continue;
    const free = (row: number) =>
      ![...placed.values()].some((other) => clashes({ ...span, row }, other));
    const row = spans.findIndex((_, candidate) => free(candidate));
    placed.set(i, { ...span, row: Math.max(0, row) });
  }
  return spans.map(({ right }, i) => ({ row: placed.get(i)?.row ?? 0, right }));
};

/** Labels above a chart's columns, each with a line down to its own, and the room they
 * need above the chart. */
const flags = (h: H, theme: Theme, flagged: ReadonlyArray<Flag>, columns: number) => {
  const places = flagPlaces(flagged, columns);
  const across = (count: number) => percent(count / columns);
  return {
    room: flagged.length === 0 ? 0 : (Math.max(...places.map(({ row }) => row)) + 1) * FLAG + 4,
    marks: flagged.flatMap(({ at, bottom, key, label }, i) => {
      const { right = false, row = 0 } = places[i] ?? {};
      const top = -(row + 1) * FLAG - 4;
      return [
        h.div.key(`flag-line-${key}`).style({
          absolute: true,
          left: across(at + 0.5),
          w: 1,
          top,
          bottom,
          bg: theme.line,
        }),
        h.div
          .key(`flag-${key}`)
          .style({
            absolute: true,
            top,
            ...(right
              ? { right: across(columns - at - 0.5), mr: 4 }
              : { left: across(at + 0.5), ml: 4 }),
            text_size: 11,
            line_height: "14px",
            text_color: theme.muted,
            whitespace_nowrap: true,
          })
          .children(label),
      ];
    }),
  };
};

/** Columns or a line, with one value per month, over a zero-based scale. */
export const columns = (h: H, theme: Theme, months: ReadonlyArray<Column>, options: Options) => {
  const heights = months.map((month) => sum(month.parts.map((part) => part.value)));
  const scale = ticks(options.top ?? Math.max(...heights, options.limit?.value ?? 0));
  const max = scale.at(-1) ?? 1;
  const step = namesEvery(months.length, options.names);
  const named = ({ month }: Column) => (month.month - 1) % step === 0;
  const first = months.findIndex(named);
  const isSelected = (month: Month) => month.payslips.some((slip) => slip.key === options.selected);

  const choose = options.choose ?? ((key) => Message.ChoseMonth({ key }));

  const bars = months.map(({ details, mark, month, parts }, i) => {
    const message = choose(opened(month));
    const bar = h.div
      .key(month.key)
      .label(`${spoken(monthTitle(month), details)}${mark === undefined ? "" : `\n${mark.note}`}`)
      .style({
        flex_1: true,
        h_full: true,
        min_w: 0,
        relative: true,
        ...(message !== null && { cursor: "pointer" }),
        ...(isSelected(month) && { bg: theme.hover, rounded: 4 }),
      })
      .children(
        options.line === undefined &&
          h.column
            .style({
              absolute: true,
              bottom: 0,
              left: "20%",
              right: "20%",
              h: percent((heights[i] ?? 0) / max),
              gap: 1,
            })
            .children(
              parts
                .filter((part) => part.value > 0)
                .toReversed()
                .map((part) =>
                  h.row
                    .style({
                      w_full: true,
                      h: percent(part.value / (heights[i] || 1)),
                      min_h: 1,
                      bg: part.color,
                      rounded: 2,
                      items_start: true,
                      justify_center: true,
                      pt: part.text === undefined ? 0 : 3,
                      text_size: 11,
                      line_height: "14px",
                      font_semibold: true,
                      text_color: "#FFFFFF",
                      whitespace_nowrap: true,
                    })
                    .children(part.text ?? ""),
                ),
            ),
        hint(h, monthTitle(month), details, mark?.note),
      );
    return message === null ? bar : bar.on("click", message).hover({ bg: theme.hover });
  });

  const plot = { absolute: true, left: AXIS, right: 0, top: 0, bottom: 0 } as const;
  const flagged = flags(
    h,
    theme,
    months.flatMap(({ mark, month }, i) => {
      const { label = null } = mark ?? {};
      const bottom = percent((heights[i] ?? 0) / max);
      return label === null ? [] : [{ at: i, bottom, key: month.key, label }];
    }),
    months.length,
  );
  /** The line goes over the columns, whose highlight would hide it. */
  const line = (color: Color) => [
    h
      .el("area")
      .prop(
        "values",
        heights.map((height) => height / max),
      )
      .prop("color", color)
      .prop("style", plot),
    h.div.style(plot).children(
      ...months.flatMap(({ label, month }, i) => {
        if (label === undefined) return [];
        const bottom = percent((heights[i] ?? 0) / max);
        const across = (columns: number) => percent(columns / months.length);
        return [
          h.div.key(`dot-${month.key}`).style({
            absolute: true,
            left: across(i + 0.5),
            bottom,
            ml: -4,
            mb: -4,
            size: 8,
            rounded_full: true,
            bg: color,
          }),
          h.div
            .key(`label-${month.key}`)
            .style({
              absolute: true,
              // Text runs over the next months, or the previous ones at the end.
              ...(i > months.length - 4
                ? { right: across(months.length - i - 0.86) }
                : { left: across(i + 0.14) }),
              bottom,
              mb: 8,
              text_size: 11,
              line_height: "14px",
              font_semibold: true,
              whitespace_nowrap: true,
            })
            .children(label),
        ];
      }),
    ),
  ];

  const names = months.map((column, i) => {
    const { month } = column;
    const current = isSelected(month);
    return h.column
      .key(month.key)
      .style({ flex_1: true, min_w: 0, items_center: true, whitespace_nowrap: true })
      .children(
        h.div
          .style({
            text_color: current ? theme.ink : theme.muted,
            ...(current && { font_bold: true }),
          })
          .children(named(column) ? monthShort(month) : ""),
        h.div
          .style({ font_semibold: true })
          .children(
            i === first || (i > first && month.year !== months[i - 1]?.month.year)
              ? String(month.year)
              : "",
          ),
      );
  });

  const { limit } = options;
  return h.column.style({ gap: 8, pt: 8 }).children(
    h.div.style({ relative: true, h: options.height, mt: flagged.room }).children(
      ...gridlines(h, theme, scale, options.format),
      h.div.style({ ...plot, flex: true }).children(bars),
      ...(options.line === undefined ? [] : line(options.line)),
      flagged.marks.length > 0 && h.div.style(plot).children(...flagged.marks),
      limit &&
        h
          .el("dashes")
          .prop("color", theme.ink)
          .prop("style", {
            absolute: true,
            left: AXIS,
            right: 0,
            bottom: percent(limit.value / max),
            h: 2,
          })
          .children(
            h.div
              .style({
                absolute: true,
                left: 4,
                bottom: 4,
                text_size: 11,
                line_height: "14px",
                font_semibold: true,
                whitespace_nowrap: true,
              })
              .children(limit.text),
          ),
    ),
    h.div.style({ flex: true, pl: AXIS, text_size: 11, line_height: "15px" }).children(names),
  );
};

/** One amount over time, as a line: by month, or added up. */
export const timeline = (
  h: H,
  theme: Theme,
  points: ReadonlyArray<Point>,
  options: {
    readonly name: string;
    readonly color: Color;
    readonly pace: Pace;
    readonly unit?: Unit;
    readonly marks?: ReadonlyMap<string, Callout>;
  },
) => {
  const { color, marks: happened, name, pace, unit } = options;
  const [shown, short] =
    unit === "share" ? [(value: number) => `${number(value, 1)}%`, whole] : [euro, euroRounded];
  const values = points.map((point) => point.value);
  const scale = ticks(Math.max(0, ...values), Math.min(0, ...values));
  const low = scale[0] ?? 0;
  const high = scale.at(-1) ?? 1;
  const up = (value: number) => (value - low) / (high - low);
  const across = (count: number) => percent(count / points.length);
  const plot = { absolute: true, left: AXIS, right: 0, top: 0, bottom: 0 } as const;

  // The highest and the last have their amount written.
  const end = points.length - 1;
  const highest = values.indexOf(Math.max(...values));
  const labelled = (i: number) => i === end || (pace === "month" && i === highest && end - i > 4);
  const step = namesEvery(points.length);

  const columnOf = ({ count, month, months, value }: Point) => {
    const title = monthTitle(month);
    const note = happened?.get(month.key)?.note;
    const details: ReadonlyArray<Detail> = [
      { name: pace === "total" ? `${name} fin qui` : name, value: shown(value), color },
      ...(pace === "month"
        ? // A month can have more than one.
          count > 1
          ? [{ name: "Buste paga", value: String(count) }]
          : []
        : [
            // A share is one already.
            ...(unit === "share"
              ? []
              : [{ name: "In media al mese", value: euro(value / months) }]),
            { name: "Buste paga", value: String(count) },
          ]),
    ];
    return h.div
      .key(month.key)
      .label(`${spoken(title, details)}${note === undefined ? "" : `\n${note}`}`)
      .on("click", Message.ChoseMonth({ key: opened(month) }))
      .hover({ bg: theme.hover })
      .style({ flex_1: true, h_full: true, min_w: 0, relative: true, cursor: "pointer" })
      .children(hint(h, title, details, note));
  };
  const flagged = flags(
    h,
    theme,
    points.flatMap(({ month, value }, i) => {
      const { label = null } = happened?.get(month.key) ?? {};
      return label === null ? [] : [{ at: i, bottom: percent(up(value)), key: month.key, label }];
    }),
    points.length,
  );

  const marks = points.flatMap(({ month, value }, i) => {
    if (!labelled(i)) return [];
    const bottom = percent(up(value));
    return [
      h.div.key(`dot-${month.key}`).style({
        absolute: true,
        left: across(i + 0.5),
        bottom,
        ml: -4,
        mb: -4,
        size: 8,
        rounded_full: true,
        bg: color,
      }),
      h.row
        .key(`label-${month.key}`)
        .style({
          absolute: true,
          // The last of many ends at the edge instead of running over it.
          ...(i === end && points.length > 8
            ? { right: 0 }
            : { left: across(i + 0.5), ml: -60, w: 120, justify_center: true }),
          bottom,
          // Below the line when it comes down to the last one.
          mb: i === end && value < (values[i - 1] ?? 0) ? -23 : 8,
          text_size: 12,
          line_height: "15px",
          font_semibold: true,
          whitespace_nowrap: true,
        })
        .children(unit === "share" ? shown(value) : short(value)),
    ];
  });

  const names = points.map(({ month }, i) =>
    h.column
      .key(month.key)
      .style({
        flex_1: true,
        min_w: 0,
        items_center: true,
        whitespace_nowrap: true,
        text_color: theme.muted,
      })
      .children(
        h.div.children((month.month - 1) % step === 0 ? monthShort(month) : ""),
        h.div
          .style({ font_semibold: true, text_color: theme.ink })
          .children(month.year === points[i - 1]?.month.year ? "" : String(month.year)),
      ),
  );

  return h.column
    .style({ gap: 8, pt: 8 })
    .children(
      h.div
        .style({ relative: true, h: 280, mt: flagged.room })
        .children(
          ...gridlines(h, theme, scale, short),
          h.div.style({ ...plot, flex: true }).children(points.map(columnOf)),
          h
            .el("area")
            .prop("values", values.map(up))
            .prop("base", up(0))
            .prop("color", color)
            .prop("style", plot),
          h.div.style(plot).children(...marks, ...flagged.marks),
        ),
      h.div.style({ flex: true, pl: AXIS, text_size: 11, line_height: "15px" }).children(names),
    );
};

const STACK: ReadonlyArray<{
  readonly name: string;
  readonly color: keyof Colors;
  readonly categories: ReadonlyArray<Category>;
  /** Whether its categories are unrelated, so what one pays doesn't lower another. */
  readonly apart?: true;
}> = [
  { name: "Contributi", color: "social", categories: ["social"] },
  { name: "Fondo pensione", color: "fund", categories: ["fund"] },
  { name: "IRPEF", color: "irpef", categories: ["irpef", "yearEnd"] },
  { name: "Addizionali", color: "local", categories: ["local"] },
  { name: "730", color: "tax730", categories: ["tax730"] },
  {
    name: "Restituzioni, altro",
    color: "one",
    categories: ["bonus", "expenses", "tfr", "recovery", "other"],
    apart: true,
  },
];

/** How much a part of the stack takes from a payslip. */
export const takenBy = (slip: Payslip, { apart, categories }: (typeof STACK)[number]) =>
  sum(
    (apart ? categories.map((category) => [category]) : [categories]).map((together) =>
      Math.max(0, -total(slip, ...together)),
    ),
  );

/** The deductions these payslips have, as they call them. */
export const stackOf = (payslips: ReadonlyArray<Payslip>) => {
  const names = { ...wordsOf(payslips)?.short, fund: fundTitle(fundOf(payslips)) };
  return STACK.filter((part) => payslips.some((slip) => takenBy(slip, part) > 0)).map((part) => ({
    ...part,
    name: part.categories.map((category) => names[category]).find(Boolean) ?? part.name,
  }));
};

/** The color a group has in the overview. Some have none, such as the pay. */
export const groupColor = (theme: Theme, category: string): Color | undefined => {
  // What the employer adds also ends up in the pension fund.
  const known = category === "memoEmployer" || category === "memoTfr" ? "fund" : category;
  const color =
    known === "net"
      ? "net"
      : STACK.find((part) => part.categories.some((own) => own === known))?.color;
  return color && theme[color];
};

/** A group's dot, empty when the group has no color. */
export const groupDot = (h: H, theme: Theme, category: string) => {
  const color = groupColor(theme, category);
  return color === undefined
    ? h.div.style({
        size: 8,
        rounded_full: true,
        border: 1,
        border_color: theme.muted,
        flex_none: true,
      })
    : swatch(h, color);
};

/** `71%` */
const whole = (value: number) => `${number(value, 0)}%`;

/** Everything a payslip's column is made of: the net and what is taken. */
export const wholeOf = (slip: Payslip) =>
  sum([Math.max(0, netOf(slip)), ...STACK.map((part) => takenBy(slip, part))]);

/** Amounts as shares of what the payslips are made of, in percent: each month's, or of
 * everything so far. */
export const inShares = (points: ReadonlyArray<Point>, pace: Pace): ReadonlyArray<Point> => {
  let sofar = 0;
  return points.map((point) => {
    const all = sum(point.month.payslips.map(wholeOf));
    sofar = pace === "total" ? sum([sofar, all]) : all;
    return { ...point, value: sofar > 0 ? round((point.value / sofar) * 100) : 0 };
  });
};

/** The net and every deduction, stacked per month: in euros, or as shares of the month. */
export const monthly = (
  h: H,
  theme: Theme,
  payslips: ReadonlyArray<Payslip>,
  selected: string | null,
  choose?: (key: string) => Message,
  more: {
    readonly unit?: Unit;
    readonly marks?: ReadonlyMap<string, Callout>;
    readonly legend?: false;
  } = {},
) => {
  const stack = stackOf(payslips);
  const shares = more.unit === "share";
  const every = monthsOf(payslips);
  const months = every.map((month): Column => {
    // A month's payslips are added up: the chart is about time.
    const of = (value: (slip: Payslip) => number) => sum(month.payslips.map(value));
    const net = of(netOf);
    const taken = stack
      .map((part) => ({
        ...part,
        value: of((slip) => takenBy(slip, part)),
      }))
      .filter((part) => part.value > 0);
    const all = of(wholeOf);
    const share = (value: number) => (all > 0 ? (value / all) * 100 : 0);
    const drawn = (value: number) => (shares ? share(value) : value);
    const written = (value: number) =>
      shares ? `${number(share(value), 1)}% · ${euro(value)}` : euro(value);
    const mark = more.marks?.get(month.key);
    return {
      month,
      parts: [
        {
          value: drawn(net),
          color: theme.net,
          // More columns are too narrow for a number, which would be cut short.
          ...(every.length <= 12 && { text: shares ? whole(share(net)) : number(net, 0) }),
        },
        ...taken.map((part) => ({ value: drawn(part.value), color: theme[part.color] })),
      ],
      details: [
        { name: "Netto", value: written(net), color: theme.net },
        // Whose it is, when the month has more than one payslip.
        ...(month.payslips.length > 1
          ? month.payslips.map((slip) => ({
              name: `di cui ${slip.tag ?? slip.key}`,
              value: euro(netOf(slip)),
            }))
          : []),
        ...taken.map((part) => ({
          name: part.name,
          value: written(part.value),
          color: theme[part.color],
        })),
        {
          name: "Totale",
          value: euro(sum([net, ...taken.map((part) => part.value)])),
          strong: true,
        },
      ],
      ...(mark !== undefined && { mark }),
    };
  });
  const legend = [{ name: "Netto", color: "net" as const }, ...stack].map(({ color, name }) =>
    h.row.key(name).style({ gap: 6 }).children(swatch(h, theme[color]), name),
  );
  return h.column.style({ gap: 12 }).children(
    more.legend !== false &&
      h.row
        .style({ flex_wrap: true, gap_x: 16, gap_y: 4, ...small, text_color: theme.muted })
        .children(legend),
    columns(h, theme, months, {
      height: 280,
      format: shares ? whole : euroRounded,
      // Every column is all of its month.
      ...(shares && { top: 100 }),
      selected,
      ...(choose && { choose }),
    }),
  );
};

/** The height of everything that comes in, and the least a name needs. */
const WHOLE = 230;
const SLOT = 38;
const BETWEEN = 8;
const NODE = 10;
/** Room for the name of the node in the middle. */
const ABOVE = 26;

export interface FlowNode {
  readonly name: string;
  readonly category: string;
  readonly amount: number;
  readonly note: string;
  /** How many of the payslip's lines it adds up. */
  readonly count: number;
  /** Its bar, and the place its name gets, from the top. */
  readonly top: number;
  readonly size: number;
  readonly slot: { readonly top: number; readonly height: number };
  /** Where its band starts on the node in the middle. */
  readonly joins: number;
}

type FlowPart = Pick<FlowNode, "name" | "category" | "amount" | "note" | "count">;

/** Where everything goes in the diagram of what comes in and where it ends up. */
export const flowLayout = ({ added, start, taken }: Brief) => {
  const net = round(start + sum(taken.map((line) => line.amount)));
  const sizeOf = (amount: number) => (start > 0 ? (amount / start) * WHOLE : 0);
  const incoming: ReadonlyArray<FlowPart> = added;
  const outgoing: ReadonlyArray<FlowPart> = [
    { name: "Netto", category: "net", amount: net, note: "Quello che ti arriva.", count: 0 },
    ...taken.map((line) => ({ ...line, amount: -line.amount })),
  ].filter((part) => part.amount > 0);

  const slotOf = (part: FlowPart) => Math.max(SLOT, sizeOf(part.amount));
  const heightOf = (parts: ReadonlyArray<FlowPart>) =>
    parts.reduce((height, part) => height + slotOf(part), BETWEEN * Math.max(0, parts.length - 1));
  const height = Math.max(WHOLE + 2 * ABOVE, heightOf(incoming), heightOf(outgoing));
  const middle = (height - WHOLE) / 2;

  const place = (parts: ReadonlyArray<FlowPart>): ReadonlyArray<FlowNode> => {
    let top = (height - heightOf(parts)) / 2;
    let joins = middle;
    return parts.map((part) => {
      const { amount } = part;
      const size = sizeOf(amount);
      const slot = { top, height: Math.max(SLOT, size) };
      const node = {
        ...part,
        size,
        slot,
        joins,
        top: top + (slot.height - size) / 2,
      };
      top += slot.height + BETWEEN;
      joins += size;
      return node;
    });
  };
  return { height, middle, incoming: place(incoming), outgoing: place(outgoing) };
};

/** A Sankey diagram: what comes in on the left, and where all of it goes. `rows` names the
 * count of the lines that a part adds up. */
export const flow = (h: H, theme: Theme, brief: Brief, rows = "Righe in busta paga") => {
  const { height, incoming, middle, outgoing } = flowLayout(brief);
  const colorOf = (node: FlowNode) => groupColor(theme, node.category) ?? theme.one;
  // With refunds or a bonus, it's more than the gross salary.
  const gross = brief.added.every(({ category }) => category === "pay" || category === "holiday");

  const bars = (nodes: ReadonlyArray<FlowNode>) =>
    h.div.style({ relative: true, w: NODE, h: height, flex_none: true }).children(
      nodes.map((node) =>
        h.div.key(node.name).style({
          absolute: true,
          left: 0,
          right: 0,
          top: node.top,
          h: Math.max(2, node.size),
          rounded: 3,
          bg: colorOf(node),
        }),
      ),
    );
  const explained = (node: FlowNode) =>
    hint(
      h,
      node.name,
      // One line is no news, and a forecast has nothing else.
      node.count > 1 ? [{ name: rows, value: String(node.count) }] : [],
      node.note,
    );
  const names = (nodes: ReadonlyArray<FlowNode>, end: boolean) =>
    h.div.style({ relative: true, w: end ? 212 : 132, h: height, flex_none: true }).children(
      nodes.map((node) => {
        const strong = node.category === "net";
        // Nothing coming in has no shares: a forecast for no salary still has what is taken.
        const share =
          brief.start > 0 ? `${number((node.amount / brief.start) * 100, 1)}%` : undefined;
        return h.column
          .key(node.name)
          .label(
            `${node.name}: ${[euro(node.amount), share].filter(Boolean).join(", ")}. ${node.note}`,
          )
          .style({
            absolute: true,
            left: 0,
            right: 0,
            top: node.slot.top,
            h: node.slot.height,
            justify_center: true,
            whitespace_nowrap: true,
            ...(!end && { items_end: true }),
          })
          .children(
            h.div
              .style({ text_size: 13, line_height: "18px", font_semibold: strong })
              .children(node.name),
            h.row
              .style({ gap: 6, ...small, text_color: theme.muted })
              .children(
                h.div
                  .style(strong ? { font_semibold: true, text_color: theme.ink } : {})
                  .children(euro(node.amount)),
                end && share !== undefined && share,
              ),
            explained(node),
          );
      }),
    );
  const bands = (nodes: ReadonlyArray<FlowNode>, end: boolean) =>
    h.div.style({ relative: true, flex_1: true, min_w: 0, h: height }).children(
      h
        .el("ribbons")
        .prop(
          "ribbons",
          nodes.map((node) => ({
            from: end ? node.joins : node.top,
            to: end ? node.top : node.joins,
            size: node.size,
            start: end ? theme.one : colorOf(node),
            end: end ? colorOf(node) : theme.one,
          })),
        )
        .prop("style", { absolute: true, top: 0, bottom: 0, left: 0, right: 0 }),
      // The half beside the names, where the bands are apart.
      ...nodes.map((node) =>
        h.div
          .key(node.name)
          .style({
            absolute: true,
            top: node.slot.top,
            h: node.slot.height,
            w: "50%",
            ...(end ? { right: 0 } : { left: 0 }),
          })
          .children(explained(node)),
      ),
    );

  return h.div.style({ flex: true, gap: 12 }).children(
    names(incoming, false),
    h.div.style({ flex: true, flex_1: true, min_w: 0 }).children(
      bars(incoming),
      bands(incoming, false),
      h.div.style({ relative: true, w: NODE, h: height, flex_none: true }).children(
        h.row
          .style({
            absolute: true,
            top: middle - ABOVE,
            left: -95,
            w: 200,
            gap: 6,
            justify_center: true,
            whitespace_nowrap: true,
            text_size: 13,
            line_height: "18px",
          })
          .children(
            h.div.style({ font_semibold: true }).children(gross ? "Lordo" : "Entra"),
            h.div.style({ text_color: theme.muted }).children(euro(brief.start)),
          ),
        h.div.style({
          absolute: true,
          left: 0,
          right: 0,
          top: middle,
          h: WHOLE,
          rounded: 3,
          bg: theme.one,
        }),
      ),
      bands(outgoing, true),
      bars(outgoing),
    ),
    names(outgoing, true),
  );
};

/** The steps from one month's net to another's. */
export const waterfall = (
  h: H,
  theme: Theme,
  comparison: Comparison,
  from: Payslip,
  to: Payslip,
) => {
  const steps: Array<Change & { readonly start: number; readonly end: number }> = [];
  let at = comparison.netBefore;
  for (const change of comparison.changes) {
    if (change.effect === 0) continue;
    const end = round(at + change.effect);
    steps.push({ ...change, start: at, end });
    at = end;
  }
  const levels = [comparison.netBefore, comparison.netAfter, ...steps.map((step) => step.end)];
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  const margin = (high - low || 100) * 0.04;
  const x = (value: number) => (value - low + margin) / (high - low + 2 * margin);

  // The year is only worth its room when it differs.
  const netName = (slip: Payslip) =>
    `Netto di ${from.year === to.year ? monthOnly(slip) : monthName(slip)}`;
  // A payslip that shares its month is told by its employer, whose name can be long. The
  // names get the room that the longer of the two needs, as far as its letters tell.
  const names = Math.min(
    340,
    Math.max(232, Math.ceil(Math.max(netName(from).length, netName(to).length) * 6.8) + 16),
  );

  const row = (
    category: string,
    label: string,
    amount: string,
    color: Color,
    strong: boolean,
    mark: Mark,
    details: ReadonlyArray<Detail>,
    key = label,
  ) =>
    h.row
      .key(key)
      .style({ h: 32, gap: 16, relative: true })
      .children(
        h.row
          .style({ w: names, gap: 8, flex_none: true, ...(strong && { font_semibold: true }) })
          .children(
            groupDot(h, theme, category),
            h.div.style({ flex_1: true, min_w: 0, truncate: true }).children(label),
          ),
        h.div.style({ flex_1: true, h_full: true, relative: true }).children(
          h.div.style({
            absolute: true,
            left: percent(mark.left),
            w: percent(mark.width),
            min_w: strong ? 12 : 2,
            top: strong ? 10 : 11,
            h: strong ? 12 : 10,
            rounded: strong ? 6 : 3,
            bg: color,
            ...(strong && { ml: -6 }),
          }),
        ),
        h.row
          .style({
            w: 92,
            flex_none: true,
            justify_end: true,
            whitespace_nowrap: true,
            ...(strong && { font_semibold: true }),
            text_color: strong ? theme.ink : color,
          })
          .children(amount),
        hint(h, label, details),
      );
  const end = (slip: Payslip, net: number, key: string) =>
    row(
      "net",
      netName(slip),
      euro(net),
      theme.net,
      true,
      { left: x(net), width: 0 },
      [{ name: "Netto", value: euro(net), color: theme.net }],
      key,
    );

  return h.column.style({ text_size: 13 }).children(
    end(from, comparison.netBefore, "from"),
    ...steps.map((step) =>
      row(
        step.category,
        step.label,
        euroSigned(step.effect),
        toneOf(theme, step.effect),
        false,
        {
          left: x(Math.min(step.start, step.end)),
          width: x(Math.max(step.start, step.end)) - x(Math.min(step.start, step.end)),
        },
        [
          { name: monthTitle(from), value: euro(step.before) },
          { name: monthTitle(to), value: euro(step.after) },
          {
            name: "Effetto sul netto",
            value: euroSigned(step.effect),
            color: toneOf(theme, step.effect),
            strong: true,
          },
        ],
      ),
    ),
    end(to, comparison.netAfter, "to"),
  );
};

interface Mark {
  readonly left: number;
  readonly width: number;
}
