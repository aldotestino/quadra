import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import type { Placed } from "../../src/cli/Output.ts";
import { ask, show } from "./cli.ts";
import { plain, titleOf } from "./words.ts";

/** Runs `add` or `sync`, says what happened, and only replaces a PDF after a yes. */
export const Outcome = ({
  doing,
  words,
}: {
  readonly doing: string;
  readonly words: ReadonlyArray<string>;
}) => {
  const [replace, setReplace] = useState(false);
  const { data, error, isLoading } = usePromise(
    (all: ReadonlyArray<string>) => ask<Placed>(...all),
    [replace ? [...words, "--replace"] : words],
    // The page says it.
    { onError: () => {} },
  );
  const waiting = isLoading ? [] : (data?.waiting ?? []);
  const latest = [...(data?.added ?? []), ...(data?.replaced ?? [])].toSorted().at(-1);

  const confirm = async () => {
    const yes = await confirmAlert({
      title: waiting.length === 1 ? "Sostituire il PDF?" : `Sostituire ${waiting.length} PDF?`,
      message: `${waiting.map(titleOf).join(", ")}. I vecchi PDF vanno nel Cestino.`,
      primaryAction: { title: "Sostituisci", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Annulla" },
    });
    if (yes) setReplace(true);
  };

  const text = isLoading
    ? doing
    : error
      ? `# Non è andata\n\n${plain(error.message)}`
      : [
          ...(data?.messages ?? []).map((message) => `- ${plain(message)}`),
          ...(waiting.length > 0 ? ["", "Premi ↵ per sostituire i PDF diversi."] : []),
        ].join("\n");
  return (
    <Detail
      isLoading={isLoading}
      markdown={text}
      actions={
        <ActionPanel>
          {waiting.length > 0 && (
            <Action
              title="Sostituisci…"
              icon={Icon.Switch}
              style={Action.Style.Destructive}
              onAction={confirm}
            />
          )}
          {!isLoading && (
            <Action
              title="Apri in Buste Paga"
              icon={Icon.AppWindow}
              onAction={() => (latest === undefined ? show("overview") : show("summary", latest))}
            />
          )}
        </ActionPanel>
      }
    />
  );
};
