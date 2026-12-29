import { Color, Widget } from "@raycast/api";
import { euro, euroRounded } from "../../../src/domain/Format.ts";
import { opens } from "../opens.tsx";
import { useOverview } from "../overview.ts";

/** `2026-12`, as the time its point is drawn at. A month without payslips keeps its room. */
const timeOf = (month: string) => new Date(`${month}-01T00:00:00Z`);

export default function HistoryWidget() {
  const { data, error, isLoading } = useOverview();
  const { history = [], latest } = data ?? {};
  const average = history.reduce((all, { net }) => all + net, 0) / Math.max(history.length, 1);
  return (
    <Widget.Charts isLoading={isLoading} actions={opens("overview")}>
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
          points={history.map(({ month, net }) => ({ time: timeOf(month), value: net }))}
          referenceLine={average}
          actions={opens("overview")}
        />
      )}
    </Widget.Charts>
  );
}
