import { Effect, FileSystem, Path, Schema } from "effect";
import { HtmlServer } from "effect/ui/html";
import { type Color, themeOf } from "../src/app/Theme.ts";
import { dataOf } from "./data.ts";
import { Site } from "./page/Site.ts";

// Draws the page as HTML, and gathers what the browser needs to go on from there.

class SiteError extends Schema.TaggedError<SiteError, { readonly brand: unique symbol }>()(
  "SiteError",
  { message: Schema.String },
) {}

const variables = (isDark: boolean) =>
  Object.entries(themeOf(isDark))
    .map(([name, color]) => `--${name}: ${color};`)
    .join(" ");
const COLORS = `:root { ${variables(false)} }
@media (prefers-color-scheme: dark) { :root { ${variables(true)} } }`;

const STYLES = ["style.css", "live.css", "page.css"];

/** The page as HTML. */
const render = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const data = dataOf();
  if (data === null) return yield* new SiteError({ message: "the made-up payslips are missing" });
  const page = yield* HtmlServer.renderToHtml(Site, { data }, { includeProps: true, static: true });
  const values: Readonly<Record<string, string>> = {
    colors: COLORS,
    lightBackground: themeOf(false).background satisfies Color,
    darkBackground: themeOf(true).background satisfies Color,
    styles: STYLES.map((name) => `<link rel="stylesheet" href="${name}" />`).join("\n    "),
    page: page.html,
    state: HtmlServer.serializeState(page.state),
  };
  const template = yield* fs.readFileString("site/index.html");
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? "");
});

/** Puts the whole site in a folder. The app is a script of its own, asked for when the page is
 * there. */
export const build = Effect.fn("build")(function* (out: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(out, { recursive: true, force: true });
  const script = yield* Effect.promise(() =>
    Bun.build({
      entrypoints: ["site/page/client.ts"],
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
  for (const file of [...STYLES, "icon.png", "card.png"]) {
    yield* fs.copyFile(path.join("site", file), path.join(out, file));
  }
  for (const file of ["start-light.webp", "start-dark.webp"]) {
    yield* fs.copyFile(path.join("site/shots", file), path.join(out, "shots", file));
  }
  yield* fs.writeFileString(path.join(out, "index.html"), yield* render);
});
