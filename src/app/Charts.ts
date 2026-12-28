import {
  type Change,
  type Comparison,
  netOf,
  type Pace,
  type Point,
  total,
} from "../domain/Analysis.ts";
import {
  euro,
  euroRounded,
  euroSigned,
  monthName,
  monthShort,
  monthTitle,
  number,
} from "../domain/Format.ts";
import type { Brief } from "../domain/Brief.ts";
import { type Category, type Payslip, round, sum } from "../domain/Payslip.ts";
import { Message } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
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
  readonly slip: Payslip;
  /** Stacked from the bottom. */
  readonly parts: ReadonlyArray<Part>;
  readonly details: ReadonlyArray<Detail>;
  /** Text above the point of a line. */
  readonly label?: string;
}

interface Options {
  readonly height: number;
  readonly format: (value: number) => string;
  readonly limit?: { readonly value: number; readonly text: string };
  readonly selected?: string | null;
  /** How many month names fit side by side. */
  readonly names?: number;
  /** Draws a filled line of this color instead of columns. */
  readonly line?: Color;
  /** What clicking a month does, instead of opening it. */
  readonly choose?: (key: string) => Message;
}

const percent = (ratio: number) => `${ratio * 100}%` as const;

/** Covers the element it's in, and shows the details when hovered. */
const hint = (h: H, title: string, details: ReadonlyArray<Detail>) =>
  h
    .el("hint")
    .prop("title", title)
    .prop("rows", details)
    .prop("style", { absolute: true, top: 0, bottom: 0, left: 0, right: 0 });

const spoken = (title: string, details: ReadonlyArray<Detail>) =>
  [title, ...details.map(({ name, value }) => `${name}: ${value}`)].join("\n");

/** Columns or a line, with one value per month, over a zero-based scale. */
export const columns = (h: H, theme: Theme, months: ReadonlyArray<Column>, options: Options) => {
  const heights = months.map((month) => sum(month.parts.map((part) => part.value)));
  const scale = ticks(Math.max(...heights, options.limit?.value ?? 0));
  const max = scale.at(-1) ?? 1;
  const step = namesEvery(months.length, options.names);
  const named = ({ slip }: Column) => (slip.month - 1) % step === 0;
  const first = months.findIndex(named);

  const choose = options.choose ?? ((key) => Message.ChoseMonth({ key }));

  const bars = months.map(({ details, parts, slip }, i) =>
    h.div
      .key(slip.key)
      .label(spoken(monthTitle(slip), details))
      .on("click", choose(slip.key))
      .hover({ bg: theme.hover })
      .style({
        flex_1: true,
        h_full: true,
        min_w: 0,
        relative: true,
        cursor: "pointer",
        ...(slip.key === options.selected && { bg: theme.hover, rounded: 4 }),
      })
      .children(
        options.line === undefined &&
          h.column
            .style({
              absolute: true,
              bottom: 0,
              left: "14%",
              right: "14%",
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
        hint(h, monthTitle(slip), details),
      ),
  );

  const plot = { absolute: true, left: AXIS, right: 0, top: 0, bottom: 0 } as const;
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
      ...months.flatMap(({ label, slip }, i) => {
        if (label === undefined) return [];
        const bottom = percent((heights[i] ?? 0) / max);
        const across = (columns: number) => percent(columns / months.length);
        return [
          h.div.key(`dot-${slip.key}`).style({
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
            .key(`label-${slip.key}`)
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
    const { slip } = column;
    const current = slip.key === options.selected;
    return h.column
      .key(slip.key)
      .style({ flex_1: true, min_w: 0, items_center: true, whitespace_nowrap: true })
      .children(
        h.div
          .style({
            text_color: current ? theme.ink : theme.muted,
            ...(current && { font_bold: true }),
          })
          .children(named(column) ? monthShort(slip) : ""),
        h.div
          .style({ font_semibold: true })
          .children(i === first || slip.month === 1 ? String(slip.year) : ""),
      );
  });

  const { limit } = options;
  return h.column.style({ gap: 8, pt: 8 }).children(
    h.div.style({ relative: true, h: options.height }).children(
      ...gridlines(h, theme, scale, options.format),
      h.div.style({ ...plot, flex: true }).children(bars),
      ...(options.line === undefined ? [] : line(options.line)),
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

/** One amount over time, as a line: by month, by year, or added up. */
export const timeline = (
  h: H,
  theme: Theme,
  points: ReadonlyArray<Point>,
  options: { readonly name: string; readonly color: Color; readonly pace: Pace },
) => {
  const { color, name, pace } = options;
  const values = points.map((point) => point.value);
  const scale = ticks(Math.max(0, ...values), Math.min(0, ...values));
  const low = scale[0] ?? 0;
  const high = scale.at(-1) ?? 1;
  const up = (value: number) => (value - low) / (high - low);
  const across = (count: number) => percent(count / points.length);
  const plot = { absolute: true, left: AXIS, right: 0, top: 0, bottom: 0 } as const;

  // Every year has its amount written; of many months, the highest and the last.
  const end = points.length - 1;
  const highest = values.indexOf(Math.max(...values));
  const labelled = (i: number) =>
    pace === "year" || i === end || (pace === "month" && i === highest && end - i > 4);
  const step = namesEvery(points.length);

  const columnOf = ({ months, slip, value }: Point) => {
    const title = pace === "year" ? String(slip.year) : monthTitle(slip);
    const details: ReadonlyArray<Detail> = [
      { name: pace === "total" ? `${name} fin qui` : name, value: euro(value), color },
      ...(pace === "month"
        ? []
        : [
            { name: "In media al mese", value: euro(value / months) },
            { name: "Buste paga", value: String(months) },
          ]),
    ];
    const column = h.div
      .key(slip.key)
      .label(spoken(title, details))
      .hover({ bg: theme.hover })
      .style({ flex_1: true, h_full: true, min_w: 0, relative: true })
      .children(hint(h, title, details));
    return pace === "year"
      ? column
      : column.on("click", Message.ChoseMonth({ key: slip.key })).style({ cursor: "pointer" });
  };

  const marks = points.flatMap(({ slip, value }, i) => {
    if (!labelled(i)) return [];
    const bottom = percent(up(value));
    return [
      h.div.key(`dot-${slip.key}`).style({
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
        .key(`label-${slip.key}`)
        .style({
          absolute: true,
          // The last of many ends at the edge instead of running over it.
          ...(i === end && points.length > 8
            ? { right: 0 }
            : { left: across(i + 0.5), ml: -60, w: 120, justify_center: true }),
          bottom,
          mb: 8,
          text_size: 12,
          line_height: "15px",
          font_semibold: true,
          whitespace_nowrap: true,
        })
        .children(euroRounded(value)),
    ];
  });

  const names = points.map(({ months, slip }, i) => {
    const [top, under] =
      pace === "year"
        ? [String(slip.year), months < 12 ? `${months} mesi` : ""]
        : [
            (slip.month - 1) % step === 0 ? monthShort(slip) : "",
            i === 0 || slip.month === 1 ? String(slip.year) : "",
          ];
    const strong = { font_semibold: true, text_color: theme.ink } as const;
    return h.column
      .key(slip.key)
      .style({
        flex_1: true,
        min_w: 0,
        items_center: true,
        whitespace_nowrap: true,
        text_color: theme.muted,
      })
      .children(
        h.div.style(pace === "year" ? strong : {}).children(top),
        h.div.style(pace === "year" ? {} : strong).children(under),
      );
  });

  return h.column
    .style({ gap: 8, pt: 8 })
    .children(
      h.div
        .style({ relative: true, h: 240 })
        .children(
          ...gridlines(h, theme, scale, euroRounded),
          h.div.style({ ...plot, flex: true }).children(points.map(columnOf)),
          h
            .el("area")
            .prop("values", values.map(up))
            .prop("base", up(0))
            .prop("color", color)
            .prop("style", plot),
          h.div.style(plot).children(...marks),
        ),
      h.div.style({ flex: true, pl: AXIS, text_size: 11, line_height: "15px" }).children(names),
    );
};

const STACK: ReadonlyArray<{
  readonly name: string;
  readonly color: keyof Theme;
  readonly categories: ReadonlyArray<Category>;
}> = [
  { name: "Contributi", color: "social", categories: ["social"] },
  { name: "Fon.Te.", color: "fonte", categories: ["fonte"] },
  { name: "IRPEF", color: "irpef", categories: ["irpef", "yearEnd"] },
  { name: "Addizionali", color: "local", categories: ["local"] },
  { name: "730", color: "tax730", categories: ["tax730"] },
  { name: "Restituzione bonus, altro", color: "one", categories: ["bonus", "other"] },
];

/** The color a group has in the overview. Some have none, such as the pay. */
export const groupColor = (theme: Theme, category: string): Color | undefined => {
  // What the employer adds also ends up in Fon.Te.
  const known = category === "memoEmployer" || category === "memoTfr" ? "fonte" : category;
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

/** The net and every deduction, stacked per month. */
export const monthly = (
  h: H,
  theme: Theme,
  payslips: ReadonlyArray<Payslip>,
  selected: string | null,
  choose?: (key: string) => Message,
) => {
  const months = payslips.map((slip): Column => {
    const net = netOf(slip);
    const taken = STACK.map((part) => ({
      ...part,
      value: Math.max(0, -total(slip, ...part.categories)),
    })).filter((part) => part.value > 0);
    return {
      slip,
      parts: [
        {
          value: net,
          color: theme.net,
          // More columns are too narrow for a number, which would be cut short.
          ...(payslips.length <= 12 && { text: number(net, 0) }),
        },
        ...taken.map((part) => ({ value: part.value, color: theme[part.color] })),
      ],
      details: [
        { name: "Netto", value: euro(net), color: theme.net },
        ...taken.map((part) => ({
          name: part.name,
          value: euro(part.value),
          color: theme[part.color],
        })),
        {
          name: "Totale",
          value: euro(sum([net, ...taken.map((part) => part.value)])),
          strong: true,
        },
      ],
    };
  });
  const legend = [{ name: "Netto", color: "net" as const }, ...STACK].map(({ color, name }) =>
    h.row.key(name).style({ gap: 6 }).children(swatch(h, theme[color]), name),
  );
  return h.column.style({ gap: 12 }).children(
    h.row
      .style({ flex_wrap: true, gap_x: 16, gap_y: 4, ...small, text_color: theme.muted })
      .children(legend),
    columns(h, theme, months, {
      height: 280,
      format: euroRounded,
      selected,
      ...(choose && { choose }),
    }),
  );
};

const STEP = 44;
const NAME = 216;
const AMOUNT = 92;
const SHARE = 56;

/** From everything earned to the net, narrowing with each deduction. */
export const funnel = (h: H, theme: Theme, brief: Brief) => {
  const { added, net, start, taken } = brief;
  const wide = (value: number) => (start > 0 ? Math.max(0, value) / start : 0);
  const share = (value: number) => `${number(wide(value) * 100, 1)}%`;
  let left = start;
  const steps = taken.map((line) => {
    const from = left;
    left = round(left + line.amount);
    return { ...line, from, to: left, color: groupColor(theme, line.category) ?? theme.one };
  });

  const row = (
    name: string,
    category: string,
    amount: string,
    part: string,
    details: ReadonlyArray<Detail>,
    strong = false,
  ) =>
    h.row
      .key(name)
      .label(spoken(name, details))
      .style({ h: STEP, relative: true, ...(strong && { font_semibold: true }) })
      .children(
        h.row
          .style({ w: NAME, gap: 8, flex_none: true })
          .children(
            groupDot(h, theme, category),
            h.div.style({ flex_1: true, min_w: 0, truncate: true }).children(name),
          ),
        h.div.style({ flex_1: true }),
        h.row
          .style({ w: AMOUNT, flex_none: true, justify_end: true, whitespace_nowrap: true })
          .children(amount),
        h.row
          .style({
            w: SHARE,
            flex_none: true,
            justify_end: true,
            ...small,
            text_color: theme.muted,
          })
          .children(part),
        hint(h, name, details),
      );

  // With refunds or a bonus on top, it's more than the gross salary.
  const gross = added.every(({ category }) => category === "pay" || category === "holiday");
  return h.div.style({ relative: true, text_size: 13 }).children(
    h
      .el("funnel")
      .prop("steps", [
        { from: 1, to: 1 },
        ...steps.map(({ color, from, to }) => ({ from: wide(from), to: wide(to), color })),
        { from: wide(left), to: wide(left) },
      ])
      .prop("color", theme.net)
      .prop("style", {
        absolute: true,
        top: 0,
        bottom: 0,
        left: NAME + 16,
        right: AMOUNT + SHARE + 16,
      }),
    row(
      gross ? "Lordo" : "Tutto quello che entra",
      "pay",
      euro(start),
      "100%",
      added.map((line) => ({ name: line.name, value: euro(line.amount) })),
      true,
    ),
    ...steps.map((step) =>
      row(step.name, step.category, euro(step.amount), share(-step.amount), [
        { name: "Prima", value: euro(step.from) },
        { name: step.name, value: euro(step.amount), color: step.color },
        { name: "Resta", value: euro(step.to), strong: true },
      ]),
    ),
    row(
      "Netto",
      "net",
      euro(net),
      share(net),
      [{ name: "In tasca", value: euro(net), color: theme.net }],
      true,
    ),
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

  const row = (
    category: string,
    label: string,
    amount: string,
    color: Color,
    strong: boolean,
    mark: Mark,
    details: ReadonlyArray<Detail>,
  ) =>
    h.row
      .key(label)
      .style({ h: 32, gap: 16, relative: true })
      .children(
        h.row
          .style({ w: 232, gap: 8, flex_none: true, ...(strong && { font_semibold: true }) })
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
            top: strong ? 10 : 8,
            h: strong ? 12 : 16,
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
  const end = (slip: Payslip, net: number) =>
    row(
      "net",
      `Netto di ${monthName(slip)}`,
      euro(net),
      theme.net,
      true,
      { left: x(net), width: 0 },
      [{ name: "Netto", value: euro(net), color: theme.net }],
    );

  return h.column.style({ text_size: 13 }).children(
    end(from, comparison.netBefore),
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
    end(to, comparison.netAfter),
  );
};

interface Mark {
  readonly left: number;
  readonly width: number;
}
