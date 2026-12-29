import { Message, type Model } from "../../src/app/Model.ts";
import type { Scene } from "../page/Scene.ts";

// The page's scenes, as what someone would do in the app to get there.

const FIRST_SALARY = 38_500;
const MOST_SALARY = 52_000;
/** Lines of May 2026 that are looked at in the PDF. */
const ITEMS = [0, 3, 8, 10];
const SEARCH = "irpef";

/** What to say to the app for a scene, `at` from 0 to 1 of the way through it. */
export const play = (scene: Scene, at: number): ReadonlyArray<Message> => {
  switch (scene) {
    case "whole":
    case "hidden":
      return [Message.ChoseView({ view: "overview" }), Message.ChoseMeasure({ measure: null })];
    case "money":
      return [
        Message.ChoseView({ view: "overview" }),
        Message.ChoseMeasure({ measure: at < 0.55 ? null : at < 0.8 ? "irpef" : "social" }),
      ];
    case "changes":
      return [Message.ChoseMonth({ key: "2026-05" }), Message.ChoseView({ view: "changes" })];
    case "pdf":
      return [
        Message.ChoseMonth({ key: "2026-05" }),
        Message.ChoseView({ view: "pdf" }),
        Message.ChoseItem({ index: ITEMS[Math.min(ITEMS.length - 1, Math.floor(at * 4))] ?? 0 }),
      ];
    case "forecast": {
      const salary = FIRST_SALARY + Math.round(((MOST_SALARY - FIRST_SALARY) * at) / 500) * 500;
      return [
        Message.ChoseView({ view: "forecast" }),
        Message.EditedSalary({ text: String(salary) }),
      ];
    }
    case "lines":
      return [
        Message.ChoseView({ view: "lines" }),
        Message.SearchedLines({ text: SEARCH.slice(0, Math.ceil(at * 2 * SEARCH.length)) }),
      ];
    case "free":
      // The visitor's from here on: only what a scene left behind is put back.
      return [
        Message.ClearedPlan(),
        Message.ChoseMeasure({ measure: null }),
        Message.ChoseView({ view: "overview" }),
      ];
  }
};

/** Whether the figures are as they should be, or what to say for them to be. */
export const cover = (model: Model | undefined, hidden: boolean): ReadonlyArray<Message> =>
  model === undefined || model.hideAmounts === hidden ? [] : [Message.ToggledAmounts()];
