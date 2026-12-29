import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect, FileSystem } from "effect";
import { defineApp } from "effect-gpui/build";
import * as Cli from "effect-gpui/cli";
import { version } from "./package.json" with { type: "json" };

// Icons the toolkit's built-in set leaves out.
const icons = [
  "circle",
  "zoom-in",
  "zoom-out",
  "fullscreen",
  "move-horizontal",
  "trending-up",
  "trash",
  "monitor",
];
const assets = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const files = yield* Effect.forEach(icons, (name) =>
    Effect.map(
      fs.readFileString(`assets/icons/${name}.svg`),
      (svg) => [`icons/${name}.svg`, svg] as const,
    ),
  );
  return Object.fromEntries(files);
});

const app = defineApp({
  name: "Buste Paga",
  id: "ai.aldotestino.buste-paga",
  version,
  entry: "src/app/main.ts",
  icon: "assets/icon.png",
  assets: () => Effect.runPromise(Effect.provide(assets, BunServices.layer)),
  host: `native/target/release/buste-paga-host${process.platform === "win32" ? ".exe" : ""}`,
  desktop: { window: { width: 1240, height: 860 } },
});

Cli.run(app).pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
