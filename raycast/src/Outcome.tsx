import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import type { Placed } from "../../src/cli/Output.ts";
import { ask, show } from "./cli.ts";
import { latestOf, together } from "./placed.ts";
import { plain, titleOf } from "./words.ts";

/** Runs `add` or `sync`, says what happened, and only replaces the PDFs that got a yes. */
export const Outcome = ({
  doing,
  words,
}: {
  readonly doing: string;
  readonly words: ReadonlyArray<string>;
}) => {
  /** What was done before the last yes, and the months it was about. */
  const [agreed, setAgreed] = useState<{
    readonly before: Placed;
    readonly months: ReadonlyArray<string>;
  }>();
  const only = agreed?.months.flatMap((month) => ["--only", month]) ?? [];
  const {
    data: last,
    error,
    isLoading,
  } = usePromise(
    (all: ReadonlyArray<string>) => ask<Placed>(...all),
    [agreed ? [...words, "--replace", ...only] : words],
    // The page says it.
    { onError: () => {} },
  );
  const settled = isLoading || error ? undefined : last;
  const data = settled && agreed ? together(agreed.before, settled) : (settled ?? agreed?.before);
  const waiting = settled ? (data?.waiting ?? []) : [];
  const latest = data && latestOf(data);

  const confirm = async () => {
    const yes = await confirmAlert({
      title: waiting.length === 1 ? "Sostituire il PDF?" : `Sostituire ${waiting.length} PDF?`,
      message: `${waiting.map(titleOf).join(", ")}. I vecchi PDF vanno nel Cestino.`,
      primaryAction: { title: "Sostituisci", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Annulla" },
    });
    if (yes && data) setAgreed({ before: data, months: waiting });
  };

  const text = isLoading
    ? doing
    : error
      ? [
          "# Non è andata",
          "",
          plain(error.message),
          // The first run did its part, even when the second fails.
          ...(agreed?.before.added ?? []).map((month) => `- ${titleOf(month)} aggiunta.`),
        ].join("\n")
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
