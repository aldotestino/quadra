import { expect, test } from "bun:test";
import { latestOf, together } from "../raycast/src/placed.ts";
import type { Placed } from "../src/cli/Output.ts";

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
