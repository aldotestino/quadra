import { Schema } from "effect";

export const View = Schema.Literals([
  "overview",
  "forecast",
  "lines",
  "year",
  "summary",
  "changes",
  "pdf",
  "settings",
]);
export type View = typeof View.Type;

/** What the command line asks the open window to do. */
export const Request = Schema.Struct({
  type: Schema.Literals(["status", "show"]),
  view: Schema.optional(View),
  month: Schema.optional(Schema.String),
  compareWith: Schema.optional(Schema.String),
});
export type Request = typeof Request.Type;

/** What the window shows. */
export const Status = Schema.Struct({
  /** The last request the window handled. */
  answered: Schema.Number,
  error: Schema.NullOr(Schema.String),
  /** False until the app has read the folder. */
  loaded: Schema.Boolean,
  folder: Schema.String,
  view: View,
  month: Schema.NullOr(Schema.String),
  compareWith: Schema.NullOr(Schema.String),
  payslips: Schema.Number,
  problems: Schema.Array(Schema.String),
});
export type Status = typeof Status.Type;

export const Reply = Schema.Struct({
  status: Schema.optional(Status),
  error: Schema.optional(Schema.String),
});
