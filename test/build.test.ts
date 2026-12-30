import { BunServices } from "@effect/platform-bun";
import { expect, test } from "bun:test";
import { Effect, FileSystem } from "effect";

// What the scripts that make the app have to keep, because a page promises it.

test("the command is built without what sends Bun's crash reports, on both systems", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    for (const script of ["scripts/bundle.sh", "scripts/installer.sh"]) {
      // A command can go on after a backslash at the end of a line.
      const commands = (yield* fs.readFileString(script)).replace(/\\\r?\n\s*/g, "").split(/\r?\n/);
      const builds = commands.filter((command) => /^\s*bun build\b.*--compile\b/.test(command));
      expect(`${script}: ${builds.length}`).toBe(`${script}: 1`);
      for (const build of builds) {
        expect(`${script}: ${build}`).toContain("--trim-without=CrashReport");
      }
      // And stops if Bun leaves it in all the same.
      expect(`${script}: ${commands.join("\n")}`).toMatch(/grep -aq BUN_ENABLE_CRASH_REPORTING/);
    }
    // The page that says so.
    expect(yield* fs.readFileString("site/page/Legal.ts")).toContain(
      "Non manda statistiche né segnalazioni di errori.",
    );
  }).pipe(Effect.provide(BunServices.layer), Effect.runPromise));
