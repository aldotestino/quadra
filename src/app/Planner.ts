// The form of "Previsione": what can be changed as one list of settings,
// and beside it what comes out of it, one figure first.

import type { Place } from "../domain/Places.ts";
import { Message } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import { type button, CONTROL, type H, heading, type picker, small } from "./Widgets.ts";

/** A name with a note under it, and on the right what changes it. */
export const setting = (
  h: H,
  theme: Theme,
  name: string,
  note: string,
  control: ReturnType<typeof picker>,
  wrong = false,
) =>
  h.row
    .key(name)
    .style({ flex_none: true, justify_between: true, gap: 24, px: 16, py: 11 })
    .children(
      h.column
        .style({ flex_1: true, min_w: 0, gap: 1 })
        .children(
          h.div.style({ text_size: 13, line_height: "18px", font_medium: true }).children(name),
          h.div.style({ ...small, text_color: wrong ? theme.down : theme.muted }).children(note),
        ),
      h.column.style({ w: CONTROL, flex_none: true }).children(control),
    );

export type Outcome = {
  readonly name: string;
  readonly value: string;
  readonly note: string;
  readonly color: Color;
};

export const planner = (
  h: H,
  theme: Theme,
  options: {
    readonly settings: ReadonlyArray<ReturnType<typeof setting>>;
    readonly towns: ReadonlyArray<Place>;
    readonly reset: ReturnType<typeof button> | false;
    readonly outcomes: readonly [Outcome, ...ReadonlyArray<Outcome>];
  },
) => {
  const { outcomes, reset, settings, towns } = options;
  const [first, ...others] = outcomes;
  const line = (key: string) => h.div.key(key).style({ h: 1, flex_none: true, bg: theme.line });
  return h.column
    .key("planner")
    .style({ flex_none: true, gap: 18, pb: 28 })
    .children(
      h.row
        .style({ justify_between: true, items_start: true, gap: 16, min_h: 40 })
        .children(
          heading(
            h,
            theme,
            "E se cambiasse qualcosa?",
            "Parte dalle tue buste paga. Cambia un valore per vedere l'effetto sul netto.",
          ),
          reset,
        ),
      h.div.style({ flex: true, flex_wrap: true, items_start: true, gap: 48 }).children(
        h.column
          .style({
            flex_1: true,
            min_w: 440,
            rounded: 10,
            border: 1,
            border_color: theme.line,
          })
          .children(
            ...settings.flatMap((one, i) => (i === 0 ? [one] : [line(`line-${i}`), one])),
            // The town is the last one, so what was found follows its field.
            towns.length > 0 &&
              h.column
                .key("towns")
                .style({ px: 6, pb: 6 })
                .children(
                  towns.map((town) =>
                    h.button
                      .key(town.id)
                      .label(`${town.town} (${town.province}), ${town.region}`)
                      .on("click", Message.ChoseTown({ id: town.id }))
                      .hover({ bg: theme.hover })
                      .style({
                        flex: true,
                        items_center: true,
                        justify_between: true,
                        gap: 12,
                        h: 28,
                        px: 10,
                        rounded: 6,
                        text_size: 13,
                        whitespace_nowrap: true,
                      })
                      .children(
                        h.div.children(`${town.town} (${town.province})`),
                        h.div.style({ ...small, text_color: theme.muted }).children(town.region),
                      ),
                  ),
                ),
          ),
        h.column.style({ flex_1: true, min_w: 300, max_w: 360, whitespace_nowrap: true }).children(
          h.column
            .key("first")
            .style({ gap: 2, pt: 8, pb: 18 })
            .children(
              h.div.style({ text_size: 13, text_color: theme.muted }).children(first.name),
              h.div
                .style({ text_size: 40, line_height: "50px", font_semibold: true })
                .children(first.value),
              h.div.style({ text_size: 13, text_color: first.color }).children(first.note),
            ),
          ...others.flatMap(({ color, name, note, value }) => [
            line(`line-${name}`),
            h.row
              .key(name)
              .style({ justify_between: true, gap: 16, py: 11 })
              .children(
                h.column
                  .style({ min_w: 0, gap: 1 })
                  .children(
                    h.div.style({ text_size: 13, line_height: "18px" }).children(name),
                    note !== "" && h.div.style({ ...small, text_color: color }).children(note),
                  ),
                h.div.style({ text_size: 15, font_medium: true, flex_none: true }).children(value),
              ),
          ]),
        ),
      ),
    );
};
