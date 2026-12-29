import { monthsOf, netOf, yearsOf } from "../domain/Analysis.ts";
import { euroRounded, monthOnly } from "../domain/Format.ts";
import { type Payslip, sum } from "../domain/Payslip.ts";
import { checkCount } from "./Checks.ts";
import { Message, type Model } from "./Model.ts";
import * as State from "./State.ts";
import { hasButtonsInside, words } from "./System.ts";
import type { Theme } from "./Theme.ts";
import { button, type H, icon, small } from "./Widgets.ts";
import { capital, HEADER, titlebar } from "./Header.ts";

/** Where the window's own buttons go, from its corner: as far from the left as from the top. */
const BUTTONS = [19, 19] as const;

/** The keys that do the same. */
const keys = (h: H, theme: Theme, text: string) =>
  h.row
    .style({
      h: 18,
      px: 5,
      flex_none: true,
      rounded: 4,
      bg: theme.hover,
      text_size: 11,
      line_height: "14px",
      text_color: theme.muted,
    })
    .children(text);

/** The pages and the payslips, by year. PDFs can be dropped on it. */
export const sidebar = (h: H, theme: Theme, model: Model) => {
  const row = (
    key: string,
    name: string,
    selected: boolean,
    message: Message,
    options: {
      readonly glyph?: string;
      readonly value?: string;
      readonly shortcut?: string;
      readonly warning?: string;
      /** The month that a payslip is under, when the month has more than one. The row is
       * then further in and quieter, and its name is an employer's, which can be long. */
      readonly under?: string;
    } = {},
  ) => {
    const { glyph, shortcut, under, value = "", warning } = options;
    const made = h.button
      .key(key)
      .label([under, name, warning ?? value].filter(Boolean).join(", "))
      .on("click", message)
      .hover({ bg: selected ? theme.selected : theme.hover })
      .style({
        flex: true,
        flex_none: true,
        items_center: true,
        justify_between: true,
        gap: 9,
        h: 28,
        pl: glyph !== undefined ? 10 : under === undefined ? 34 : 46,
        pr: 10,
        rounded: 6,
        text_size: 13,
        line_height: "18px",
        ...(under !== undefined && !selected && { text_color: theme.muted }),
        ...(selected && { bg: theme.selected, font_medium: true }),
      })
      .children(
        glyph !== undefined && icon(h, glyph, selected ? theme.ink : theme.muted),
        h.row
          .style({ flex_1: true, min_w: 0 })
          .children(h.div.style({ min_w: 0, truncate: true }).children(name)),
        warning !== undefined && icon(h, "triangle-alert", theme.down),
        value !== "" &&
          h.div.style({ ...small, flex_none: true, text_color: theme.muted }).children(value),
        shortcut !== undefined && keys(h, theme, shortcut),
      );
    // What is wrong comes first. Else a name that may be cut is there in full.
    const tip = warning ?? (under === undefined ? undefined : name);
    return tip === undefined ? made : made.tooltip(tip);
  };
  const toCheck = State.toCheck(model).rows.length;
  const page = (
    view: "overview" | "forecast" | "lines" | "settings",
    name: string,
    glyph: string,
  ) =>
    row(view, name, model.view === view, Message.ChoseView({ view }), {
      glyph,
      ...(view === "overview" &&
        toCheck > 0 && {
          value: `${toCheck}`,
          warning: checkCount(toCheck),
        }),
    });
  const shown = State.isMonthly(model.view) ? model.month : null;
  const recap = model.view === "year" ? State.shownYear(model) : undefined;
  const hides = model.hideAmounts ? "Mostra gli importi" : "Nascondi gli importi";

  const nameOf = (slip: Payslip) => capital(monthOnly({ year: slip.year, month: slip.month }));
  /** A payslip. One that shares its month is under the month's row, by its employer. */
  const month = (slip: Payslip, shares: boolean) =>
    row(
      slip.key,
      shares ? (slip.tag ?? nameOf(slip)) : nameOf(slip),
      slip.key === shown,
      Message.ChoseMonth({ key: slip.key }),
      {
        value: euroRounded(netOf(slip)),
        ...(shares && { under: nameOf(slip) }),
        ...(!slip.reconciles && { warning: "Le voci non tornano con il netto" }),
      },
    );
  /** A row of the list, and what it is called to find it. */
  const listed = <Element>(key: string, element: Element) => ({ key, element });
  /** A month's rows, the latest payslip first. Two employers in a month: the month once,
   * with what they add up to, and each of them under it. The month opens the latest. */
  const monthRows = (key: string, slips: ReadonlyArray<Payslip>) => {
    const [latest] = slips;
    if (latest === undefined) return [];
    if (slips.length === 1) return [listed(latest.key, month(latest, false))];
    const whole = row(
      `month-${key}`,
      nameOf(latest),
      false,
      Message.ChoseMonth({ key: latest.key }),
      { value: euroRounded(sum(slips.map(netOf))) },
    );
    return [
      listed(`month-${key}`, whole),
      ...slips.map((slip) => listed(slip.key, month(slip, true))),
    ];
  };
  /** A year that opens its page, and its months under it. */
  const year = (at: number) => {
    const slips = model.payslips.filter((slip) => slip.year === at).toReversed();
    const open = model.openYears.includes(at);
    const here = recap === at || (!open && slips.some((slip) => slip.key === shown));
    // One row to the eye: it lights up whole, and the arrow is a small button inside it.
    const header = h.row
      .key(`year-${at}`)
      .hover({ bg: recap === at ? theme.selected : theme.hover })
      .style({
        flex_none: true,
        mt: 14,
        h: 28,
        pl: 7,
        rounded: 6,
        ...(recap === at && { bg: theme.selected }),
      })
      .children(
        h.button
          .key("months")
          .label(`${at}, ${open ? "nascondi i mesi" : "mostra i mesi"}`)
          .on("click", Message.ToggledYear({ year: at }))
          .hover({ bg: theme.selected })
          .style({
            flex: true,
            flex_none: true,
            items_center: true,
            justify_center: true,
            size: 21,
            rounded: 5,
          })
          .children(icon(h, open ? "chevron-down" : "chevron-right", theme.muted)),
        h.button
          .key("page")
          .label(`Il ${at}, ${euroRounded(sum(slips.map(netOf)))} netti`)
          .on("click", Message.ChoseYear({ year: at }))
          .style({
            flex: true,
            flex_1: true,
            min_w: 0,
            items_center: true,
            justify_between: true,
            pl: 6,
            pr: 10,
            h: 28,
            ...small,
            text_color: theme.muted,
          })
          .children(
            h.div
              .style({ text_size: 13, font_medium: true, ...(here && { text_color: theme.ink }) })
              .children(String(at)),
            h.div.children(euroRounded(sum(slips.map(netOf)))),
          ),
      );
    return [
      listed(`year-${at}`, header),
      // They are the latest first already, and so are the payslips of each month.
      ...(open ? monthsOf(slips).flatMap(({ key, payslips }) => monthRows(key, payslips)) : []),
    ];
  };

  const rows = [
    listed("overview", page("overview", "Panoramica", "layout-dashboard")),
    listed("forecast", page("forecast", "Previsione", "trending-up")),
    listed("lines", page("lines", "Voci", "search")),
    ...yearsOf(model.payslips).toReversed().flatMap(year),
  ];
  // The row to keep in sight: the payslip on screen, or its year while its months are
  // hidden, or the page.
  const find = (key: string) => rows.findIndex((known) => known.key === key);
  const slip = model.payslips.find((known) => known.key === shown);
  const at =
    recap !== undefined
      ? find(`year-${recap}`)
      : slip === undefined
        ? find(model.view)
        : Math.max(find(slip.key), find(`year-${slip.year}`));
  // The pages are the first rows, and are seen together: any of them is the top of the
  // list, or going to "Previsione" from a month far down would leave "Panoramica" just
  // out of sight.
  const pages = rows.findIndex((known) => known.key.startsWith("year-"));
  const top = pages < 0 ? rows.length : pages;

  return h
    .el("dropzone")
    .prop("title", "Rilascia qui i PDF")
    .prop("note", "Ogni busta paga va da sola nel suo mese, e una CU nel suo anno")
    .prop("accent", theme.net)
    .prop("background", theme.sidebar)
    .prop("muted", theme.muted)
    .prop("style", { w: 232, flex: true, flex_col: true, flex_none: true, h_full: true })
    .children(
      // Level with the title of the page.
      titlebar(h, { h: hasButtonsInside(model) ? HEADER + 12 : 12, flex_none: true }).prop(
        "buttons",
        BUTTONS,
      ),
      // Its rows are its own children, so that it can bring into sight the one that the
      // arrows, a chart or the command line choose.
      h
        .el("scroller")
        .key("mesi")
        .prop("shown", at < 0 ? null : { index: at < top ? 0 : at, key: rows[at]?.key })
        .prop("style", {
          flex: true,
          flex_col: true,
          flex_1: true,
          min_h: 0,
          px: 8,
          pb: 12,
          gap: 1,
        })
        .children(rows.map(({ element }) => element)),
      h.column.style({ px: 8, pt: 8, pb: 10, gap: 1, flex_none: true }).children(
        row("add", "Aggiungi PDF…", false, Message.RequestedFiles(), {
          glyph: "plus",
          shortcut: words(model).add,
        }),
        h.row.style({ gap: 2 }).children(
          h.column
            .style({ flex_1: true, min_w: 0 })
            .children(page("settings", "Impostazioni", "settings")),
          button(h, theme, hides, Message.ToggledAmounts(), { quiet: true })
            .tooltip(hides)
            .style({ w: 32, px: 0, rounded: 6, ...(model.hideAmounts && { bg: theme.selected }) })
            .children(icon(h, model.hideAmounts ? "eye-off" : "eye", theme.muted)),
        ),
      ),
    );
};
