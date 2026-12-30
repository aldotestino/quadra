import { Schema } from "effect";
import { UiSchema } from "effect/ui";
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
  /** Whether the app is there, over its picture. */
  running: Schema.Boolean,
  added: Schema.Boolean,
  drops: Schema.Number,
  dragging: Schema.Boolean,
  /** The part of the translated payslip that is pointed at. */
  part: Schema.NullOr(Schema.Number),
  /** What is looked for among the lines, the one chosen among those found, and the month
   * that is pointed at in its chart. */
  search: Schema.String,
  line: Schema.NullOr(Schema.String),
  month: Schema.NullOr(Schema.Number),
  /** What was copied a moment ago. */
  copied: Schema.NullOr(Schema.String),
});
export type Model = typeof Model.Type;

export const Message = UiSchema.TaggedEnum({
  ClickedEye: {},
  UpdatedSalary: { salary: Schema.Number },
  ChoseTown: { id: Schema.String },
  ReachedScene: { scene: Scene, at: Schema.Number },
  ReportedApp: { hidden: Schema.Boolean, added: Schema.Boolean },
  MovedPayslip: { over: Schema.Boolean },
  DroppedPayslip: {},
  PointedAtPart: { part: Schema.NullOr(Schema.Number) },
  SearchedLines: { text: Schema.String },
  ChoseLine: { label: Schema.String },
  ClickedCopy: { text: Schema.String },
  Copied: { text: Schema.String },
  ForgotCopy: {},
  PointedAtMonth: { month: Schema.NullOr(Schema.Number) },
});
export type Message = typeof Message.Type;

export type H = Html.H<Message>;
/** Everything that a part of the page is drawn from. */
export interface Page {
  readonly h: H;
  readonly data: Data;
  readonly model: Model;
}

/** Whether the app's figures are hidden: the page asked, or it is showing how it looks. */
export const covered = ({ hidden, scene }: Pick<Model, "hidden" | "scene">) =>
  hidden || scene === "hidden";
