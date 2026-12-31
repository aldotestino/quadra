import { BunServices } from "@effect/platform-bun";
import { describe, expect, test } from "bun:test";
import { Effect, FileSystem } from "effect";
import { mark } from "../raycast/src/certified.ts";
import {
  drawnAs,
  euro,
  euroRounded,
  euroSigned,
  follow,
  hiddenFrom,
  hours,
  loadingFrom,
  said,
  shares,
} from "../raycast/src/figures.ts";
import { latestOf, together } from "../raycast/src/placed.ts";
import { nameOf } from "../raycast/src/words.ts";
import type { Placed } from "../src/cli/Output.ts";
import { certificateKey, isCertificateKey } from "../src/domain/Certificate.ts";
import { filedKey, isFiledKey } from "../src/domain/Filed.ts";

const placed = (some: Partial<Placed>): Placed => ({
  added: [],
  replaced: [],
  waiting: [],
  notes: [],
  messages: [],
  problems: [],
  ...some,
});

test("tells what was added before the yes with what was replaced after it", () => {
  const first = placed({
    added: ["2026-03"],
    waiting: ["2026-01"],
    notes: ["rotto.pdf: non è un PDF leggibile."],
  });
  const all = together(
    first,
    placed({
      replaced: ["2026-01"],
      waiting: ["2026-02"],
      notes: ["Marzo 2026 è già presente.", "rotto.pdf: non è un PDF leggibile."],
    }),
  );
  expect(all.messages).toEqual([
    "Marzo 2026 aggiunta.",
    "Gennaio 2026 sostituita. Il vecchio file è nel Cestino.",
    // One that turned up later wasn't agreed to.
    "Febbraio 2026: c'è un PDF diverso, non ancora sostituito.",
    "rotto.pdf: non è un PDF leggibile.",
  ]);
  expect(all.waiting).toEqual(["2026-02"]);
  expect(together(all, placed({ replaced: ["2026-02"] })).replaced).toEqual(["2026-01", "2026-02"]);
  expect(latestOf(all)).toBe("2026-03");
  expect(latestOf(placed({}))).toBeUndefined();
});

test("names a certificate that came with the payslips, and doesn't open the app on it", () => {
  // The keys as the app makes them: the extension reads them by itself.
  const [cu25, cu26, cu27] = [2024, 2025, 2026].map((year) =>
    certificateKey({
      year,
      employer: { id: "01234567890", name: "Esempio" },
      income: 1000,
      fees: [],
    }),
  );
  if (cu25 === undefined || cu26 === undefined || cu27 === undefined) throw new Error("no keys");
  expect(isCertificateKey(cu26)).toBe(true);
  const first = placed({ added: ["2026-03", cu26], waiting: [cu25] });
  const all = together(first, placed({ replaced: [cu25], waiting: [cu27] }));
  // A certificate's key isn't a month.
  expect(all.messages).toEqual([
    "Marzo 2026 aggiunta.",
    "CU 2026 aggiunta.",
    "CU 2025 sostituita. Il vecchio file è nel Cestino.",
    "CU 2027: c'è un PDF diverso, non ancora sostituito.",
  ]);
  expect(all.messages.join(" ")).not.toMatch(/undefined|NaN/i);
  expect(nameOf("2026-03-2")).toBe("Marzo 2026 (2)");
  // The payslip is what the app opens, though a certificate's key sorts after every month.
  expect(latestOf(all)).toBe("2026-03");
  expect(latestOf(placed({ added: [cu26] }))).toBeUndefined();
  // Nor is a tax return's, which the app makes as the extension reads it.
  const filed = filedKey({ year: 2025 });
  expect([filed, isFiledKey(filed), nameOf(filed)]).toEqual(["730-2026", true, "730/2026"]);
  const returned = together(placed({ added: ["2026-03", filed] }), placed({}));
  expect(returned.messages).toEqual(["Marzo 2026 aggiunta.", "730/2026 aggiunta."]);
  expect(latestOf(returned)).toBe("2026-03");
});

test("only runs the app's code that needs no package, since the extension has its own", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    /** What a file loads when it runs: its imports that aren't of types alone. */
    const loaded = (source: string) =>
      [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gms)].flatMap(
        ([, from]) => from ?? [],
      );
    const files = (yield* fs.readDirectory("raycast/src", { recursive: true })).filter((file) =>
      /\.tsx?$/.test(file),
    );
    const taken = new Set<string>();
    for (const file of files) {
      const source = yield* fs.readFileString(`raycast/src/${file}`);
      for (const from of loaded(source)) {
        const at = /^(?:\.\.\/)+src\/(.+)$/.exec(from)?.[1];
        if (at !== undefined) taken.add(`src/${at}`);
      }
    }
    // What those load in turn, to the end.
    const packages: Array<string> = [];
    const seen = new Set<string>();
    const queue = [...taken];
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      if (seen.has(file)) continue;
      seen.add(file);
      const folder = file.slice(0, file.lastIndexOf("/"));
      for (const from of loaded(yield* fs.readFileString(file))) {
        if (from.startsWith("./")) queue.push(`${folder}/${from.slice(2)}`);
        else packages.push(`${file} loads ${from}`);
      }
    }
    expect([...taken].toSorted()).toEqual(["src/domain/Format.ts", "src/domain/Search.ts"]);
    expect(packages).toEqual([]);
    // They end up inside the extension, which is under the MIT license: so are they, beside the
    // app's own.
    for (const file of taken) {
      // Git for Windows can check the files out with its own line endings.
      const [first] = (yield* fs.readFileString(file)).split(/\r?\n/);
      expect(`${file}: ${first}`).toBe(`${file}: // SPDX-License-Identifier: AGPL-3.0-only OR MIT`);
    }
  }).pipe(Effect.provide(BunServices.layer), Effect.runPromise));

describe("the extension's figures", () => {
  const written = () => [
    euro(1234.5),
    euroRounded(1234.5),
    euroSigned(49.88),
    hours(151),
    said("+35,20 € su novembre, il 10% in più"),
  ];

  test("are hidden until the app says, and by an app that hides its own", () => {
    const dots = ["••• €", "••• €", "••• €", "••• ore", "••• € su novembre, il •••% in più"];
    // Before anything is asked: Raycast draws what it showed last straight away.
    expect(written()).toEqual(dots);
    follow(false);
    expect(written()).toEqual([
      "1.234,50 €",
      "1.235 €",
      "+49,88 €",
      "151 ore",
      "+35,20 € su novembre, il 10% in più",
    ]);
    follow(true);
    expect(written()).toEqual(dots);
  });

  test("wait for the app's answer, and take an app from before the eye as showing them", () => {
    // Still asking.
    expect(hiddenFrom(undefined, true)).toBe(true);
    expect(hiddenFrom(true, false)).toBe(true);
    expect(hiddenFrom(false, false)).toBe(false);
    // Asking again doesn't forget what it said.
    expect(hiddenFrom(false, true)).toBe(false);
    // The command failed: the app doesn't know how to hide.
    expect(hiddenFrom(undefined, false)).toBe(false);
  });

  test("are drawn as dots at once when the eye closes over figures, and only then", () => {
    const asking = { hidden: true, known: false };
    const closed = { hidden: true, known: true };
    const open = { hidden: false, known: true };
    // Nothing is safe to draw until the app says, whatever is at hand.
    expect(loadingFrom(asking, false, true, "figures")).toBe(true);
    // Closed over figures, or over nobody knows what: what was read before is enough for
    // dots, and waiting would leave the figures on screen.
    expect(loadingFrom(closed, true, true, "figures")).toBe(false);
    expect(loadingFrom(closed, true, true, undefined)).toBe(false);
    expect(drawnAs(closed.hidden)).toBe("dots");
    // Closed over dots: nothing to cover, so it waits for the payslips to be read, or
    // a new one, or an error, would never show while the eye stays closed.
    expect(loadingFrom(closed, true, true, "dots")).toBe(true);
    expect(loadingFrom(closed, false, true, "dots")).toBe(false);
    // With nothing at hand there is nothing to draw yet.
    expect(loadingFrom(closed, true, false, "figures")).toBe(true);
    // Open: as it was, until the payslips are read again.
    expect(loadingFrom(open, true, true, "dots")).toBe(true);
    expect(loadingFrom(open, false, true, "dots")).toBe(false);
    expect(drawnAs(open.hidden)).toBe("figures");
  });

  test("leave a chart its shape and not its amounts", () => {
    follow(false);
    expect(shares([1000, 2000, 1500])).toEqual([1000, 2000, 1500]);
    follow(true);
    expect(shares([1000, 2000, 1500])).toEqual([0.5, 1, 0.75]);
    expect(shares([0, 0])).toEqual([0, 0]);
    expect(shares([])).toEqual([]);
  });

  test("say how a certificate's amount compares, without the difference while hidden", () => {
    const amount = { name: "IRPEF trattenuta", note: "" };
    const off = { ...amount, certified: 650, payslips: 600.5, agrees: false };
    follow(false);
    expect(mark(off)).toBe("−49,50 € nelle buste paga");
    expect(mark({ ...off, payslips: 650, agrees: true })).toBe("torna");
    expect(mark({ ...off, payslips: null, agrees: null })).toBe("non c'è nelle buste paga");
    expect(mark({ ...off, agrees: null })).toBe("solo in parte nelle buste paga");
    // Hidden, neither how much nor which way.
    follow(true);
    expect(mark(off)).toBe("••• € nelle buste paga");
    expect(mark({ ...off, payslips: 650, agrees: true })).toBe("torna");
  });

  test("are the only way the extension writes an amount", () =>
    Effect.gen(function* () {
      // A command that took `euro` straight from the app would show it whatever the eye says.
      const fs = yield* FileSystem.FileSystem;
      const files = (yield* fs.readDirectory("raycast/src", { recursive: true })).filter((file) =>
        /\.tsx?$/.test(file),
      );
      expect(files.length).toBeGreaterThan(10);
      const sources = yield* Effect.forEach(files, (file) =>
        fs.readFileString(`raycast/src/${file}`),
      );
      const straight = files.filter((_, i) => {
        const from = /import\s*\{([^}]*)\}\s*from\s*"[./]*\/src\/domain\/Format\.ts"/.exec(
          sources[i] ?? "",
        );
        const names = (from?.[1] ?? "").split(",").map((name) => name.trim());
        return names.some((name) => /^(euro|number|percent|hours)/.test(name));
      });
      expect(straight).toEqual([]);
    }).pipe(Effect.provide(BunServices.layer), Effect.runPromise));
});
