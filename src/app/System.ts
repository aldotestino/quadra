import type { Model } from "./Model.ts";

// What each system calls things, and what only one of them has.

const mac = {
  /** Who chooses the look that "Sistema" follows. */
  looks: "per il Mac",
  /** Opens the PDF with what the system has for them. */
  open: "Apri in Anteprima",
  reveal: "Mostra nel Finder",
  /** While the folder is being read for the first time. */
  permission: "Se macOS chiede l'accesso alla cartella Documenti, scegli Consenti.",
  /** The keys of a shortcut, as this system writes them. */
  keys: (key: string) => `⌘${key}`,
  add: "⌘ O",
};

const windows: typeof mac = {
  looks: "per Windows",
  open: "Apri con l'app predefinita",
  reveal: "Mostra in Esplora file",
  permission: "La prima volta può volerci qualche secondo.",
  keys: (key) => `Ctrl+${key}`,
  add: "Ctrl+O",
};

export const words = (model: Model) => (model.system.name === "windows" ? windows : mac);

/** The menu bar is only on a Mac: what else is in it has to be in the window. */
export const hasMenuBar = (model: Model) => model.system.name === "mac";

/** Whether the window's buttons are over the sidebar. On Windows they are in a title bar of
 * their own, above it. */
export const hasButtonsInside = (model: Model) => model.system.name === "mac";

/** Whether Deel's command can sign in with the browser. It keeps that login in the system's
 * keychain, which it doesn't do on Windows yet. */
export const signsInWithBrowser = (model: Model) => model.system.name === "mac";
