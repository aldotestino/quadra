import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HIDDEN } from "../../src/domain/Format.ts";
import { Follow } from "./Mounts.ts";

// A terminal with the `buste-paga` command in it. Its answers come from `site/live/Shell.ts`,
// which is only asked for when someone types.

const Entry = Schema.Struct({
  line: Schema.String,
  /** Null until it's there. */
  output: Schema.NullOr(Schema.String),
});
const Tab = Schema.Struct({
  id: Schema.Number,
  typed: Schema.String,
  /** Which of the earlier lines the arrows brought back, from the last one. */
  back: Schema.Number,
  /** What was run in it, which `clear` doesn't forget. */
  ran: Schema.Array(Schema.String),
  entries: Schema.Array(Entry),
});
type Tab = typeof Tab.Type;

const Model = Schema.Struct({
  tabs: Schema.Array(Tab),
  open: Schema.Number,
  /** How many were ever opened, for their ids. */
  opened: Schema.Number,
});

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Entered: {},
  Answered: { tab: Schema.Number, at: Schema.Number, output: Schema.String },
  Recalled: { by: Schema.Number },
  Completed: {},
  OpenedTab: {},
  ChoseTab: { id: Schema.Number },
  ClosedTab: { id: Schema.Number },
});

const FIRST = "buste-paga overview";
/** What it offers to type, in turn. */
const NEXT = [
  "buste-paga compare 2026-12",
  "buste-paga lines irpef",
  "buste-paga show 2026-12",
  "buste-paga years",
  "buste-paga fund 2026",
  "buste-paga list --json",
  "buste-paga --help",
];
const MOST_TABS = 4;

/** What could come next: something new, or the end of what is being typed. */
const offered = ({ ran, typed }: Tab) =>
  typed === ""
    ? (NEXT.find((line) => !ran.includes(line)) ?? "")
    : ([...ran.toReversed(), ...NEXT, FIRST].find((line) => line.startsWith(typed)) ?? "");

const blank = (id: number): Tab => ({ id, typed: "", back: 0, ran: [], entries: [] });

const Answer = Command.make(
  "Answer",
  {
    args: {
      tab: Schema.Number,
      at: Schema.Number,
      line: Schema.String,
      version: Schema.String,
    },
  },
  ({ at, line, tab, version }) =>
    Effect.tryPromise(() => import("../live/Shell.ts")).pipe(
      Effect.map(({ answer }) => answer(line, version)),
      // The script didn't arrive.
      Effect.catch(() => Effect.succeed("Non c’è rete. Riprova.")),
      Effect.map((output) => Message.Answered({ tab, at, output })),
    ),
);

/** Every amount as dots. Here a table for a spreadsheet, or JSON, writes them without a "€". */
const covered = (text: string) =>
  text.replace(
    /[+−-]?\d[\d.]*(?:,\d+)?(?=\s?€)|[+−-]?\d[\d.]*,\d+|(?<![\d.])-?\d+\.\d+(?![\d.])/g,
    HIDDEN,
  );

export const Terminal = Html.component({
  name: "Terminal",
  props: Schema.Struct({
    hidden: Schema.Boolean,
    version: Schema.String,
    /** What `buste-paga overview` prints, which is there from the start. */
    overview: Schema.String,
  }),
  model: Model,
  message: Message,
}).make({
  init: ($) =>
    $.set({
      tabs: [{ ...blank(0), ran: [FIRST], entries: [{ line: FIRST, output: $.props.overview }] }],
      open: 0,
      opened: 1,
    }),
  update: ($, message) => {
    const { open, opened, tabs } = $.model;
    const change = (id: number, how: (tab: Tab) => Tab) =>
      $.evolve({ tabs: tabs.map((tab) => (tab.id === id ? how(tab) : tab)) });
    return Message.match(message, {
      Typed: ({ text }) => change(open, (tab) => ({ ...tab, typed: text, back: 0 })),
      Completed: () => change(open, (tab) => ({ ...tab, typed: offered(tab) || tab.typed })),
      Entered: () => {
        const tab = tabs.find(({ id }) => id === open);
        if (tab === undefined) return $;
        // With nothing typed, it's what is offered.
        const line = tab.typed.trim() || offered(tab);
        const ran = line === "" ? tab.ran : [...tab.ran, line];
        if (line === "clear") {
          return change(open, () => ({ ...tab, typed: "", back: 0, ran, entries: [] }));
        }
        return change(open, () => ({
          ...tab,
          typed: "",
          back: 0,
          ran,
          entries: [...tab.entries, { line, output: null }],
        })).run(Answer.make({ tab: open, at: tab.entries.length, line, version: $.props.version }));
      },
      Answered: ({ at, output, tab }) =>
        change(tab, (one) => ({
          ...one,
          entries: one.entries.map((entry, i) => (i === at ? { ...entry, output } : entry)),
        })),
      Recalled: ({ by }) =>
        change(open, (tab) => {
          const back = Math.max(0, Math.min(tab.ran.length, tab.back + by));
          return { ...tab, back, typed: back === 0 ? "" : (tab.ran.at(-back) ?? "") };
        }),
      OpenedTab: () =>
        $.evolve({ tabs: [...tabs, blank(opened)], open: opened, opened: opened + 1 }),
      ChoseTab: ({ id }) => $.evolve({ open: id }),
      ClosedTab: ({ id }) => {
        const left = tabs.filter((tab) => tab.id !== id);
        return $.evolve({ tabs: left, open: id === open ? (left.at(-1)?.id ?? 0) : open });
      },
    });
  },
  view: (h, { open, tabs }) => {
    const { hidden } = h.props;
    const shown = (text: string) => (hidden ? covered(text) : text);
    const tab = tabs.find(({ id }) => id === open) ?? blank(0);
    const rest = offered(tab).slice(tab.typed.length);
    return h.div.class("console").children(
      h.div.class("top").children(
        h.div.class("knobs").attr("aria-hidden", "true").children(h.i(), h.i(), h.i()),
        h.div.class("tabs").children(
          ...tabs.map(({ id, ran }, i) =>
            h.div
              .key(String(id))
              .class(`tab ${id === open ? "on" : ""}`)
              .children(
                h.button
                  .attrs({
                    type: "button",
                    "aria-pressed": String(id === open) as "true" | "false",
                    "aria-label": `Scheda ${i + 1}`,
                  })
                  .on("click", Message.ChoseTab({ id }))
                  .children(ran.at(-1) ?? "zsh"),
                tabs.length > 1 &&
                  h.button
                    .class("close")
                    .attrs({ type: "button", "aria-label": `Chiudi la scheda ${i + 1}` })
                    .on("click", Message.ClosedTab({ id }))
                    .children("×"),
              ),
          ),
          h.button
            .key("more")
            .class("more")
            .attrs({ type: "button", "aria-label": "Nuova scheda" })
            .prop("disabled", tabs.length >= MOST_TABS)
            .on("click", Message.OpenedTab())
            .children("+"),
        ),
      ),
      h.div
        .class("screen")
        .onMount(
          Follow({
            tab: open,
            answers: tab.entries.filter(({ output }) => output !== null).length,
          }),
        )
        .children(
          h.div
            .attrs({ role: "log", "aria-label": "Il Terminale" })
            .children(
              ...tab.entries.map(({ line, output }, i) =>
                h.pre
                  .key(`${open}-${i}`)
                  .children(h.b.children("$ "), line, "\n", output === null ? "" : shown(output)),
              ),
            ),
          h.form
            .class("typing")
            .on("submit", Message.Entered(), { preventDefault: true })
            .children(
              h.b.children("$ "),
              h.span.children(
                h.span
                  .class("offered")
                  .attr("aria-hidden", "true")
                  .children(
                    h.span.children(tab.typed),
                    rest,
                    rest !== "" &&
                      h.kbd
                        .class(tab.typed === "" ? "" : "key")
                        .children(tab.typed === "" ? "invio" : "tab"),
                  ),
                h.input
                  .attrs({
                    type: "text",
                    "aria-label": rest === "" ? "Un comando" : `Un comando, come ${offered(tab)}`,
                    autocomplete: "off",
                    autocapitalize: "off",
                    autocorrect: "off",
                    spellcheck: "false",
                    enterkeyhint: "go",
                  })
                  .value(tab.typed)
                  .on("input", ({ value }) => Message.Typed({ text: value }))
                  .on(
                    "keydown",
                    ({ key, shift }) => {
                      if (key === "ArrowUp") return Message.Recalled({ by: 1 });
                      if (key === "ArrowDown") return Message.Recalled({ by: -1 });
                      if (rest === "" || shift) return undefined;
                      // With nothing typed, Tab goes on through the page.
                      return key === (tab.typed === "" ? "ArrowRight" : "Tab")
                        ? Message.Completed()
                        : undefined;
                    },
                    { preventDefault: true },
                  ),
              ),
            ),
        ),
    );
  },
});
