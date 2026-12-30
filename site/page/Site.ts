import { Effect, Schema } from "effect";
import { Command, Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { Data } from "./Data.ts";
import { layout } from "./Layout.ts";
import { covered, Message, Model } from "./Model.ts";

// The page: what it knows and what can happen to it. It's drawn once when the site is built,
// and the browser goes on from there.

const Copy = Command.make("Copy", { args: { text: Schema.String } }, ({ text }) =>
  Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(
    Effect.match({
      onSuccess: () => Message.Copied({ text }),
      // It can still be selected.
      onFailure: () => Component.noop,
    }),
  ),
);
const Forget = Command.make("Forget", {}, () =>
  Effect.sleep("2 seconds").pipe(Effect.as(Message.ForgotCopy())),
);

export const Site = Html.component({
  name: "Site",
  props: Schema.Struct({ data: Data }),
  model: Model,
  message: Message,
}).make({
  init: () => ({
    hidden: false,
    salary: 38_500,
    town: "MILANO;MI",
    scene: "whole",
    at: 0,
    running: false,
    added: false,
    drops: 0,
    dragging: false,
    part: null,
    search: "irpef",
    line: null,
    month: null,
    copied: null,
  }),
  update: {
    ClickedEye: ($) => $.evolve({ hidden: (hidden) => !hidden }),
    UpdatedSalary: ($, { salary }) => $.evolve({ salary }),
    ChoseTown: ($, { id }) => $.evolve({ town: id }),
    ReachedScene: ($, { at, scene }) => $.evolve({ at, scene }),
    // The app has an eye too: what it does there, it does to the page.
    ReportedApp: ($, { added, hidden }) =>
      $.evolve({
        added,
        running: true,
        hidden: hidden === covered($.model) ? $.model.hidden : hidden,
      }),
    MovedPayslip: ($, { over }) => $.evolve({ dragging: over }),
    DroppedPayslip: ($) =>
      $.evolve({ dragging: false, drops: (drops) => drops + 1, scene: "free" }),
    PointedAtPart: ($, { part }) => $.evolve({ part }),
    SearchedLines: ($, { text }) => $.evolve({ search: text, line: null }),
    ChoseLine: ($, { label }) => $.evolve({ line: label }),
    ClickedCopy: ($, { text }) => $.run(Copy.make({ text })),
    Copied: ($, { text }) => $.evolve({ copied: text }).run(Forget.make()),
    ForgotCopy: ($) => $.evolve({ copied: null }),
    PointedAtMonth: ($, { month }) => $.evolve({ month }),
  },
  view: (h, model) => layout({ h, model, data: h.props.data }),
});
