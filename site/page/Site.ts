import { Schema } from "effect";
import { Html } from "effect/ui/html";
import { Data } from "./Data.ts";
import { layout } from "./Layout.ts";
import { covered, Message, Model } from "./Model.ts";

// The page: what it knows and what can happen to it. It's drawn once when the site is built,
// and the browser goes on from there.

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
    PointedAtMonth: ($, { month }) => $.evolve({ month }),
  },
  view: (h, model) => layout({ h, model, data: h.props.data }),
});
