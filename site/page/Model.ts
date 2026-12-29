import { Schema, type Scope } from "effect";
import { UiSchema, type View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { Data } from "./Data.ts";
import { Scene } from "./Scene.ts";

export const Model = Schema.Struct({
  /** Whether every amount is written as dots, on the page and in the app. */
  hidden: Schema.Boolean,
  salary: Schema.Number,
  town: Schema.String,
  /** What the app shows, and how far into it the page is. */
  scene: Scene,
  at: Schema.Number,
  /** Whether the scene is looked at from close by. */
  near: Schema.Boolean,
  /** Whether the app takes the whole screen. */
  large: Schema.Boolean,
  /** Whether the app is there, over its picture. */
  running: Schema.Boolean,
  added: Schema.Boolean,
  drops: Schema.Number,
  dragging: Schema.Boolean,
  /** The part of the translated payslip that is pointed at. */
  part: Schema.NullOr(Schema.Number),
  /** The month that is pointed at in the last letters of the page. */
  month: Schema.NullOr(Schema.Number),
});
export type Model = typeof Model.Type;

export const Message = UiSchema.TaggedEnum({
  ClickedEye: {},
  UpdatedSalary: { salary: Schema.Number },
  ChoseTown: { id: Schema.String },
  ReachedScene: { scene: Scene, at: Schema.Number },
  ClickedScene: { scene: Scene },
  EnteredApp: {},
  ClickedSize: {},
  PressedEscape: {},
  ReportedApp: { hidden: Schema.Boolean, added: Schema.Boolean },
  MovedPayslip: { over: Schema.Boolean },
  DroppedPayslip: {},
  PointedAtPart: { part: Schema.NullOr(Schema.Number) },
  PointedAtMonth: { month: Schema.NullOr(Schema.Number) },
});
export type Message = typeof Message.Type;

export type H = Html.H<Message>;
/** What goes inside an element. */
export type Inside = View.Children<Message, Scope.Scope>;
export type Drawn = View.Content<Message, Scope.Scope>;
/** Everything that a part of the page is drawn from. */
export interface Page {
  readonly h: H;
  readonly data: Data;
  readonly model: Model;
}

/** Whether the app's figures are hidden: the page asked, or it is showing how it looks. */
export const covered = ({ hidden, scene }: Pick<Model, "hidden" | "scene">) =>
  hidden || scene === "hidden";
