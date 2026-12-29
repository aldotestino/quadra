import { BunServices } from "@effect/platform-bun";
import { describe, expect, test } from "bun:test";
import { Effect, FileSystem, Layer, Path } from "effect";
import { Native } from "../src/cli/Native.ts";
import { Payslips } from "../src/cli/Payslips.ts";

/** The command line's service over a folder, with a native side that reads no PDF: every
 * file it is given is one it can't read. `asked` gets what it was asked to read. */
const over = (folder: string, asked: Array<ReadonlyArray<string>>) =>
  Layer.effect(Payslips, Payslips.make).pipe(
    Layer.provide(
      Layer.effect(
        Native,
        Effect.gen(function* () {
          const path = yield* Path.Path;
          const native = {
            folder: Effect.succeed(folder),
            extract: (paths: ReadonlyArray<string>) => {
              asked.push(paths);
              const files = paths.filter((file) => file !== folder);
              return Effect.succeed({
                documents: [],
                unreadable: files.map((file) => path.basename(file)),
              });
            },
            widget: () => Effect.void,
            copy: () => Effect.void,
          };
          // Only what adding uses: the rest of the native side is never asked.
          return native as unknown as Effect.Success<typeof Native.make>;
        }),
      ),
    ),
  );

describe("adding PDFs from the command line", () => {
  test("says that a file isn't there, which isn't a PDF that can't be read", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const folder = yield* fs.makeTempDirectoryScoped({ prefix: "buste-paga-test-" });
      const broken = path.join(folder, "rotto.pdf");
      yield* fs.writeFileString(broken, "not a PDF");
      const missing = path.join(folder, "manca.pdf");
      const asked: Array<ReadonlyArray<string>> = [];
      const added = yield* Effect.gen(function* () {
        const payslips = yield* Payslips;
        const both = yield* payslips.add([missing, broken], false);
        const none = yield* payslips.add([missing], false);
        return { both, none };
      }).pipe(Effect.provide(over(folder, asked)));

      expect(added.both.messages).toEqual([
        "rotto.pdf: non è un PDF leggibile.",
        "manca.pdf: il file non c'è.",
      ]);
      expect(added.both.notes).toEqual([
        "manca.pdf: il file non c'è.",
        "rotto.pdf: non è un PDF leggibile.",
      ]);
      expect(added.none.messages).toEqual(["manca.pdf: il file non c'è."]);
      expect(added.none.added).toEqual([]);
      // The native side is asked to read only what is there, and nothing when nothing is.
      const files = asked.filter(([first]) => first !== folder);
      expect(files).toEqual([[broken]]);
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer), Effect.runPromise));
});
