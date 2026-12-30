import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect } from "effect";
import { build } from "./render.ts";

// Builds the site and serves it on this computer: `bun run site:dev`. It starts over when its
// code changes: then reload the page.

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
  return yield* Effect.never;
}).pipe(Effect.scoped);

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
