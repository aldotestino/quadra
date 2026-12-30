import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Stream } from "effect";
import { build } from "./render.ts";

// Builds the site and serves it on this computer: `bun run site:dev`. It starts over when its
// code changes, and builds again when a style, a picture or the HTML does: then reload the page.

const PORT = 4321;
const OUT = "dist/site-dev";

const program = Effect.gen(function* () {
  yield* build(OUT);
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      Bun.serve({
        port: PORT,
        // As on GitHub Pages, a page is there without its ".html".
        routes: {
          "/": () => new Response(Bun.file(`${OUT}/index.html`)),
          "/changelog": () => new Response(Bun.file(`${OUT}/changelog.html`)),
          "/legal": () => new Response(Bun.file(`${OUT}/legal.html`)),
        },
        fetch: (request) => {
          const file = Bun.file(`${OUT}${new URL(request.url).pathname}`);
          return Effect.runPromise(
            Effect.promise(() => file.exists()).pipe(
              Effect.map((is) => (is ? new Response(file) : new Response(null, { status: 404 }))),
            ),
          );
        },
      }),
    ),
    (server) => Effect.promise(() => server.stop()),
  );
  yield* Console.log(`Site at http://localhost:${PORT}`);
  // These are copied and not imported, so `--watch` doesn't know them.
  const fs = yield* FileSystem.FileSystem;
  yield* fs.watch("site", { recursive: true }).pipe(
    Stream.filter(({ path }) => /\.(css|html|png|webp)$/.test(path)),
    Stream.debounce("100 millis"),
    Stream.runForEach(() =>
      build(OUT).pipe(
        Effect.andThen(Console.log("Built again")),
        Effect.catch((error) => Console.error(error.message)),
      ),
    ),
  );
}).pipe(Effect.scoped);

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
