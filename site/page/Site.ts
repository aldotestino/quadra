import { Schema } from "effect";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Data } from "./Data.ts";
import { covered, type Drawn, Message, Model, type Page } from "./Model.ts";

// The page: what it knows, what can happen to it, and one of its layouts. It's drawn once
// when the site is built, and the browser goes on from there.

export type Layout = (page: Page) => Drawn;

export const site = (layouts: Readonly<Record<string, Layout>>) =>
  Html.component({
    name: "Site",
    props: Schema.Struct({ layout: Schema.String, data: Data }),
    model: Model,
    message: Message,
  }).make({
    init: () => ({
      hidden: false,
      salary: 38_500,
      town: "MILANO;MI",
      scene: "whole",
      at: 0,
      near: false,
      large: false,
      running: false,
      added: false,
      drops: 0,
      dragging: false,
      part: null,
      month: null,
    }),
    update: {
      ClickedEye: ($) => $.evolve({ hidden: (hidden) => !hidden }),
      UpdatedSalary: ($, { salary }) => $.evolve({ salary }),
      ChoseTown: ($, { id }) => $.evolve({ town: id }),
      ReachedScene: ($, { at, scene }) => $.evolve({ at, scene }),
      ClickedScene: ($, { scene }) => $.evolve({ scene, at: 1, near: true }),
      EnteredApp: ($) => $.evolve({ near: false }),
      ClickedSize: ($) => $.evolve({ large: (large) => !large, near: false }),
      PressedEscape: ($) => $.evolve({ large: false }),
      // The app has an eye too: what it does there, it does to the page.
      ReportedApp: ($, { added, hidden }) =>
        $.evolve({
          added,
          running: true,
          hidden: hidden === covered($.model) ? $.model.hidden : hidden,
        }),
      MovedPayslip: ($, { over }) => $.evolve({ dragging: over }),
      DroppedPayslip: ($) =>
        $.evolve({ dragging: false, drops: (drops) => drops + 1, scene: "free", near: false }),
      PointedAtPart: ($, { part }) => $.evolve({ part }),
      PointedAtMonth: ($, { month }) => $.evolve({ month }),
    },
    subscriptions: ({ model }) => [
      model.large &&
        HtmlSubscription.shortcuts([{ key: "Escape", message: Message.PressedEscape() }]),
    ],
    view: (h, model) => {
      const layout = layouts[h.props.layout] ?? Object.values(layouts)[0];
      return layout === undefined ? h.div() : layout({ h, model, data: h.props.data });
    },
  });
