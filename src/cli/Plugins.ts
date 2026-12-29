import { Context, Effect, FileSystem, Layer, Path, Schema } from "effect";
import { netOf } from "../domain/Analysis.ts";
import { euro, hours, monthTitle } from "../domain/Format.ts";
import { parse } from "../domain/Parse.ts";
import { Payslip, round } from "../domain/Payslip.ts";
import type { Document, Extraction } from "../domain/Pdf.ts";
import { refusal } from "../domain/Plugin.ts";
import { Native, NativeError } from "./Native.ts";
import { table } from "./Output.ts";

/** What a plugin does with one PDF. */
export const Check = Schema.Struct({
  file: Schema.String,
  outcome: Schema.Literals([
    /** The plugin reads it, and its lines add up to the net. */
    "ok",
    /** The plugin reads it, but the lines don't add up or some aren't known. */
    "incomplete",
    /** The plugin wants it and can't read it, or broke before. */
    "failed",
    /** The plugin leaves it to the app, which reads it. */
    "app",
    /** Nobody reads it. */
    "unread",
    /** It's missing, or not a PDF. */
    "unreadable",
  ]),
  /** What to fix, if anything. */
  problems: Schema.Array(Schema.String),
  /** What the plugin read. */
  payslip: Schema.NullOr(Payslip),
});
export type Check = typeof Check.Type;

export const check = (document: Document): Check => {
  const { file, plugin, pluginErrors = [], ...rest } = document;
  const alone = parse({ file, ...rest });
  if (pluginErrors.length > 0) {
    return { file, outcome: "failed", problems: pluginErrors, payslip: null };
  }
  if (plugin === undefined) {
    return { file, outcome: alone?.reconciles ? "app" : "unread", problems: [], payslip: null };
  }
  const payslip = parse(document);
  if (payslip === undefined) {
    return { file, outcome: "failed", problems: [refusal(document)], payslip: null };
  }
  const { computedNet, net, unknown } = payslip;
  const wrong = [
    ...(net === null ? ["il netto non è leggibile"] : []),
    // To the cent, where the app itself lets one go.
    ...(net !== null && round(computedNet - net) !== 0
      ? [`le voci fanno ${euro(computedNet)}, ma il netto è ${euro(net)}`]
      : []),
    ...unknown.map((line) => `voce senza categoria: ${line}`),
  ];
  // Not wrong by itself, but a plugin for another layout shouldn't take these.
  const taken = alone?.reconciles ? ["la legge già l'app, senza plugin"] : [];
  const outcome = wrong.length === 0 ? "ok" : "incomplete";
  return { file, outcome, problems: [...wrong, ...taken], payslip };
};

const OUTCOMES: Record<Check["outcome"], string> = {
  ok: "✓ letta",
  incomplete: "⚠︎ da sistemare",
  failed: "✗ errore",
  app: "– la legge l'app",
  unread: "– non letta",
  unreadable: "✗ non è un PDF leggibile",
};

/** What a plugin does with some PDFs, the ones that can't be opened too. */
export const checkAll = ({ documents, unreadable }: Extraction): ReadonlyArray<Check> => [
  ...documents.map(check),
  ...unreadable.map((file): Check => ({
    file,
    outcome: "unreadable",
    problems: [],
    payslip: null,
  })),
];

export const report = (checks: ReadonlyArray<Check>) =>
  [
    table([
      ["PDF", "Esito", "Mese", "Azienda", "Netto", "RAL", "Ferie"],
      ...checks.map(({ file, outcome, payslip }) => [
        file,
        OUTCOMES[outcome],
        ...(payslip === null
          ? ["", "", "", "", ""]
          : [
              monthTitle(payslip),
              payslip.employer?.name ?? payslip.employer?.id ?? "–",
              euro(netOf(payslip)),
              payslip.ral === null ? "–" : euro(payslip.ral),
              payslip.leave === null ? "–" : hours(payslip.leave),
            ]),
      ]),
    ]),
    ...checks.flatMap(({ file, problems }) => problems.map((problem) => `⚠︎ ${file}: ${problem}`)),
  ].join("\n");

/** Every row with where its words start and end, which tells the columns apart. */
export const rows = (document: Document) =>
  document.rows
    .map(
      ({ page, tokens, y }) =>
        `p${page} y${y.toFixed(0)}\t${tokens
          .map(({ text, x0, x1 }) => `[${x0.toFixed(0)}–${x1.toFixed(0)}] ${text}`)
          .join("  ")}`,
    )
    .join("\n");

/** Tries and installs the readers that people add. */
export class Plugins extends Context.Service<Plugins>()("buste-paga/cli/Plugins", {
  make: Effect.gen(function* () {
    const native = yield* Native;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    /** Tries a plugin on some PDFs, or on the whole payslip folder. */
    const test = Effect.fn("Plugins.test")(function* (plugin: string, pdfs: ReadonlyArray<string>) {
      const paths = pdfs.length === 0 ? [yield* native.folder] : pdfs;
      return checkAll(yield* native.extract(paths, plugin));
    });

    const add = Effect.fn("Plugins.add")(function* (plugin: string, pdfs: ReadonlyArray<string>) {
      const name = path.basename(plugin);
      if (path.extname(name) !== ".js" || name.startsWith(".")) {
        return yield* new NativeError({ message: `${name}: a plugin is a .js file` });
      }
      const checks = yield* test(plugin, pdfs);
      // The folder can have other files, but the ones that were asked for have to be tried.
      const isBroken = checks.some(
        ({ outcome }) => outcome === "failed" || (outcome === "unreadable" && pdfs.length > 0),
      );
      if (isBroken || checks.every(({ payslip }) => payslip === null)) {
        const why = isBroken ? "it fails on some PDFs" : "it doesn't read any of these PDFs";
        return yield* new NativeError({ message: `not installed: ${why}\n${report(checks)}` });
      }
      const to = path.join(yield* native.plugins, name);
      yield* fs.copyFile(plugin, to);
      return { checks, to };
    });

    const list = Effect.gen(function* () {
      const folder = yield* native.plugins;
      const names = yield* fs.readDirectory(folder);
      return {
        folder,
        names: names.filter((name) => name.endsWith(".js") && !name.startsWith(".")).sort(),
      };
    });

    const rowsOf = Effect.fn("Plugins.rows")(function* (pdf: string) {
      const [document] = (yield* native.whole(pdf)).documents;
      if (document === undefined) {
        return yield* new NativeError({ message: `${pdf}: not a readable PDF` });
      }
      return document;
    });

    return { test, add, list, rows: rowsOf };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(Native.layer));
}
