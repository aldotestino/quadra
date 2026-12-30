import { expect, test } from "bun:test";
import { DeelStatus, LOGIN } from "../src/domain/Deel.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { labelsOf, saysOf } from "./drawn.ts";
import { simple } from "./fixtures.ts";

const status: DeelStatus = { node: "24.0.0", version: "0.4.0", account: null, error: null };
const COMMAND = String.raw`C:\Users\ada\AppData\Local\Programs\Quadra\bin\quadra.exe`;

const settings = (system?: Model["system"]): Model => {
  const model = State.restored(initial, {
    theme: "system",
    autoSync: false,
    notifications: true,
    ...(system !== undefined && { system }),
  });
  const read = State.loaded(model, {
    documents: [simple("Dicembre 2026")],
    unreadable: [],
    folder: "/tmp",
    error: null,
  });
  return { ...read, view: "settings", deel: { ...read.deel, status } };
};
const windows = settings({ name: "windows", command: COMMAND });
const mac = settings();

test("the window speaks of the system it's on", () => {
  const ofAMac = /\bMac\b|macOS|Finder|Anteprima|Portachiavi|⌘/;
  for (const view of ["settings", "pdf", "overview"] as const) {
    const said = (model: Model) => [...saysOf({ ...model, view }), ...labelsOf({ ...model, view })];
    expect(said(windows).filter((text) => ofAMac.test(text))).toEqual([]);
    expect(said(mac).some((text) => ofAMac.test(text))).toBe(true);
    expect(said(mac).filter((text) => /Windows|Ctrl/.test(text))).toEqual([]);
  }
});

test("on Windows the settings have what the menu bar has on a Mac", () => {
  expect(labelsOf(windows)).toContain("Cerca aggiornamenti");
  expect(labelsOf(mac)).not.toContain("Cerca aggiornamenti");
});

test("nobody is told to sign in to Deel in a way that doesn't work there", () => {
  const says = (model: Model, text: string) => saysOf(model).some((said) => said.includes(text));
  expect([says(windows, LOGIN), says(windows, "DEEL_TOKEN")]).toEqual([false, true]);
  expect([says(mac, LOGIN), says(mac, "DEEL_TOKEN")]).toEqual([true, false]);
});

test("an app that couldn't take its new name says the command that the terminal has", () => {
  const command = "/Applications/Buste Paga.app/Contents/Helpers/quadra";
  const updated = saysOf(settings({ name: "mac", command })).join(" ");
  expect(updated).toContain("buste-paga --help");
  expect(updated).toContain("buste-paga plugin add");
  expect(updated).not.toContain("quadra --help");
  for (const model of [mac, windows]) expect(saysOf(model)).toContain("quadra --help");
});
