import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path } from "effect";
import { VERSION } from "./data.ts";
import { Zoom } from "./page/Zoom.ts";
import { gather, render } from "./render.ts";

// Builds the site into `dist/site`: `bun site/build.ts`. Its figures come from the app's
// own code, with made-up payslips, its colors from the app's theme, and the app that runs in
// it is the app's own code too.
//
// "Scarica" leads to the latest release, which only who has access to the repository can see.

const OUT = "dist/site";
const STYLES = ["style.css", "live.css", "zoom.css"];

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* gather(OUT, "site/page/client.ts", STYLES);
  yield* fs.writeFileString(
    path.join(OUT, "index.html"),
    yield* render({ zoom: Zoom }, "zoom", STYLES),
  );
  yield* Console.log(`Site ${VERSION} in ${OUT}`);
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
