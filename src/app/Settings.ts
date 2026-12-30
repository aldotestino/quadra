import { type DeelStatus, INSTALL, LOGIN, NODE, nodeWorks, TOKEN } from "../domain/Deel.ts";
import { ago } from "../domain/Format.ts";
import { Message, type Model, type ThemeChoice } from "./Model.ts";
import { deelReady } from "./State.ts";
import { assistants, commandName, terminal } from "./Guide.ts";
import { hasMenuBar, signsInWithBrowser, words } from "./System.ts";
import type { Theme } from "./Theme.ts";
import {
  button,
  card,
  copyable,
  type H,
  heading,
  icon,
  segments,
  small,
  space,
} from "./Widgets.ts";

const CHOICES: ReadonlyArray<readonly [ThemeChoice, string, string]> = [
  ["system", "Sistema", "monitor"],
  ["light", "Chiaro", "sun"],
  ["dark", "Scuro", "moon"],
];

const appearance = (h: H, theme: Theme, model: Model) =>
  card(h)
    .key("theme")
    .children(
      h.row.style({ justify_between: true, gap: 16 }).children(
        heading(h, theme, "Tema", `Sistema segue l'aspetto scelto ${words(model).looks}.`),
        segments(
          h,
          theme,
          CHOICES.map(([choice, name, glyph]) => ({
            name,
            glyph,
            selected: model.theme === choice,
            message: Message.ChoseTheme({ theme: choice }),
          })),
        ),
      ),
    );

const folder = (h: H, theme: Theme, model: Model) =>
  card(h)
    .key("folder")
    .children(
      h.row.style({ justify_between: true, gap: 16 }).children(
        heading(
          h,
          theme,
          "Cartella delle buste paga",
          `${model.folder}. Se la cambi, i PDF che ci sono già restano dove sono.`,
        ),
        button(h, theme, "Cambia cartella", Message.RequestedFolder(), {
          disabled: model.deel.importing,
        }).children("Cambia…"),
      ),
      model.folderError !== null &&
        h.div
          .style({ text_size: 13, text_color: theme.down })
          .children(`Non riesco a leggere la cartella: ${model.folderError}`),
    );

/** One thing to set up, with the terminal command that does it. */
const step = (
  h: H,
  theme: Theme,
  model: Model,
  options: {
    readonly title: string;
    readonly note: string;
    readonly done: boolean;
    readonly command?: string;
  },
) => {
  const { command, done, note, title } = options;
  return h.row
    .key(title)
    .style({ gap: 12, items_start: true, pt: space.parts, border_t: 1, border_color: theme.line })
    .children(
      h.div
        .style({ pt: 2, flex_none: true })
        .children(icon(h, done ? "circle-check" : "circle", done ? theme.up : theme.muted)),
      h.column
        .style({ flex_1: true, min_w: 0, gap: 10 })
        .children(
          h.column
            .style({ gap: 3 })
            .children(
              h.div.style({ text_size: 13, font_medium: true }).children(title),
              h.div.style({ ...small, text_color: theme.muted }).children(note),
            ),
          !done &&
            command !== undefined &&
            copyable(h, theme, command, model.copied === command).style({ max_w: 560 }),
        ),
    );
};

/** What to do before the first import, until someone is signed in. */
const setup = (h: H, theme: Theme, model: Model, status: DeelStatus) => {
  const { node, version } = status;
  const installed = version !== null;
  const browser = signsInWithBrowser(model);
  return h.column.style({ gap: space.parts }).children(
    h.column
      .style({ gap: 3 })
      .children(
        h.div.style({ text_size: 13, font_medium: true }).children("Cosa serve"),
        h.div
          .style({ ...small, text_color: theme.muted })
          .children(
            "Un contratto da dipendente con Deel e un'azienda abilitata alle sue API. Se l'accesso viene rifiutato, chiedi a chi gestisce Deel in azienda.",
          ),
      ),
    step(h, theme, model, {
      title: `1. Node.js ${NODE} o successivo`,
      // Deel's command also comes in a version that works without it.
      done: nodeWorks(node) || installed,
      note:
        node === null
          ? "Serve per il comando npm. Scaricalo da nodejs.org."
          : nodeWorks(node)
            ? `Installato: versione ${node}.`
            : `Hai la versione ${node}, troppo vecchia. Aggiornalo da nodejs.org.`,
    }),
    !installed &&
      !nodeWorks(node) &&
      h.row
        .style({ pl: 27 })
        .children(
          button(h, theme, "Apri nodejs.org", Message.OpenedNodeSite()).children("Apri nodejs.org"),
        ),
    step(h, theme, model, {
      title: "2. Installa la CLI di Deel",
      done: installed,
      note: installed
        ? `Installata: versione ${version}.`
        : "Incolla questo comando nel Terminale.",
      command: INSTALL,
    }),
    step(
      h,
      theme,
      model,
      browser
        ? {
            title: "3. Accedi a Deel",
            done: false,
            note: "Incolla questo comando nel Terminale e approva l'accesso nel browser. Poi premi Controlla di nuovo.",
            command: LOGIN,
          }
        : { title: "3. Accedi a Deel", done: false, note: TOKEN },
    ),
    h.div
      .style({ ...small, text_color: theme.muted })
      .children(
        browser
          ? "Con questo comando l'accesso è in sola lettura e resta nel Portachiavi del Mac: Quadra non lo vede."
          : "Il token resta nel tuo account di Windows, dove i tuoi programmi possono leggerlo. Quadra lo lascia alla CLI di Deel.",
      ),
  );
};

/** A choice that is on or off. `remove` adds a button that moves it to the Trash. */
const toggle = (
  h: H,
  theme: Theme,
  options: {
    readonly name: string;
    readonly note: string;
    readonly on: boolean;
    readonly change: (on: boolean) => Message;
    readonly remove?: Message;
  },
) => {
  const { change, name, note, on, remove } = options;
  return h.row
    .key(name)
    .style({
      justify_between: true,
      gap: 16,
      pt: space.parts,
      border_t: 1,
      border_color: theme.line,
    })
    .children(
      h.column
        .style({ gap: 3, min_w: 0, flex_1: true })
        .children(
          h.div.style({ text_size: 13, font_medium: true }).children(name),
          h.div.style({ ...small, text_color: theme.muted }).children(note),
        ),
      remove !== undefined &&
        button(h, theme, `Sposta ${name} nel Cestino`, remove, { quiet: true })
          .tooltip("Sposta nel Cestino")
          .children(icon(h, "trash", theme.muted)),
      // The toolkit's switch works but has no look of its own.
      h.switch
        .label(name)
        .checked(on)
        .on("change", change)
        .style({
          w: 38,
          h: 22,
          p: 2,
          flex: true,
          flex_none: true,
          items_center: true,
          ...(on ? { justify_end: true } : { justify_start: true }),
          rounded_full: true,
          bg: on ? theme.net : theme.selected,
        })
        .children(h.div.style({ size: 18, flex_none: true, rounded_full: true, bg: "#FFFFFF" })),
    );
};

const autoSync = (h: H, theme: Theme, model: Model) => {
  const { auto, checkedAt, importing, now } = model.deel;
  const last =
    checkedAt === null || now === null ? "" : ` Ultimo controllo: ${ago(now - checkedAt)}.`;
  return toggle(h, theme, {
    name: "Sincronizzazione automatica",
    note:
      auto && importing
        ? "Cerco buste paga nuove…"
        : `Cerca buste paga nuove quando apri l'app e una volta al giorno, anche se è chiusa.${auto ? last : ""}`,
    on: auto,
    change: (on) => Message.ChoseAutoSync({ on }),
  });
};

const notifications = (h: H, theme: Theme, model: Model) =>
  toggle(h, theme, {
    name: "Notifiche",
    note: "Ti avvisa quando arriva una busta paga, con il netto, o una Certificazione Unica, e quando devi accedere di nuovo a Deel.",
    on: model.deel.notifications,
    change: (on) => Message.ChoseNotifications({ on }),
  });

const deel = (h: H, theme: Theme, model: Model) => {
  const { checking, importing, notice, status } = model.deel;
  const ready = deelReady(model);
  const account = status?.account ?? null;
  const problem = status?.error ?? null;
  const connected =
    account !== null
      ? `Connesso come ${[account.name, account.organization].filter((part) => part !== "").join(", ")}. `
      : "";
  const said = notice ?? (problem === null ? null : { tone: "bad" as const, text: problem });

  return card(h)
    .key("deel")
    .children(
      h.row.style({ justify_between: true, gap: 16 }).children(
        heading(
          h,
          theme,
          "Deel",
          `${connected}Scarica le buste paga e le Certificazioni Uniche che non hai ancora.`,
        ),
        h.row.style({ gap: space.controls, flex_none: true }).children(
          button(h, theme, "Controlla di nuovo", Message.CheckedDeel(), {
            disabled: checking || importing,
          }).children(checking ? "Controllo…" : "Controlla di nuovo"),
          button(h, theme, "Importa buste paga", Message.ImportedFromDeel(), {
            primary: true,
            disabled: !ready || importing,
          }).children(importing ? "Scarico…" : "Importa buste paga"),
        ),
      ),
      said !== null &&
        h.div
          .style({ text_size: 13, text_color: said.tone === "good" ? theme.up : theme.down })
          .children(said.text),
      (account !== null || model.deel.auto) && autoSync(h, theme, model),
      // They are only about what the automatic sync finds.
      model.deel.auto && notifications(h, theme, model),
      status !== null && account === null && setup(h, theme, model, status),
    );
};

/** What a plugin does, under its name. */
const pluginNote = (model: Model, file: string, on: boolean) => {
  if (!on) return "Disattivato. I PDF restano nella cartella.";
  if (model.plugins.reading) return "Rileggo le buste paga…";
  const use = model.plugins.uses.find((known) => known.file === file);
  if (use !== undefined && use.error !== null) {
    // The rest is where in the code.
    return `Non funziona: ${use.error.split("\n")[0]}`;
  }
  if (use === undefined || use.read + use.failed === 0)
    return "Nessun PDF nella cartella è per questo plugin.";
  const read = use.read === 1 ? "Legge una busta paga." : `Legge ${use.read} buste paga.`;
  return use.failed === 0 ? read : `${read} PDF che non riesce a leggere: ${use.failed}.`;
};

const plugins = (h: H, theme: Theme, model: Model) => {
  const { installed } = model.plugins;
  return card(h)
    .key("plugins")
    .children(
      heading(
        h,
        theme,
        "Plugin",
        installed.length === 0
          ? `Leggono le buste paga che l'app non conosce. Non ne hai: si aggiungono dal Terminale, con ${commandName(model)} plugin add.`
          : "Leggono le buste paga che l'app non conosce. Se ne disattivi uno, l'app fa senza finché non lo riattivi.",
      ),
      ...installed.map(({ file, on }) =>
        toggle(h, theme, {
          name: file,
          note: pluginNote(model, file, on),
          on,
          change: (next) => Message.SwitchedPlugin({ file, on: next }),
          remove: Message.RemovedPlugin({ file }),
        }),
      ),
    );
};

/** Where there's no menu bar to ask from. What it finds shows on top of the page. */
const updates = (h: H, theme: Theme, model: Model) =>
  card(h)
    .key("updates")
    .children(
      h.row.style({ justify_between: true, gap: 16 }).children(
        heading(h, theme, "Aggiornamenti", "L'app li cerca solo quando glielo chiedi."),
        button(h, theme, "Cerca aggiornamenti", Message.CheckedUpdate(), {
          disabled: model.update.busy !== null,
        }).children(model.update.busy === "checking" ? "Cerco…" : "Cerca aggiornamenti"),
      ),
    );

export const settings = (h: H, theme: Theme, model: Model) =>
  h.column
    .key("settings")
    .style({ gap: space.cards, flex_none: true })
    .children(
      folder(h, theme, model),
      appearance(h, theme, model),
      deel(h, theme, model),
      plugins(h, theme, model),
      assistants(h, theme, model),
      terminal(h, theme, model),
      !hasMenuBar(model) && updates(h, theme, model),
    );
