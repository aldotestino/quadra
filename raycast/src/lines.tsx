import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import type { Line } from "../../src/cli/Output.ts";
import { search } from "../../src/domain/Search.ts";
import { ask, show } from "./cli.ts";
import { useEye } from "./eye.ts";
import { euro } from "./figures.ts";
import { titleOf } from "./words.ts";

const Details = ({ line }: { readonly line: Line }) => (
  <List.Item.Detail
    metadata={
      <List.Item.Detail.Metadata>
        <List.Item.Detail.Metadata.Label title={line.label} />
        <List.Item.Detail.Metadata.Label title="In tutto" text={euro(line.total)} />
        <List.Item.Detail.Metadata.Label title="Buste paga" text={String(line.payslips.length)} />
        <List.Item.Detail.Metadata.Label title="Tipo" text={line.kind} />
        {line.codes.length > 0 && (
          <List.Item.Detail.Metadata.Label title="Codice" text={line.codes.join(", ")} />
        )}
        <List.Item.Detail.Metadata.Separator />
        {line.payslips.toReversed().map(({ amount, month }) => (
          <List.Item.Detail.Metadata.Label key={month} title={titleOf(month)} text={euro(amount)} />
        ))}
      </List.Item.Detail.Metadata>
    }
  />
);

export default function Lines() {
  useEye();
  const [text, setText] = useState("");
  const { data, error, isLoading } = useCachedPromise(() => ask<ReadonlyArray<Line>>("lines"));
  const lines = data ?? [];
  // They come by kind already.
  const kinds = new Map(lines.map(({ category, kind }) => [category, kind]));
  const found = search(lines, text, Object.fromEntries(kinds));
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={found.length > 0}
      // The app's own search, so that the same words find the same lines.
      filtering={false}
      onSearchTextChange={setText}
      searchBarPlaceholder="Un nome, un codice o un tipo di voce"
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={error ? "Non riesco a leggere le buste paga" : "Nessuna voce con queste parole"}
        {...(error && { description: error.message })}
      />
      {[...kinds].map(([category, kind]) => (
        <List.Section key={category} title={kind}>
          {found
            .filter((line) => line.category === category)
            .map((line) => {
              const last = line.payslips.at(-1)?.month;
              return (
                <List.Item
                  key={line.label}
                  id={`${category}:${line.label}`}
                  title={line.label}
                  accessories={[{ text: euro(line.total) }]}
                  detail={<Details line={line} />}
                  actions={
                    <ActionPanel>
                      {last !== undefined && (
                        <Action
                          title={`Apri il PDF di ${titleOf(last).toLowerCase()}`}
                          icon={Icon.Document}
                          onAction={() => show("pdf", last)}
                        />
                      )}
                      <Action
                        title="Apri Voci in Buste Paga"
                        icon={Icon.AppWindow}
                        onAction={() => show("lines")}
                      />
                      <Action.CopyToClipboard title="Copia il totale" content={euro(line.total)} />
                    </ActionPanel>
                  }
                />
              );
            })}
        </List.Section>
      ))}
    </List>
  );
}
