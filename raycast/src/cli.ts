import { closeMainWindow, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { Listed } from "../../src/cli/Output.ts";
import type { View } from "../../src/domain/Control.ts";

// Everything comes from the app's own command. Only types, and files without other imports,
// are taken from the app's code.

const DEFAULT = "/Applications/Quadra.app/Contents/Helpers/quadra";
/** Where it is in an app that was installed as Buste Paga, updated or not. */
const BEFORE = "/Applications/Buste Paga.app/Contents/MacOS/buste-paga";
const execute = promisify(execFile);

const OUTDATED = "Questa versione di Quadra è troppo vecchia per l'estensione. Aggiorna l'app.";

/** What to tell the person when the command fails. */
const reason = (error: unknown) => {
  const { code, stderr = "" } = error as { code?: unknown; stderr?: string };
  if (code === "ENOENT") {
    return "Non trovo l'app Quadra. Installala, o scrivi dov'è il comando nelle preferenze dell'estensione.";
  }
  if (/Unknown subcommand|Unrecognized flag/.test(stderr)) {
    return OUTDATED;
  }
  const said = stderr.split("\n").findLast((line) => /^(quadra|buste-paga): /.test(line));
  return said?.replace(/^[a-z-]+: /, "") ?? "Il comando quadra non ha risposto.";
};

const run = async (...words: ReadonlyArray<string>) => {
  const chosen = getPreferenceValues<{ command?: string }>().command?.trim() || DEFAULT;
  const command =
    chosen === DEFAULT && !existsSync(DEFAULT) && existsSync(BEFORE) ? BEFORE : chosen;
  try {
    const { stdout } = await execute(command, [...words], {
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

/** Every payslip. Version 1.1.0 lists them too, but without their PDFs. */
export const askList = async () => {
  const slips = await ask<ReadonlyArray<typeof Listed.Type>>("list");
  if (slips.some(({ path }) => (path as string | undefined) === undefined)) {
    throw new Error(OUTDATED);
  }
  return slips;
};

/** Shows something in the app's window, opening it if needed. */
export const show = async (view: View, month?: string) => {
  try {
    await run("open", ...(month === undefined ? [] : [month]), "--view", view);
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, { title: "Non riesco ad aprire Quadra" });
  }
};
