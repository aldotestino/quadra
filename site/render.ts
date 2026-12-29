import { Effect, FileSystem, Path, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";
import { type Color, themeOf } from "../src/app/Theme.ts";
import { dataOf } from "./data.ts";
import { type Layout, site } from "./page/Site.ts";

// Draws the page as HTML, and gathers what the browser needs to go on from there.

export class SiteError extends Schema.TaggedError<SiteError, { readonly brand: unique symbol }>()(
  "SiteError",
  { message: Schema.String },
) {}

const variables = (isDark: boolean) =>
  Object.entries(themeOf(isDark))
    .map(([name, color]) => `--${name}: ${color};`)
    .join(" ");
const COLORS = `:root { ${variables(false)} }
@media (prefers-color-scheme: dark) { :root { ${variables(true)} } }`;

/** The page with one of the layouts. `also` is what the prototype adds. */
export const render = Effect.fn("render")(function* (
  layouts: Readonly<Record<string, Layout>>,
  layout: string,
  styles: ReadonlyArray<string>,
  also = "",
) {
  const fs = yield* FileSystem.FileSystem;
  const data = dataOf();
  if (data === null) return yield* new SiteError({ message: "the made-up payslips are missing" });
  const page = yield* HtmlServer.renderToHtml(
    site(layouts),
    { layout, data },
    { includeProps: true, static: true },
  );
  const values: Readonly<Record<string, string>> = {
    colors: COLORS,
    lightBackground: themeOf(false).background satisfies Color,
    darkBackground: themeOf(true).background satisfies Color,
    styles: styles.map((name) => `<link rel="stylesheet" href="${name}" />`).join("\n    "),
    page: page.html,
    state: HtmlServer.serializeState(page.state),
    also,
  };
  const template = yield* fs.readFileString("site/index.html");
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? "");
});

/** Puts the scripts, the styles and the pictures in a folder. The app is a script of its own,
 * asked for when the page is there. */
export const gather = Effect.fn("gather")(function* (
  out: string,
  entry: string,
  styles: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(out, { recursive: true, force: true });
  const script = yield* Effect.promise(() =>
    Bun.build({
      entrypoints: [entry],
      target: "browser",
      minify: true,
      splitting: true,
      outdir: out,
      naming: { entry: "page.js", chunk: "[name]-[hash].js" },
      define: { "process.env.NODE_ENV": '"production"' },
      tsconfig: "site/tsconfig.json",
    }),
  );
  if (!script.success) {
    return yield* new SiteError({ message: script.logs.map(({ message }) => message).join("\n") });
  }
  yield* fs.makeDirectory(path.join(out, "shots"), { recursive: true });
  for (const file of [...styles, "icon.png", "card.png"]) {
    yield* fs.copyFile(path.join("site", file), path.join(out, path.basename(file)));
  }
  for (const file of ["start-light.webp", "start-dark.webp"]) {
    yield* fs.copyFile(path.join("site/shots", file), path.join(out, "shots", file));
  }
});
