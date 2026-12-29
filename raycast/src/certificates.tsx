import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import type { Checked } from "../../src/domain/Certificate.ts";
import { mark } from "./certified.ts";
import { ask, show } from "./cli.ts";
import { useEye } from "./eye.ts";
import { euro, said } from "./figures.ts";

const Details = ({ one }: { readonly one: Checked }) => {
  // Sentences come with their amounts in them, and lose them while the app hides its own.
  const notes = [...new Set(one.amounts.flatMap(({ note }) => (note === "" ? [] : note)))];
  return (
    <List.Item.Detail
      markdown={[one.verdict, ...notes, ...one.notes].map(said).join("\n\n")}
      metadata={
        <List.Item.Detail.Metadata>
          {one.amounts.map((amount) => (
            <List.Item.Detail.Metadata.Label
              key={amount.name}
              title={amount.name}
              text={`${euro(amount.certified)} · ${mark(amount)}`}
            />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
};

const icon = ({ agrees }: Checked) =>
  agrees === null
    ? { source: Icon.Circle, tintColor: Color.SecondaryText }
    : agrees
      ? { source: Icon.CheckCircle, tintColor: Color.Green }
      : { source: Icon.Warning, tintColor: Color.Red };

export default function Certificates() {
  useEye();
  const { data, error, isLoading } = useCachedPromise(() => ask<ReadonlyArray<Checked>>("cu"));
  // The latest year first, as the payslips are.
  const found = (data ?? []).toReversed();
  const years = [...new Set(found.map(({ year }) => year))];
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={found.length > 0}
      searchBarPlaceholder="Un anno o un'azienda"
    >
      <List.EmptyView
        icon={Icon.Document}
        title={error ? "Non riesco a leggere le certificazioni" : "Nessuna Certificazione Unica"}
        description={
          error?.message ??
          "Aggiungi il PDF della CU con “Aggiungi buste paga”: l'app la mette accanto alle buste paga del suo anno."
        }
      />
      {years.map((year) => (
        <List.Section key={year} title={`Redditi del ${year}`}>
          {found
            .filter((one) => one.year === year)
            .map((one) => {
              const name = one.employer.name ?? one.employer.id;
              return (
                <List.Item
                  key={one.file}
                  id={one.file}
                  title={`CU ${one.form}`}
                  subtitle={name}
                  keywords={[String(one.year), String(one.form), ...name.split(/\s+/)]}
                  icon={icon(one)}
                  detail={<Details one={one} />}
                  actions={
                    <ActionPanel>
                      {one.month !== null && (
                        <Action
                          title={`Apri il ${one.year} in Buste Paga`}
                          icon={Icon.AppWindow}
                          onAction={() => show("year", one.month ?? undefined)}
                        />
                      )}
                      <Action.Open title="Apri il PDF" icon={Icon.Document} target={one.path} />
                      <Action.ShowInFinder
                        path={one.path}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                      />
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
