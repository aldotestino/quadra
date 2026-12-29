import {
  Action,
  ActionPanel,
  Form,
  getSelectedFinderItems,
  Icon,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Outcome } from "./Outcome.tsx";

/** The PDFs selected in Finder. None when it isn't the app in front. */
const selected = async () => {
  try {
    const items = await getSelectedFinderItems();
    return items.map(({ path }) => path).filter((path) => path.toLowerCase().endsWith(".pdf"));
  } catch {
    return [];
  }
};

export default function Add() {
  const { push } = useNavigation();
  const { data, isLoading } = usePromise(selected);
  const [chosen, setChosen] = useState<Array<string>>();
  const [problem, setProblem] = useState<string>();
  const files = chosen ?? data ?? [];
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Aggiungi"
            icon={Icon.PlusCircle}
            onSubmit={() => {
              if (files.length === 0) return setProblem("Scegli almeno un PDF");
              push(<Outcome doing="Leggo i PDF…" words={["add", ...files]} />);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="PDF"
        info="Vengono copiati nella cartella delle buste paga. Gli originali restano dove sono."
        value={files}
        onChange={(paths) => {
          setChosen(paths);
          setProblem(undefined);
        }}
        {...(problem !== undefined && { error: problem })}
      />
    </Form>
  );
}
