import { Action, ActionPanel, Icon, launchCommand, LaunchType } from "@raycast/api";
import type { View } from "../../src/domain/Control.ts";
import { show } from "./cli.ts";

/** What a figure of a widget does: it opens its page in the app. */
export const opens = (view: View, month?: string) => (
  <ActionPanel>
    <Action title="Apri in Buste Paga" icon={Icon.AppWindow} onAction={() => show(view, month)} />
    <Action
      title="Cerca buste paga"
      icon={Icon.MagnifyingGlass}
      onAction={() => launchCommand({ name: "payslips", type: LaunchType.UserInitiated })}
    />
  </ActionPanel>
);
