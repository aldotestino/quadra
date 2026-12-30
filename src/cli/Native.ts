import { Config, Context, Effect, FileSystem, Layer, Option, Path, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { Reply, type Request, Request as RequestSchema } from "../domain/Control.ts";
import type { Copy } from "../domain/Import.ts";
import { DeelStatus, Fetched } from "../domain/Deel.ts";
import { Glance, News } from "../domain/News.ts";
import { Extraction } from "../domain/Pdf.ts";
import { Installed } from "../domain/Plugin.ts";

const APP_ID = "ai.aldotestino.buste-paga";
const WINDOWS = process.platform === "win32";
/** A program's file name. */
const program = (name: string) => (WINDOWS ? `${name}.exe` : name);

export class NativeError extends Schema.TaggedError<
  NativeError,
  { readonly brand: unique symbol }
>()("NativeError", {
  message: Schema.String,
}) {}

const decodeExtraction = Schema.decodeEffect(Schema.fromJsonString(Extraction));
const decodeDeel = Schema.decodeEffect(Schema.fromJsonString(DeelStatus));
const decodeFetched = Schema.decodeEffect(Schema.fromJsonString(Fetched));
const decodePlugins = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Struct({ folder: Schema.String, installed: Installed })),
);
const decodeReply = Schema.decodeEffect(Schema.fromJsonString(Schema.NullOr(Reply)));
const encodeNews = Schema.encodeEffect(Schema.fromJsonString(Schema.Array(News)));
const encodeGlance = Schema.encodeEffect(Schema.fromJsonString(Schema.NullOr(Glance)));
const encodeRequest = Schema.encodeEffect(Schema.fromJsonString(RequestSchema));

const unexpected = (error: { readonly message: string }) =>
  new NativeError({ message: error.message });

/** The app's native binary: the PDF reader, the payslip folder and the open window. */
export class Native extends Context.Service<Native>()("quadra/cli/Native", {
  make: Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    // Installed, this command is inside the app. A link to it may sit anywhere, so follow it
    // first.
    const here = path.dirname(yield* fs.realPath(process.execPath));
    // The app is a folder away, because its name and this command's are the same to macOS and
    // Windows. `buste-paga.exe`, which assistants connected before the new name run, is beside it.
    const installed = !WINDOWS
      ? path.join(here, "../MacOS/Quadra")
      : path.basename(here).toLowerCase() === "bin"
        ? path.join(here, "../Quadra.exe")
        : path.join(here, "Quadra.exe");
    const built = path.join(
      import.meta.dirname,
      "../../native/target/release",
      program("quadra-host"),
    );
    const configured = yield* Config.String("QUADRA_HOST").pipe(
      Config.orElse(() => Config.String("BUSTE_PAGA_HOST")),
      Config.option,
    );
    const host = Option.getOrElse(configured, () => built);
    const binary = (yield* fs.exists(installed)) ? installed : host;

    const run = Effect.fn("Native.run")(
      function* (command: string, args: ReadonlyArray<string>) {
        const handle = yield* spawner.spawn(ChildProcess.make(command, args, { stdin: "ignore" }));
        const read = (stream: typeof handle.stdout) => Stream.mkString(Stream.decodeText(stream));
        const [out, error, code] = yield* Effect.all(
          [read(handle.stdout), read(handle.stderr), handle.exitCode],
          { concurrency: "unbounded" },
        );
        return code === 0
          ? out.trim()
          : yield* new NativeError({ message: error.trim() || `${command} exited with ${code}` });
      },
      Effect.scoped,
      Effect.catchTag("PlatformError", unexpected),
    );

    /** `plugin` tries a plugin that isn't installed, instead of those that are on. */
    const extract = Effect.fn("Native.extract")(function* (
      paths: ReadonlyArray<string>,
      plugin?: string,
    ) {
      const chosen = plugin === undefined ? [] : ["--plugin", plugin];
      const json = yield* run(binary, ["extract", ...chosen, ...paths]);
      return yield* decodeExtraction(json).pipe(Effect.mapError(unexpected));
    });

    /** A PDF with all of its rows, as plugins get it. */
    const whole = Effect.fn("Native.whole")(function* (pdf: string) {
      const json = yield* run(binary, ["extract", "--whole", pdf]);
      return yield* decodeExtraction(json).pipe(Effect.mapError(unexpected));
    });

    const request = Effect.fn("Native.request")(function* (value: Request) {
      const json = yield* encodeRequest(value).pipe(Effect.mapError(unexpected));
      const reply = yield* run(binary, ["control", json]);
      return yield* decodeReply(reply).pipe(Effect.mapError(unexpected));
    });

    const deel = Effect.fn("Native.deel")(function* () {
      const json = yield* run(binary, ["deel", "status"]);
      return yield* decodeDeel(json).pipe(Effect.mapError(unexpected));
    });

    const fetchDeel = Effect.fn("Native.fetchDeel")(function* (to: string, onlyNew: boolean) {
      const json = yield* run(binary, ["deel", "fetch", to, ...(onlyNew ? ["--new"] : [])]);
      return yield* decodeFetched(json).pipe(Effect.mapError(unexpected));
    });

    const plugins = Effect.fn("Native.plugins")(function* () {
      const json = yield* run(binary, ["plugins"]);
      return yield* decodePlugins(json).pipe(Effect.mapError(unexpected));
    });

    const notify = Effect.fn("Native.notify")(function* (news: ReadonlyArray<News>) {
      const json = yield* encodeNews(news).pipe(Effect.mapError(unexpected));
      yield* run(binary, ["notify", json]);
    });

    const widget = Effect.fn("Native.widget")(function* (
      glance: Glance | null,
      hidden: Glance | null,
    ) {
      const json = yield* encodeGlance(glance).pipe(Effect.mapError(unexpected));
      const without = yield* encodeGlance(hidden).pipe(Effect.mapError(unexpected));
      yield* run(binary, ["widget", json, without]);
    });

    return {
      /** Whether Deel's command is installed, and who is signed in. */
      deel: deel(),
      /** Downloads the payslips on Deel that aren't in the folder into `to`. `onlyNew`
       * skips the ones seen before. */
      fetchDeel,
      /** Sends notifications as the app. */
      notify,
      /** Changes what the widget shows: the first glance, or the second, which has no
       * figures, while the app hides them. Only the native side knows which. */
      widget,
      folder: run(binary, ["folder"]),
      /** Whether the app hides its figures. */
      hidden: run(binary, ["hidden"]).pipe(Effect.map((said) => said === "true")),
      /** Where the plugins are, and which ones are on. */
      plugins: plugins(),
      turnOn: (plugin: string) => run(binary, ["plugins", "on", plugin]).pipe(Effect.asVoid),
      extract,
      whole,
      copy: ({ from, name }: Copy, replace: boolean) =>
        run(binary, ["import", from, name, ...(replace ? ["--replace"] : [])]).pipe(Effect.asVoid),
      /** Asks the open window. Succeeds with `null` when the app is closed. */
      request,
      launch: (WINDOWS ? run(binary, ["launch"]) : run("/usr/bin/open", ["-b", APP_ID])).pipe(
        Effect.asVoid,
      ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
