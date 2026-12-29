import { Widget } from "@raycast/api";
import { euro, euroRounded } from "../../../src/domain/Format.ts";
import { opens } from "../opens.tsx";
import { useOverview } from "../overview.ts";

/** The latest net first: a narrow card has no room for the others. */
export default function OverviewWidget() {
  const { data, error, isLoading } = useOverview();
  const { latest, next, year } = data ?? {};
  return (
    <Widget.Stats isLoading={isLoading} actions={opens("overview")}>
      <Widget.EmptyState
        title={error ? "Non riesco a leggere le buste paga" : "Nessuna busta paga"}
        {...(error && { subtitle: error.message })}
      />
      {latest && (
        <Widget.Stats.Item
          id="latest"
          title={latest.title}
          value={euro(latest.net)}
          isStale={error !== undefined}
          {...(latest.note !== null && { tooltip: latest.note })}
          actions={opens("summary", latest.month)}
        />
      )}
      {latest && year && (
        <Widget.Stats.Item
          id="year"
          title={`Netto del ${year.year}`}
          value={euro(year.net)}
          isStale={error !== undefined}
          tooltip={year.note}
          actions={opens("year", latest.month)}
        />
      )}
      {next && (
        <Widget.Stats.Item
          id="next"
          title={`Previsto: ${next.title.toLowerCase()}`}
          value={euroRounded(next.net)}
          isStale={error !== undefined}
          tooltip={next.note}
          actions={opens("forecast")}
        />
      )}
    </Widget.Stats>
  );
}
