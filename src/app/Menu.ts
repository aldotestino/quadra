import { Schema } from "effect";
import { Message } from "./Model.ts";

/** The menu bar's items that the app answers. `native/src/menu.rs` draws them
 * and has their shortcuts. */
export const MenuItem = Schema.Literals([
  "update",
  "settings",
  "add",
  "folder",
  "overview",
  "changes",
  "pdf",
  "zoom-in",
  "zoom-out",
  "fit-page",
  "fit-width",
]);
export type MenuItem = typeof MenuItem.Type;

export const messageOf: Record<MenuItem, Message> = {
  update: Message.CheckedUpdate(),
  settings: Message.ChoseView({ view: "settings" }),
  add: Message.RequestedFiles(),
  folder: Message.OpenedFolder(),
  overview: Message.ChoseView({ view: "overview" }),
  changes: Message.ChoseView({ view: "changes" }),
  pdf: Message.ChoseView({ view: "pdf" }),
  "zoom-in": Message.Zoomed({ by: 1 }),
  "zoom-out": Message.Zoomed({ by: -1 }),
  "fit-page": Message.ChoseFit({ fit: "page" }),
  "fit-width": Message.ChoseFit({ fit: "width" }),
};
