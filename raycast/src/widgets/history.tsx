import { Color, Widget } from "@raycast/api";
import { useEye, useLoading } from "../eye.ts";
import { euro, euroRounded, shares } from "../figures.ts";
import { opens } from "../opens.tsx";
import { useOverview } from "../overview.ts";

/** `2026-12`, as the time its point is drawn at. A month without payslips keeps its room. */
const timeOf = (month: string) => new Date(`${month}-01T00:00:00Z`);

export default function HistoryWidget() {
  const eye = useEye();
  const { data, error, isLoading } = useOverview();
  const { history = [], latest } = data ?? {};
  const average = history.reduce((all, { net }) => all + net, 0) / Math.max(history.length, 1);
  // The line and its average as they are drawn: without their amounts while they are hidden.
  const [line, ...drawn] = shares([average, ...history.map(({ net }) => net)]);
  return (
    <Widget.Charts
      isLoading={useLoading("history", eye, isLoading, data !== undefined)}
      actions={opens("overview")}
    >
      <Widget.EmptyState
        title={error ? "Non riesco a leggere le buste paga" : "Nessuna busta paga"}
        {...(error && { subtitle: error.message })}
      />
      {latest && (
        <Widget.Charts.Item
          id="history"
          title="Netto"
          accessories={[
            { text: euro(latest.net), tooltip: latest.title },
            {
              text: `media ${euroRounded(average)}`,
              tooltip: "La linea tratteggiata: la media dei mesi nel grafico",
            },
          ]}
          color={Color.Blue}
          points={history.map(({ month }, i) => ({ time: timeOf(month), value: drawn[i] ?? 0 }))}
          referenceLine={line ?? 0}
          actions={opens("overview")}
        />
      )}
    </Widget.Charts>
  );
}
