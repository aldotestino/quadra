import { type AgentId, Message, type Model } from "./Model.ts";
import type { Theme } from "./Theme.ts";
import { button, card, copyable, type H, heading, icon, space } from "./Widgets.ts";

// How to use the payslips outside the window.

/** The command's name in the terminal. On a Mac that updated itself from Buste Paga, the link
 * that is there has the old name, which works for both. */
export const commandName = ({ system }: Model) =>
  system.command.includes("/Buste Paga.app/") ? "buste-paga" : "quadra";
/** For assistants the app can't connect by itself. They get the command's full
 * path, because apps don't search `~/.local/bin`. */
const configuration = (command: string) =>
  JSON.stringify({ mcpServers: { quadra: { command, args: ["mcp"] } } }, null, 2);

const NAMES: Record<AgentId, string> = {
  claude: "Claude Code",
  codex: "Codex",
  opencode: "OpenCode",
  vscode: "VS Code",
};

export const assistants = (h: H, theme: Theme, model: Model) => {
  const content = (glyph: string, color: Theme["ink"], name: string) =>
    h.row.style({ gap: 6 }).children(icon(h, glyph, color), h.div.children(name));
  const text = configuration(model.system.command);
  const copied = model.copied === text;

  return card(h)
    .key("assistants")
    .children(
      heading(
        h,
        theme,
        "Assistenti AI",
        "Collegane uno, riavvialo e chiedigli delle tue buste paga. Quello che legge arriva anche all'azienda che lo fornisce.",
      ),
      h.row.style({ flex_wrap: true, gap: space.controls }).children(
        ...(model.agents ?? []).map(({ connected, id }) => {
          const name = NAMES[id];
          return connected
            ? h.row
                .key(id)
                .label(`${name}, collegato`)
                .style({ h: 30, px: 12, rounded: 8, text_size: 13, bg: theme.hover })
                .children(content("check", theme.up, name))
            : button(h, theme, `Collega ${name}`, Message.ConnectedAgent({ id }), {
                disabled: model.connecting !== null,
              })
                .key(id)
                .tooltip(`Collega ${name}`)
                .children(
                  content("plus", theme.muted, model.connecting === id ? "Collego…" : name),
                );
        }),
        button(h, theme, "Copia la configurazione MCP", Message.CopiedText({ text }), {
          quiet: true,
        })
          .key("others")
          .tooltip("Copia la configurazione MCP, per esempio per Claude Desktop o Cursor")
          .children(
            copied
              ? content("check", theme.up, "Configurazione copiata")
              : content("copy", theme.muted, "Copia configurazione"),
          ),
      ),
    );
};

export const terminal = (h: H, theme: Theme, model: Model) => {
  const help = `${commandName(model)} --help`;
  return card(h)
    .key("terminal")
    .children(
      h.row
        .style({ justify_between: true, gap: 16 })
        .children(
          heading(h, theme, "Riga di comando", "Le stesse informazioni, anche dal Terminale."),
          copyable(h, theme, help, model.copied === help).style({ flex_none: true }),
        ),
    );
};
