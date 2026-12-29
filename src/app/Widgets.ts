import type { Gpui } from "effect-gpui";
import { Message } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";

export type H = Gpui.H<Message>;

export const small = { text_size: 12, line_height: "17px" } as const;

/** The gaps between things, from the page's edge to the parts of a card. */
export const space = { page: 28, cards: 20, card: 20, parts: 16, controls: 8 } as const;

export const card = (h: H, theme: Theme) =>
  h.column.style({
    bg: theme.card,
    border: 1,
    border_color: theme.line,
    rounded: 12,
    p: space.card,
    gap: space.parts,
    flex_none: true,
  });

export const heading = (h: H, theme: Theme, title: string, note: string) =>
  h.column
    .style({ gap: 3, min_w: 0 })
    .children(
      h.div.style({ text_size: 15, line_height: "20px", font_semibold: true }).children(title),
      note !== "" && h.div.style({ ...small, text_color: theme.muted }).children(note),
    );

/** A figure, with its name above and a note below. */
export const figure = (
  h: H,
  theme: Theme,
  name: string,
  value: string,
  note: string,
  color: Color = theme.muted,
) =>
  h.column
    .key(name)
    .style({ flex_1: true, min_w: 150, gap: 4, whitespace_nowrap: true })
    .children(
      h.div.style({ ...small, text_color: theme.muted }).children(name),
      h.div.style({ text_size: 21, line_height: "28px", font_semibold: true }).children(value),
      h.div.style({ ...small, text_color: color }).children(note),
    );

/** `quiet` buttons have no outline, for toolbars. */
export const button = (
  h: H,
  theme: Theme,
  name: string,
  message: Message,
  options: {
    readonly disabled?: boolean;
    readonly primary?: boolean;
    readonly quiet?: boolean;
  } = {},
) =>
  h.button
    .label(name)
    .disabled(options.disabled ?? false)
    .on("click", message)
    .hover(options.primary ? { opacity: 0.88 } : { bg: theme.hover })
    .style({
      h: 30,
      px: options.quiet ? 8 : 12,
      flex: true,
      flex_none: true,
      items_center: true,
      justify_center: true,
      rounded: 8,
      ...(!options.quiet && {
        border: 1,
        border_color: options.primary ? theme.net : theme.line,
        bg: options.primary ? theme.net : theme.card,
      }),
      text_color: options.primary ? "#FFFFFF" : theme.ink,
      text_size: 13,
      opacity: options.disabled ? 0.35 : 1,
      whitespace_nowrap: true,
    });

/** Separates groups of controls. */
export const divider = (h: H, theme: Theme) =>
  h.div.style({ w: 1, h: 16, mx: 6, flex_none: true, bg: theme.selected });

/** A Lucide icon, from the toolkit's set or listed in `build.ts`. It doesn't inherit its parent's colour. */
export const icon = (h: H, name: string, color: Color) =>
  h.svg.path(`icons/${name}.svg`).style({ size: 15, flex_none: true, text_color: color });

/** A row of choices, one of them selected. An icon takes the name's place. */
export const segments = (
  h: H,
  theme: Theme,
  choices: ReadonlyArray<{
    readonly name: string;
    readonly icon?: string;
    readonly tooltip?: string;
    readonly selected: boolean;
    readonly message: Message;
  }>,
) =>
  h.row.style({ bg: theme.hover, rounded: 8, p: 2, gap: 2, flex_none: true }).children(
    choices.map((choice) => {
      const segment = h.button
        .key(choice.name)
        .label(choice.name)
        .on("click", choice.message)
        .style({
          px: choice.icon === undefined ? 12 : 8,
          h: 26,
          flex: true,
          items_center: true,
          rounded: 6,
          text_size: 13,
          whitespace_nowrap: true,
          text_color: choice.selected ? theme.ink : theme.muted,
          ...(choice.selected && { bg: theme.raised, font_medium: true }),
        })
        .children(
          choice.icon === undefined
            ? choice.name
            : icon(h, choice.icon, choice.selected ? theme.ink : theme.muted),
        );
      return choice.tooltip === undefined ? segment : segment.tooltip(choice.tooltip);
    }),
  );

export const swatch = (h: H, color: Color) =>
  h.div.style({ size: 8, rounded_full: true, bg: color, flex_none: true });

export const toneOf = (theme: Theme, effect: number) =>
  effect > 0 ? theme.up : effect < 0 ? theme.down : theme.muted;

/** A table cell. The first column is text, the others are amounts. */
export const cell = (h: H, text: string, width?: number) =>
  width === undefined
    ? h.div.style({ flex_1: true, min_w: 0 }).children(text)
    : h.row
        .style({ w: width, flex_none: true, justify_end: true, whitespace_nowrap: true })
        .children(text);

/** Text to paste elsewhere, with a button that copies it. */
export const copyable = (h: H, theme: Theme, text: string, copied: boolean) =>
  h.row
    .style({
      justify_between: true,
      items_start: true,
      gap: 8,
      pl: 12,
      pr: 3,
      py: 3,
      rounded: 8,
      bg: theme.background,
      border: 1,
      border_color: theme.line,
    })
    .children(
      h.column
        .style({
          min_w: 0,
          py: 6,
          font_family: "Menlo",
          text_size: 12,
          line_height: "18px",
          whitespace_nowrap: true,
        })
        .children(
          text
            .split("\n")
            .map((line, i) => h.div.key(`${i}`).style({ truncate: true }).children(line)),
        ),
      button(h, theme, `Copia ${text}`, Message.CopiedText({ text }), { quiet: true })
        .tooltip("Copia")
        .children(copied ? icon(h, "check", theme.up) : icon(h, "copy", theme.muted)),
    );
