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

/** What the native host reads from one PDF. */
export const Document = Schema.Struct({
  file: Schema.String,
  path: Schema.String,
  /** Changes with the file's contents. */
  hash: Schema.String,
  pages: Schema.Array(PageSize),
  text: Schema.String,
  rows: Schema.Array(Row),
});
export type Document = typeof Document.Type;

export const Extraction = Schema.Struct({
  documents: Schema.Array(Document),
  /** Names of files that aren't readable PDFs. */
  unreadable: Schema.Array(Schema.String),
});
export type Extraction = typeof Extraction.Type;
