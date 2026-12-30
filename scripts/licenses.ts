import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path, Schema } from "effect";
import { bundled } from "./bundled.ts";

// Gathers the licenses of what is inside the app, which have to go with it. It takes what
// cargo says of the native side, for one system:
// `cargo metadata --format-version 1 --filter-platform <system> | bun scripts/licenses.ts <file>`.
// Bun's own, for the command, is in `assets/licenses`.

const Metadata = Schema.fromJsonString(
  Schema.Struct({
    packages: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        version: Schema.String,
        license: Schema.NullOr(Schema.String),
        authors: Schema.Array(Schema.String),
        repository: Schema.NullOr(Schema.String),
        manifest_path: Schema.String,
        targets: Schema.Array(Schema.Struct({ kind: Schema.Array(Schema.String) })),
      }),
    ),
    resolve: Schema.Struct({
      root: Schema.String,
      nodes: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          deps: Schema.Array(
            Schema.Struct({
              pkg: Schema.String,
              dep_kinds: Schema.Array(Schema.Struct({ kind: Schema.NullOr(Schema.String) })),
            }),
          ),
        }),
      ),
    }),
  }),
);
const Package = Schema.fromJsonString(
  Schema.Struct({ version: Schema.String, license: Schema.optionalKey(Schema.String) }),
);

/** Also in the folders of a library: some have another one's sources, with its license. */
const FILES = new Bun.Glob("**/{LICENSE,LICENCE,UNLICENSE,COPYING,COPYRIGHT,NOTICE}*");
/** Code about licenses, and not a license. */
const CODE = /\.(rs|js|ts|py|sh|toml|json|ya?ml|html)$/;
const LINE = "=".repeat(80);
const SOURCE =
  "Quadra is under the GNU Affero General Public License, version 3, which is in LICENSE.txt. Its source is at https://github.com/aldotestino/quadra, with a tag for each version.";

/** What ends up in the app: not what only builds it or tests it. */
const linked = ({ packages, resolve }: typeof Metadata.Type) => {
  const known = new Map(packages.map((each) => [each.id, each]));
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
  const found = new Set([resolve.root]);
  for (const id of found) {
    for (const { dep_kinds, pkg } of nodes.get(id)?.deps ?? []) {
      const runs = known.get(pkg)?.targets.some(({ kind }) => kind.includes("proc-macro"));
      if (runs !== true && dep_kinds.some(({ kind }) => kind === null)) found.add(pkg);
    }
  }
  found.delete(resolve.root);
  return packages.filter(({ id }) => found.has(id));
};

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const out = Bun.argv[2] ?? "dist/licenses.txt";
  const metadata = yield* Schema.decodeUnknownEffect(Metadata)(
    yield* Effect.promise(() => Bun.stdin.text()),
  );
  // The window's code and the command's, as they are put together for the app.
  const built = yield* Effect.promise(() =>
    Bun.build({
      entrypoints: ["src/app/main.ts", "src/cli/main.ts"],
      target: "bun",
      metafile: true,
    }),
  );
  const scripts = yield* Effect.forEach(bundled(built), (name) =>
    Effect.gen(function* () {
      const folder = path.join("node_modules", name);
      const text = yield* fs.readFileString(path.join(folder, "package.json"));
      const { license, version } = yield* Schema.decodeUnknownEffect(Package)(text);
      return { name, version, license, by: "", folder };
    }),
  );
  const crates = linked(metadata).map(
    ({ authors, license, manifest_path, name, repository, version }) => ({
      name,
      version,
      license,
      by: [...authors, repository ?? ""].filter((text) => text !== "").join(", "),
      folder: path.dirname(manifest_path),
    }),
  );
  // Many have the same text: it's written once, under all their names.
  const texts = new Map<string, Array<string>>();
  const add = (text: string, name: string) => {
    const key = text.replaceAll("\r\n", "\n").trim();
    texts.set(key, [...(texts.get(key) ?? []), name]);
  };
  const all = [...scripts, ...crates].toSorted((a, b) => (a.name < b.name ? -1 : 1));
  for (const { folder, name, version } of all) {
    for (const file of [...FILES.scanSync(folder)].toSorted()) {
      if (CODE.test(file) || file.includes("node_modules")) continue;
      add(yield* fs.readFileString(path.join(folder, file)), `${name} ${version}`);
    }
  }
  add(yield* fs.readFileString("assets/icons/LICENSE"), "Lucide");
  const list = all.map(
    ({ by, license, name, version }) =>
      `${name} ${version}: ${license ?? "no license stated"}${by === "" ? "" : ` (${by})`}`,
  );
  const written = [...texts].map(
    ([text, names]) => `${LINE}\n${[...new Set(names)].join(", ")}\n${LINE}\n\n${text}`,
  );
  yield* fs.writeFileString(
    out,
    `${[
      SOURCE,
      "Quadra has these in it, each under its own license. Their texts follow.",
      list.join("\n"),
      ...written,
    ].join("\n\n")}\n`,
  );
  yield* Console.log(`${all.length} licenses in ${out}`);
  for (const { license, name } of all) {
    if (license === null || license === undefined) yield* Console.warn(`${name} states no license`);
  }
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
