import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect } from "effect";
import { VERSION } from "./data.ts";
import { build } from "./render.ts";

// Builds the site into `dist/site`: `bun site/build.ts`. Its figures come from the app's
// own code, with made-up payslips, its colors from the app's theme, and the app that runs in
// it is the app's own code too.
//
// "Scarica" leads to the latest release, which only who has access to the repository can see.

const OUT = "dist/site";

const program = Effect.gen(function* () {
  yield* build(OUT);
  yield* Console.log(`Site ${VERSION} in ${OUT}`);
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
