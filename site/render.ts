import { Console, Effect, FileSystem, Path, Schema } from "effect";
import type { Renderer } from "effect/ui";
import { HtmlServer } from "effect/ui/html";
import { bundled } from "../scripts/bundled.ts";
import { type Color, themeOf } from "../src/app/Theme.ts";
import { dataOf, VERSION } from "./data.ts";
import { Changelog } from "./page/Changelog.ts";
import { Legal } from "./page/Legal.ts";
import { Site } from "./page/Site.ts";
import { releasesOf } from "./releases.ts";

// Draws the pages as HTML, and gathers what the browser needs to go on from there.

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

const HOME = "https://quadra.aldotestino.dev/";
const STYLES = ["style.css", "live.css", "page.css"];
const SHOTS = ["start", "lines", "year", "forecast"];

/** Puts a page in the HTML that all of them have around. */
const write = Effect.fn("write")(function* (
  file: string,
  page: { readonly html: string; readonly state: Renderer.State },
  styles: ReadonlyArray<string>,
  words: Readonly<Record<"title" | "description" | "url" | "name" | "summary" | "script", string>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const values: Readonly<Record<string, string>> = {
    ...words,
    colors: COLORS,
    lightBackground: themeOf(false).background satisfies Color,
    darkBackground: themeOf(true).background satisfies Color,
    styles: styles.map((name) => `<link rel="stylesheet" href="${name}" />`).join("\n    "),
    page: page.html,
    state: HtmlServer.serializeState(page.state),
  };
  const template = yield* fs.readFileString("site/template.html");
  yield* fs.writeFileString(
    file,
    template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? ""),
  );
});

const DRAWN = { includeProps: true, static: true } as const;

/** The page about the app. */
const index = Effect.fn("index")(function* (file: string) {
  const data = dataOf();
  if (data === null) return yield* new SiteError({ message: "the made-up payslips are missing" });
  yield* write(file, yield* HtmlServer.renderToHtml(Site, { data }, DRAWN), STYLES, {
    title: "Quadra: le tue buste paga, spiegate al centesimo",
    description:
      "Un’app per Mac e Windows che legge i PDF delle buste paga, spiega ogni voce e dice perché il netto è cambiato. Le buste paga restano sul tuo computer.",
    url: HOME,
    name: "Quadra",
    summary: "Le tue buste paga, spiegate al centesimo. Per Mac e Windows.",
    script: "index.js",
  });
});

/** The page about its versions. */
const changelog = Effect.fn("changelog")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const releases = releasesOf(yield* fs.readFileString("CHANGELOG.md"), VERSION);
  for (const { english, version } of releases) {
    if (english) yield* Console.warn(`${version} has no notes in site/news.ts yet`);
  }
  const page = yield* HtmlServer.renderToHtml(Changelog, { version: VERSION, releases }, DRAWN);
  yield* write(file, page, ["style.css", "page.css", "changelog.css"], {
    title: "Novità di Quadra",
    description: "Cosa ha portato ogni versione di Quadra, l’app che spiega le buste paga.",
    url: `${HOME}changelog`,
    name: "Novità di Quadra",
    summary: "Cosa ha portato ogni versione.",
    script: "changelog.js",
  });
});

/** The page about privacy, terms and licenses. */
const legal = Effect.fn("legal")(function* (file: string) {
  const page = yield* HtmlServer.renderToHtml(Legal, { version: VERSION }, DRAWN);
  yield* write(file, page, ["style.css", "page.css", "legal.css"], {
    title: "Privacy e note legali di Quadra",
    description:
      "Quali dati usano Quadra e il suo sito, a quali condizioni si usa l’app, e le licenze.",
    url: `${HOME}legal`,
    name: "Privacy e note legali di Quadra",
    summary: "Privacy, condizioni d’uso e licenze.",
    script: "legal.js",
  });
});

/** The licenses of what the site's scripts have in them. */
const licenses = Effect.fn("licenses")(function* (file: string, packages: ReadonlyArray<string>) {
  const fs = yield* FileSystem.FileSystem;
  const found: Array<readonly [name: string, from: string]> = [];
  for (const name of packages) {
    const folder = `node_modules/${name}`;
    const own = (yield* fs.readDirectory(folder)).filter((each) => /^licen[sc]e/i.test(each));
    if (own.length === 0) yield* Console.warn(`${name} has no license to put in the site`);
    found.push(...own.map((each) => [name, `${folder}/${each}`] as const));
  }
  const texts = yield* Effect.forEach(
    [["Quadra", "LICENSE"], ["Lucide", "assets/icons/LICENSE"], ...found] as const,
    ([name, from]) =>
      Effect.map(fs.readFileString(from), (text) => `# ${name}\n\n${text.trim()}\n`),
  );
  yield* fs.writeFileString(
    file,
    ["Quadra's source is at https://github.com/aldotestino/quadra\n", ...texts].join("\n\n"),
  );
});

/** Puts the whole site in a folder. The app is a script of its own, asked for when the
 * first page is there. */
export const build = Effect.fn("build")(function* (out: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.remove(out, { recursive: true, force: true });
  const script = yield* Effect.promise(() =>
    Bun.build({
      entrypoints: ["index", "changelog", "legal"].map((name) => `site/page/client/${name}.ts`),
      target: "browser",
      minify: true,
      splitting: true,
      metafile: true,
      outdir: out,
      naming: { entry: "[name].js", chunk: "[name]-[hash].js" },
      define: { "process.env.NODE_ENV": '"production"' },
      tsconfig: "site/tsconfig.json",
    }),
  );
  if (!script.success) {
    return yield* new SiteError({ message: script.logs.map(({ message }) => message).join("\n") });
  }
  yield* fs.makeDirectory(path.join(out, "shots"), { recursive: true });
  for (const file of [...STYLES, "changelog.css", "legal.css", "icon.png", "card.png"]) {
    yield* fs.copyFile(path.join("site", file), path.join(out, file));
  }
  for (const file of SHOTS.flatMap((name) => [`${name}-light.webp`, `${name}-dark.webp`])) {
    yield* fs.copyFile(path.join("site/shots", file), path.join(out, "shots", file));
  }
  yield* index(path.join(out, "index.html"));
  yield* changelog(path.join(out, "changelog.html"));
  yield* legal(path.join(out, "legal.html"));
  yield* licenses(path.join(out, "licenses.txt"), bundled(script));
});
