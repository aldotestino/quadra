import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import type { Listed } from "../../src/cli/Output.ts";
import type { Comparison } from "../../src/domain/Analysis.ts";
import type { Payslip } from "../../src/domain/Payslip.ts";
import { ask, askList, show } from "./cli.ts";
import { useEye } from "./eye.ts";
import { euro, euroSigned, hours, said } from "./figures.ts";
import { plain, titleOf, yearOf } from "./words.ts";

type Summary = typeof Listed.Type;

/** Lines that the employer pays to the pension fund, which the net leaves out. */
const OUTSIDE: ReadonlyArray<string> = ["memoEmployer", "memoTfr"];

const Lines = ({ items }: { readonly items: Payslip["items"] }) =>
  items.map(({ amount, label }, i) => (
    <List.Item.Detail.Metadata.Label key={i} title={label} text={euro(amount)} />
  ));

/** A payslip's figures at once, and its lines as soon as they are read. */
const Details = ({ slip }: { readonly slip: Summary }) => {
  const { data, isLoading } = useCachedPromise(
    (month: string) => ask<Payslip>("show", month),
    [slip.month],
  );
  const items = data?.items ?? [];
  const outside = items.filter(({ category }) => OUTSIDE.includes(category));
  return (
    <List.Item.Detail
      isLoading={isLoading}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Netto" text={euro(slip.net)} />
          <List.Item.Detail.Metadata.Label title="Lordo" text={euro(slip.gross)} />
          <List.Item.Detail.Metadata.Label title="Trattenute" text={euro(slip.deductions)} />
          {slip.ral !== null && (
            <List.Item.Detail.Metadata.Label title="RAL" text={euro(slip.ral)} />
          )}
          {slip.holidayHoursLeft !== null && (
            <List.Item.Detail.Metadata.Label
              title="Ferie rimaste"
              text={hours(slip.holidayHoursLeft)}
            />
          )}
          {slip.employer !== null && (
            <List.Item.Detail.Metadata.Label title="Azienda" text={slip.employer} />
          )}
          {!slip.reconciles && (
            <List.Item.Detail.Metadata.Label
              title="Da controllare"
              text="Le voci non tornano con il netto"
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            />
          )}
          <List.Item.Detail.Metadata.Separator />
          <Lines items={items.filter((item) => !outside.includes(item))} />
          {outside.length > 0 && (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Versato al fondo, fuori dal netto" />
              <Lines items={outside} />
            </>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
};

/** Why the net changed since the payslip before. */
const Changes = ({ month }: { readonly month: string }) => {
  useEye();
  const { data, isLoading } = useCachedPromise(
    (of: string) => ask<Comparison>("compare", of),
    [month],
  );
  const text = data && [
    `# ${euroSigned(data.effect)}`,
    `${titleOf(data.to)} rispetto a ${titleOf(data.from).toLowerCase()}: da ${euro(data.netBefore)} a ${euro(data.netAfter)}.`,
    ...data.reasons.map(
      ({ change, text }) =>
        `- **${plain(change.label)}**, ${euroSigned(change.effect)}. ${plain(said(text))}`,
    ),
    "",
    "| | Prima | Dopo | Effetto |",
    "|---|---:|---:|---:|",
    ...data.changes
      .filter(({ effect }) => effect !== 0)
      .map(
        ({ after, before, effect, label }) =>
          `| ${plain(label)} | ${euro(before)} | ${euro(after)} | ${euroSigned(effect)} |`,
      ),
  ];
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Cosa è cambiato, ${titleOf(month).toLowerCase()}`}
      markdown={text?.join("\n") ?? ""}
      actions={
        <ActionPanel>
          <Action
            title="Apri in Buste Paga"
            icon={Icon.AppWindow}
            onAction={() => show("changes", month)}
          />
        </ActionPanel>
      }
    />
  );
};

const Actions = ({ first, slip }: { readonly first: boolean; readonly slip: Summary }) => (
  <ActionPanel>
    <Action
      title="Apri in Buste Paga"
      icon={Icon.AppWindow}
      onAction={() => show("summary", slip.month)}
    />
    <Action.Open title="Apri il PDF" icon={Icon.Document} target={slip.path} />
    {!first && (
      <Action.Push
        title="Perché il netto è cambiato"
        icon={Icon.Switch}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
        target={<Changes month={slip.month} />}
      />
    )}
    <Action.CopyToClipboard
      title="Copia il netto"
      content={euro(slip.net)}
      shortcut={{ modifiers: ["cmd"], key: "c" }}
    />
    <Action.ShowInFinder path={slip.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
  </ActionPanel>
);

export default function Payslips() {
  useEye();
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, isLoading } = useCachedPromise(askList);
  const slips = (data ?? []).toReversed();
  const years = [...new Set(slips.map(({ month }) => yearOf(month)))];
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={slips.length > 0}
      onSelectionChange={setSelected}
      searchBarPlaceholder="Un mese, un anno o un'azienda"
    >
      <List.EmptyView
        icon={Icon.Receipt}
        title={error ? "Non riesco a leggere le buste paga" : "Nessuna busta paga"}
        description={error?.message ?? "Aggiungi un PDF con “Aggiungi buste paga”."}
      />
      {years.map((year) => (
        <List.Section key={year} title={String(year)}>
          {slips
            .filter(({ month }) => yearOf(month) === year)
            .map((slip) => (
              <List.Item
                key={slip.month}
                id={slip.month}
                title={titleOf(slip.month)}
                keywords={[slip.month, String(year), ...(slip.employer?.split(/\s+/) ?? [])]}
                accessories={[{ text: euro(slip.net) }]}
                // Each one runs the command, so only the one on screen does.
                {...(slip.month === selected && { detail: <Details slip={slip} /> })}
                actions={<Actions slip={slip} first={slip === slips.at(-1)} />}
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
