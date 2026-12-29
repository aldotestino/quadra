import { closeMainWindow, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { View } from "../../src/domain/Control.ts";

// Everything comes from the app's own command. Only types, and files without other imports,
// are taken from the app's code.

const DEFAULT = "/Applications/Buste Paga.app/Contents/MacOS/buste-paga";
const execute = promisify(execFile);

/** What to tell the person when the command fails. */
const reason = (error: unknown) => {
  const { code, stderr = "" } = error as { code?: unknown; stderr?: string };
  if (code === "ENOENT") {
    return "Non trovo l'app Buste Paga. Installala, o scrivi dov'è il comando nelle preferenze dell'estensione.";
  }
  if (/Unknown subcommand|Unrecognized flag/.test(stderr)) {
    return "Questa versione di Buste Paga è troppo vecchia per l'estensione. Aggiorna l'app.";
  }
  const said = stderr.split("\n").findLast((line) => line.startsWith("buste-paga: "));
  return said?.replace("buste-paga: ", "") ?? "Il comando buste-paga non ha risposto.";
};

const run = async (...words: ReadonlyArray<string>) => {
  const { command } = getPreferenceValues<{ command?: string }>();
  try {
    const { stdout } = await execute(command?.trim() || DEFAULT, [...words], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    throw new Error(reason(error), { cause: error });
  }
};

/** Runs a command that prints JSON. `A` has to be what it prints. */
export const ask = async <A>(...words: ReadonlyArray<string>): Promise<A> =>
  JSON.parse(await run(...words, "--json")) as A;

/** Shows something in the app's window, opening it if needed. */
export const show = async (view: View, month?: string) => {
  try {
    await run("open", ...(month === undefined ? [] : [month]), "--view", view);
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Non riesco ad aprire Buste Paga" });
  }
};
