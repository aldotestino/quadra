import { Schema } from "effect";

/** A run of characters with its horizontal position, in PDF points. */
export const Token = Schema.Struct({
  text: Schema.String,
  x0: Schema.Number,
  x1: Schema.Number,
});
export type Token = typeof Token.Type;

/** Tokens on the same line. `y` is the line's middle, from the page's bottom. */
export const Row = Schema.Struct({
  page: Schema.Number,
  y: Schema.Number,
  tokens: Schema.Array(Token),
});
export type Row = typeof Row.Type;

export const PageSize = Schema.Struct({ width: Schema.Number, height: Schema.Number });

/** What a plugin read in a PDF. Nothing is known about it until `Plugin.ts` checks it. */
export const PluginAnswer = Schema.Struct({
  /** The plugin's file name. */
  file: Schema.String,
  format: Schema.Unknown,
  country: Schema.Unknown,
  reading: Schema.Unknown,
  error: Schema.NullOr(Schema.String),
});
export type PluginAnswer = typeof PluginAnswer.Type;

/** What the native host reads from one PDF. */
export const Document = Schema.Struct({
  file: Schema.String,
  path: Schema.String,
  /** Changes with the file's contents. */
  hash: Schema.String,
  pages: Schema.Array(PageSize),
  text: Schema.String,
  rows: Schema.Array(Row),
  /** Left out when no plugin wants it. */
  plugin: Schema.optionalKey(PluginAnswer),
  /** The plugins that broke before saying whether they want it. */
  pluginErrors: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type Document = typeof Document.Type;

export const Extraction = Schema.Struct({
  documents: Schema.Array(Document),
  /** Names of files that aren't readable PDFs. */
  unreadable: Schema.Array(Schema.String),
});
export type Extraction = typeof Extraction.Type;
