import { categoriesOf, causeOf, compare, netOf } from "../domain/Analysis.ts";
import { Schema } from "effect";
import { euro, euroRounded, euroSigned, hidden, monthTitle, percent } from "../domain/Format.ts";
import { against, SMALL } from "../domain/Foreseen.ts";
import { toFund } from "../domain/Funds.ts";
import { type Item, type Payslip, sum } from "../domain/Payslip.ts";
import { groupColor, groupDot, waterfall } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import { receive } from "./Receive.ts";
import { compared, indexOf, MAX_SCALE, MIN_SCALE, yearAgo } from "./State.ts";
import { words } from "./System.ts";
import type { Theme } from "./Theme.ts";
import {
  button,
  card,
  cell,
  divider,
  type H,
  heading,
  icon,
  segments,
  small,
  space,
  toneOf,
} from "./Widgets.ts";

const COLUMN = 118;

const onScaled = receive(Schema.Number, (scale) => Message.Scaled({ scale }));
const onTurned = receive(Schema.Number, (page) => Message.ReachedPage({ page }));
const onPinched = receive(Schema.Number, (delta) => Message.Pinched({ delta }));

/** A line of a table: a name, three amounts, and the color of its group. */
const line = (
  h: H,
  theme: Theme,
  [name, ...amounts]: readonly [string, string, string, string],
  group?: string,
) =>
  h.row
    .style({ py: 8, border_t: 1, border_color: theme.line })
    .children(
      group === undefined
        ? cell(h, name)
        : h.row
            .style({ flex_1: true, min_w: 0, gap: 8 })
            .children(groupDot(h, theme, group), h.div.children(name)),
      ...amounts.map((amount) => cell(h, amount, COLUMN)),
    );

const titles = (h: H, theme: Theme, names: readonly [string, string, string, string]) =>
  line(h, theme, names).style({
    border_t: 0,
    pt: 0,
    font_medium: true,
    text_color: theme.muted,
  });

const lines = (h: H, theme: Theme, a: Payslip, b: Payslip) => {
  const { changes, effect } = compare(a, b);
  const amount = (slip: Payslip, category: string, label: string) => {
    const found = slip.items.filter((item) => item.category === category && item.label === label);
    return found.length === 0 ? "–" : euro(sum(found.map((item) => item.amount)));
  };
  return h.column.style({ text_size: 13 }).children(
    titles(h, theme, ["Voce", monthTitle(a), monthTitle(b), "Effetto sul netto"]),
    ...changes.flatMap((change) => {
      const labels = new Set(
        [...a.items, ...b.items]
          .filter((item) => item.category === change.category)
          .map((item) => item.label),
      );
      return [
        line(
          h,
          theme,
          [
            change.label,
            euro(change.before),
            euro(change.after),
            change.effect === 0 ? "–" : euroSigned(change.effect),
          ],
          change.category,
        ).style({ font_medium: true }),
        ...[...labels].map((label) =>
          line(h, theme, [
            label,
            amount(a, change.category, label),
            amount(b, change.category, label),
            "",
          ]).style({ border_t: 0, pt: 0, pb: 6, pl: 16, ...small, text_color: theme.muted }),
        ),
      ];
    }),
    line(h, theme, ["Netto", euro(netOf(a)), euro(netOf(b)), euroSigned(effect)], "net").style({
      font_semibold: true,
      pb: 0,
    }),
  );
};

/** A title over two nets, and how far apart they are. */
const passage = (h: H, theme: Theme, title: string, nets: string, effect: number | null) =>
  h.column
    .style({ gap: 3 })
    .children(
      h.div.style({ text_size: 15, line_height: "20px", font_semibold: true }).children(title),
      h.row
        .style({ gap: 6, text_size: 13, text_color: theme.muted })
        .children(
          nets,
          effect !== null &&
            h.div
              .style({ text_color: toneOf(theme, effect), font_semibold: true })
              .children(euroSigned(effect)),
        ),
    );

const reasons = (h: H, theme: Theme, texts: ReadonlyArray<string>) =>
  h.column
    .style({ gap: 6, pt: space.parts, border_t: 1, border_color: theme.line })
    .children(
      texts.map((text) =>
        h.div.key(text).style({ text_size: 13, line_height: "19px" }).children(text),
      ),
    );

/** What the payslip says against what the ones before it said to expect. */
const againstForecast = (h: H, theme: Theme, model: Model, slip: Payslip) => {
  const found = against(model.payslips, slip);
  if (found === undefined) return false;
  const { changes, effect, netAfter, netBefore, notes, rest } = found;
  const nets = `Previsto ${euro(netBefore)}, arrivato ${euro(netAfter)}`;
  if (changes.length === 0) {
    return card(h).children(
      passage(h, theme, "Come previsto", nets, effect === 0 ? null : effect),
      h.div
        .style({ text_size: 13, line_height: "19px" })
        .children(
          `Ogni voce è come ci si aspettava dalle buste paga precedenti, con meno di ${euroRounded(SMALL)} di differenza.`,
        ),
    );
  }
  return card(h).children(
    passage(h, theme, "Rispetto alla previsione", nets, effect),
    h.column.style({ text_size: 13 }).children(
      titles(h, theme, ["Voce", "Previsto", "In busta", "Differenza"]),
      ...changes.map((change) =>
        line(
          h,
          theme,
          [change.label, euro(change.before), euro(change.after), euroSigned(change.effect)],
          change.category,
        ),
      ),
      rest !== 0 &&
        line(h, theme, [
          `Differenze sotto i ${euroRounded(SMALL)}`,
          "",
          "",
          euroSigned(rest),
        ]).style({
          text_color: theme.muted,
        }),
      line(h, theme, ["Netto", euro(netBefore), euro(netAfter), euroSigned(effect)], "net").style({
        font_semibold: true,
        pb: 0,
      }),
    ),
    notes.length > 0 && reasons(h, theme, notes),
  );
};

export const changes = (h: H, theme: Theme, model: Model, slip: Payslip) => {
  const from = compared(model);
  if (from === undefined) {
    return card(h).children(
      heading(h, theme, "Prima busta paga", "Non c'è un mese precedente con cui confrontarla."),
    );
  }
  const comparison = compare(from, slip);
  // The chart has the amounts. Words are for what it can't show.
  const causes = comparison.changes.flatMap(({ category, effect, label }) => {
    const cause = Math.abs(effect) < 5 ? "" : causeOf(category, from, slip);
    return cause === "" ? [] : [`${label}. ${cause}`];
  });
  const last = yearAgo(model);
  const at = indexOf(model, from.key);
  const here = indexOf(model, slip.key);

  return h.column.style({ gap: space.cards, flex_none: true }).children(
    card(h).children(
      h.div.style({ flex: true, justify_between: true, items_start: true, gap: 16 }).children(
        passage(
          h,
          theme,
          "Perché è cambiato il netto?",
          `${euro(comparison.netBefore)} → ${euro(comparison.netAfter)}`,
          comparison.effect,
        ),
        h.row.style({ gap: 4, flex_none: true }).children(
          h.div.style({ ...small, text_color: theme.muted, pr: 4 }).children("Confronta con"),
          button(h, theme, "Mese prima", Message.SteppedComparison({ by: -1 }), {
            quiet: true,
            disabled: at <= 0,
          })
            .tooltip("Mese prima")
            .children(icon(h, "chevron-left", theme.ink)),
          h.row
            .style({ min_w: 112, justify_center: true, text_size: 13, font_medium: true })
            .children(monthTitle(from)),
          button(h, theme, "Mese dopo", Message.SteppedComparison({ by: 1 }), {
            quiet: true,
            disabled:
              at + 1 >= model.payslips.length ||
              (at + 1 === here && here + 1 >= model.payslips.length),
          })
            .tooltip("Mese dopo")
            .children(icon(h, "chevron-right", theme.ink)),
          last && divider(h, theme),
          last &&
            button(h, theme, "Un anno prima", Message.ComparedYearAgo(), {
              quiet: true,
              disabled: last.key === from.key,
            }).children("Un anno prima"),
        ),
      ),
      waterfall(h, theme, comparison, from, slip),
      causes.length > 0 && reasons(h, theme, causes),
    ),
    againstForecast(h, theme, model, slip),
    card(h).children(
      h.div
        .style({ flex: true, items_center: true, justify_between: true, gap: 16 })
        .children(
          heading(h, theme, "Tutte le voci delle due buste paga", ""),
          button(
            h,
            theme,
            model.allLines ? "Nascondi le voci" : "Mostra le voci",
            Message.ToggledLines(),
          ).children(model.allLines ? "Nascondi" : "Mostra"),
        ),
      model.allLines && lines(h, theme, from, slip),
    ),
  );
};

const memos = ({ fund }: Payslip) => {
  const to = toFund(fund?.name ?? null);
  return [
    ["memoEmployer", `Versato ${to} dall'azienda (non nel netto)`],
    ["memoTfr", `TFR ${to} (non nel netto)`],
  ] as const;
};

const itemList = (h: H, theme: Theme, model: Model, slip: Payslip) => {
  const row = (item: Item, index: number) => {
    const selected = model.item === index;
    return h.button
      .key(String(index))
      .label(`${item.label}, ${euro(item.amount)}`)
      .on("click", Message.ChoseItem({ index }))
      .hover({ bg: theme.hover })
      .style({
        flex: true,
        justify_between: true,
        gap: 12,
        px: 12,
        py: 5,
        rounded: 7,
        text_size: 13,
        line_height: "18px",
        ...(selected && { bg: theme.selected }),
      })
      .children(
        h.div.style({ min_w: 0, flex_1: true, truncate: true }).children(item.label),
        h.div
          .style({
            flex_none: true,
            whitespace_nowrap: true,
            // Most lines are deductions, so only what adds money stands out.
            text_color: item.amount > 0 ? theme.up : theme.ink,
          })
          .children(euro(item.amount)),
      );
  };
  // One list, each kind's name before its lines, so that it can bring into sight the line
  // that was chosen somewhere else, such as on "Voci".
  const kinds = [...categoriesOf([slip]), ...memos(slip)].flatMap(([category, name]) => {
    const items = slip.items.flatMap((item, index) => (item.category === category ? [index] : []));
    return items.length === 0 ? [] : [{ category, name }, ...items];
  });
  const at = model.item === null ? -1 : kinds.indexOf(model.item);
  return h
    .el("scroller")
    .key("voci")
    .prop("shown", at < 0 ? null : { index: at, key: `${slip.key} ${model.item}` })
    .prop("style", {
      w: 328,
      flex: true,
      flex_col: true,
      flex_none: true,
      h_full: true,
      px: space.page - 12,
      py: space.parts,
    })
    .children(
      ...kinds.map((kind, i) => {
        const item = typeof kind === "number" ? slip.items[kind] : undefined;
        if (typeof kind === "number") return item !== undefined && row(item, kind);
        return h.row
          .key(kind.category)
          .style({
            flex_none: true,
            px: 12,
            pb: 4,
            // The room between a kind and the one before it.
            mt: i === 0 ? 0 : space.parts,
            gap: 8,
            ...small,
            text_color: theme.muted,
            font_medium: true,
          })
          .children(
            groupDot(h, theme, kind.category),
            h.div.style({ flex_1: true, min_w: 0 }).children(kind.name),
          );
      }),
      h.row
        .style({
          mx: 12,
          mt: space.parts,
          pt: 12,
          border_t: 1,
          border_color: theme.line,
          justify_between: true,
          font_semibold: true,
          text_size: 14,
          flex_none: true,
        })
        .children(
          h.row.style({ gap: 8 }).children(groupDot(h, theme, "net"), h.div.children("Netto")),
          h.div.children(euro(netOf(slip))),
        ),
    );
};

export const pdf = (h: H, theme: Theme, model: Model, slip: Payslip) => {
  const { keys, reveal } = words(model);
  const item = model.item === null ? undefined : slip.items[model.item];
  // Named by payslip, so each one starts from its top.
  const pane = h
    .el("pdf")
    .key(slip.key)
    .attr("id", `pdf-${slip.key}`)
    .prop("path", slip.path)
    .prop("hash", slip.hash)
    .prop("pages", slip.pages)
    .prop("mark", item === undefined ? null : { page: item.page, y: item.y })
    .prop("accent", (item && groupColor(theme, item.category)) ?? theme.muted)
    .prop("jump", model.jump)
    .prop("fit", model.fit)
    .prop("scale", model.scale)
    .prop("style", {
      flex_1: true,
      min_h: 0,
      bg: theme.sidebar,
    })
    .on("scaled", onScaled)
    .on("turned", onTurned)
    .on("pinched", onPinched);

  const tool = (
    name: string,
    glyph: string,
    message: Message,
    options: { readonly tooltip?: string; readonly disabled?: boolean } = {},
  ) =>
    button(h, theme, name, message, { quiet: true, disabled: options.disabled ?? false })
      .tooltip(options.tooltip ?? name)
      .children(icon(h, glyph, theme.ink));
  const reading = (text: string, width: number) =>
    h.row
      .style({ w: width, justify_center: true, ...small, text_color: theme.muted })
      .children(text);

  return h.div
    .style({ flex: true, flex_1: true, min_h: 0, border_t: 1, border_color: theme.line })
    .children(
      itemList(h, theme, model, slip),
      // The PDF has every figure, and can't be drawn without them.
      hidden() &&
        h.column
          .key("hidden")
          .style({
            flex_1: true,
            min_w: 0,
            h_full: true,
            items_center: true,
            justify_center: true,
            gap: 8,
            border_l: 1,
            border_color: theme.line,
            bg: theme.sidebar,
            text_size: 13,
            text_color: theme.muted,
          })
          .children(
            icon(h, "eye-off", theme.muted),
            h.div.children("Il PDF è nascosto insieme agli importi."),
          ),
      !hidden() &&
        h.column
          .style({ flex_1: true, min_w: 0, h_full: true, border_l: 1, border_color: theme.line })
          .children(
            h.row
              .style({
                h: 46,
                px: 12,
                gap: 2,
                flex_none: true,
                border_b: 1,
                border_color: theme.line,
              })
              .children(
                tool("Riduci", "zoom-out", Message.Zoomed({ by: -1 }), {
                  tooltip: `Riduci (${keys("−")})`,
                  disabled: model.scale <= MIN_SCALE,
                }),
                reading(percent(Math.round(model.scale * 100)), 44),
                tool("Ingrandisci", "zoom-in", Message.Zoomed({ by: 1 }), {
                  tooltip: `Ingrandisci (${keys("+")})`,
                  disabled: model.scale >= MAX_SCALE,
                }),
                divider(h, theme),
                segments(h, theme, [
                  {
                    name: "Pagina intera",
                    icon: "fullscreen",
                    tooltip: `Pagina intera (${keys("0")})`,
                    selected: model.fit === "page",
                    message: Message.ChoseFit({ fit: "page" }),
                  },
                  {
                    name: "Tutta la larghezza",
                    icon: "move-horizontal",
                    tooltip: `Tutta la larghezza (${keys("9")})`,
                    selected: model.fit === "width",
                    message: Message.ChoseFit({ fit: "width" }),
                  },
                ]),
                ...(slip.pages.length > 1
                  ? [
                      divider(h, theme),
                      tool("Pagina precedente", "chevron-up", Message.TurnedPage({ by: -1 }), {
                        disabled: model.page === 0,
                      }),
                      reading(`${model.page + 1} di ${slip.pages.length}`, 44),
                      tool("Pagina successiva", "chevron-down", Message.TurnedPage({ by: 1 }), {
                        disabled: model.page + 1 >= slip.pages.length,
                      }),
                    ]
                  : []),
                h.div.style({ flex_1: true }),
                tool("Apri in Anteprima", "external-link", Message.OpenedFile()),
                tool(reveal, "folder-open", Message.RevealedFile()),
              ),
            pane,
          ),
    );
};
