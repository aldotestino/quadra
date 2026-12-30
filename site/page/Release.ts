import { Schema } from "effect";

// What the page about the versions says of each one.

export const Notes = Schema.Struct({
  date: Schema.optionalKey(Schema.String),
  title: Schema.optionalKey(Schema.String),
  /** One of the pictures in `site/shots`, and what it shows. */
  shot: Schema.optionalKey(Schema.Tuple([Schema.String, Schema.String])),
  added: Schema.optionalKey(Schema.Array(Schema.Tuple([Schema.String, Schema.String]))),
  fixed: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The first words of `CHANGELOG.md`, which is in English, until someone writes the notes. */
  english: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type Notes = typeof Notes.Type;

export const Release = Schema.Struct({ version: Schema.String, ...Notes.fields });
export type Release = typeof Release.Type;
