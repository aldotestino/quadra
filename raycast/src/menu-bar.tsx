import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { show } from "./cli.ts";
import { useEye, useLoading } from "./eye.ts";
import { euro, euroRounded, said } from "./figures.ts";
import { useOverview } from "./overview.ts";

const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

/** Only an icon in the menu bar, which everyone sees in a shared screen. Raycast runs this
 * again each time the menu opens, so its figures are read then and need no interval. */
export default function MenuBar() {
  const eye = useEye();
  const { data, error, isLoading } = useOverview();
  const { latest, next, toCheck = 0, year } = data ?? {};
  return (
    <MenuBarExtra
      icon={Icon.Receipt}
      isLoading={useLoading("menu-bar", eye, isLoading, data !== undefined)}
      tooltip="Buste Paga"
    >
      {error && <MenuBarExtra.Item title={error.message} />}
      {data && !latest && <MenuBarExtra.Item title="Nessuna busta paga" />}
      <MenuBarExtra.Section>
        {latest && (
          <MenuBarExtra.Item
            icon={Icon.BankNote}
            title={`${latest.title}: ${euro(latest.net)}`}
            subtitle={said(latest.note ?? "")}
            onAction={() => show("summary", latest.month)}
          />
        )}
        {latest && year && (
          <MenuBarExtra.Item
            icon={Icon.Calendar}
            title={`Netto del ${year.year}: ${euro(year.net)}`}
            subtitle={said(year.note)}
            onAction={() => show("year", latest.month)}
          />
        )}
        {next && (
          <MenuBarExtra.Item
            icon={Icon.LineChart}
            title={`Previsto per ${next.title.toLowerCase()}: ${euroRounded(next.net)}`}
            subtitle={said(next.note)}
            onAction={() => show("forecast")}
          />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {toCheck > 0 && (
          <MenuBarExtra.Item
            icon={Icon.Warning}
            title={`Da controllare: ${toCheck}`}
            onAction={() => show("overview")}
          />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Cerca buste paga…" onAction={launch("payslips")} />
        <MenuBarExtra.Item title="Cerca voci…" onAction={launch("lines")} />
        <MenuBarExtra.Item title="Aggiungi buste paga…" onAction={launch("add")} />
        <MenuBarExtra.Item title="Sincronizza con Deel" onAction={launch("sync")} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Apri Buste Paga" onAction={() => show("overview")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
