import { NEWS } from "./news.ts";
import type { Release } from "./page/Release.ts";

/** The first sentence of each change, without its commit and its Markdown. */
const firstWords = (changes: string) =>
  changes
    .split("\n")
    .filter((line) => /^\s*- /.test(line))
    .map((line) => line.replace(/^\s*- (?:[0-9a-f]{7,}: )?/, "").replace(/[*`]/g, ""))
    .filter((text) => text !== "Fixed:")
    .map((text) => text.split(/(?<=[.:]) /)[0] ?? text);

/** The versions in `CHANGELOG.md`, from the one that is out back to the first. */
export const releasesOf = (changelog: string, latest: string): ReadonlyArray<Release> => {
  const all = changelog
    .split(/^## /m)
    .slice(1)
    .map((part): Release => {
      const version = part.split("\n", 1)[0]?.trim() ?? "";
      return { version, ...(NEWS[version] ?? { english: firstWords(part) }) };
    });
  return all.slice(
    Math.max(
      0,
      all.findIndex(({ version }) => version === latest),
    ),
  );
};
