import { Schema } from "effect";
import { Gpui } from "effect-gpui";
import * as Desktop from "effect-gpui/desktop";
import { DeelStatus } from "../domain/Deel.ts";
import { certificateTitle } from "../domain/Certificate.ts";
import { filedTitle } from "../domain/Filed.ts";
import { hide, monthTitle, withHidden } from "../domain/Format.ts";
import { Subject } from "../domain/News.ts";
import { Installed } from "../domain/Plugin.ts";
import { checks } from "./Checks.ts";
import { forecastView } from "./Forecast.ts";
import { header, titlebar } from "./Header.ts";
import { linesView } from "./Lines.ts";
import { MenuItem, messageOf } from "./Menu.ts";
import {
  Agents,
  DeelImport,
  Controlled,
  FinishedAction,
  initial,
  LoadedLibrary,
  Message,
  Model,
  NO_PLAN,
  Settings,
  UpdateCheck,
} from "./Model.ts";
import { changes, pdf } from "./Month.ts";
import { overview } from "./Overview.ts";
import { receive } from "./Receive.ts";
import { settings } from "./Settings.ts";
import * as State from "./State.ts";
import { sidebar } from "./Sidebar.ts";
import { summary } from "./Summary.ts";
import { words } from "./System.ts";
import { type Theme, themeOf } from "./Theme.ts";
import { yearView } from "./Year.ts";
import { button, type H, space } from "./Widgets.ts";
import { Extraction } from "../domain/Pdf.ts";

const onAppearance = receive(Schema.Boolean, (dark) => Message.ChangedAppearance({ dark }));
const onSettings = receive(Settings, (saved) => Message.LoadedSettings(saved));
const onDeel = receive(DeelStatus, (status) => Message.LoadedDeel(status));
const onDeelImport = receive(DeelImport, (result) => Message.FetchedFromDeel(result));
const onAgents = receive(Agents, (agents) => Message.FoundAgents({ agents }));
const onPlugins = receive(Installed, (installed) => Message.FoundPlugins({ installed }));
const onMenu = receive(MenuItem, (item) => messageOf[item]);
const onUpdate = receive(UpdateCheck, (check) => Message.FinishedUpdate(check));
const onClock = receive(Schema.Number, (now) => Message.ToldTime({ now }));
const onLibrary = receive(LoadedLibrary, (library) => Message.LoadedLibrary(library));
const onOffered = receive(Extraction, (files) => Message.OfferedFiles(files));
const onDone = receive(FinishedAction, (result) => Message.FinishedAction(result));
const onNews = receive(Schema.NullOr(Subject), (about) => Message.OpenedNews({ about }));
const onControl = receive(Controlled, (control) => Message.Controlled(control));

const banners = (h: H, theme: Theme, model: Model) => {
  const banner = (color: `#${string}`) =>
    h.row.style({
      flex_none: true,
      justify_between: true,
      gap: 16,
      px: space.parts,
      py: 12,
      rounded: 12,
      bg: theme.card,
      border: 1,
      border_color: color,
      text_size: 13,
    });
  const months = model.replacements.flatMap(({ name }) => {
    const slip = model.payslips.find((known) => known.file === name);
    const certificate = model.certificates.find((known) => known.file === name);
    const real = model.filed.find((known) => known.file === name);
    return slip !== undefined
      ? monthTitle(slip)
      : certificate !== undefined
        ? certificateTitle(certificate)
        : real !== undefined
          ? filedTitle(real)
          : [];
  });
  const bad = model.notices.some((notice) => notice.tone === "bad");
  const { busy, found } = model.update;
  return [
    (busy !== null || found !== null) &&
      banner(theme.net)
        .key("update")
        .children(
          h.div
            .style({ flex_1: true, min_w: 0 })
            .children(
              found === null
                ? "Cerco aggiornamenti…"
                : busy === "installing"
                  ? `Scarico Quadra ${found.version}. Quando è pronta, l'app si riavvia.`
                  : `È disponibile Quadra ${found.version}.`,
            ),
          found !== null &&
            busy === null &&
            h.row.style({ gap: space.controls }).children(
              button(h, theme, "Novità", Message.OpenedRelease()).children("Novità"),
              button(h, theme, "Non ora", Message.DismissedUpdate()).children("Non ora"),
              button(h, theme, "Aggiorna e riavvia", Message.ConfirmedUpdate(), {
                primary: true,
                disabled: !State.canUpdate(model),
              }).children("Aggiorna e riavvia"),
            ),
        ),
    model.replacements.length > 0 &&
      banner(theme.local)
        .key("replace")
        .children(
          h.div
            .style({ flex_1: true, min_w: 0 })
            .children(
              `${months.join(", ")}: c'è già un PDF diverso. Vuoi sostituirlo? Il vecchio file va nel Cestino.`,
            ),
          h.row.style({ gap: space.controls }).children(
            button(h, theme, "Annulla", Message.CancelledReplacements()).children("Annulla"),
            button(h, theme, "Sostituisci", Message.ConfirmedReplacements(), {
              primary: true,
            }).children("Sostituisci"),
          ),
        ),
    model.notices.length > 0 &&
      banner(bad ? theme.down : theme.up)
        .key("notices")
        .children(
          h.column
            .style({ flex_1: true, min_w: 0, gap: 4 })
            // Written when it happened, with its figures.
            .children(model.notices.map((notice) => h.div.children(hide(notice.text)))),
          button(h, theme, "Chiudi", Message.DismissedNotices()).children("OK"),
        ),
  ];
};

const empty = (h: H, theme: Theme, model: Model) => {
  const [title, note] = !model.loaded
    ? ["Leggo le buste paga…", words(model).permission]
    : model.folderError !== null
      ? ["Non riesco a leggere la cartella", `${model.folder}: ${model.folderError}`]
      : [
          "Nessuna busta paga",
          `Trascina qui il PDF di una busta paga italiana o spagnola. Verrà copiato in ${model.folder}.`,
        ];
  return h.column
    .style({ flex_1: true, items_center: true, justify_center: true })
    .children(
      h.column
        .style({ items_center: true, gap: 6, max_w: 420, pb: 52 })
        .children(
          h.svg
            .path("icons/inbox.svg")
            .style({ size: 32, mb: 8, flex_none: true, text_color: theme.muted }),
          h.div.style({ text_size: 15, font_semibold: true }).children(title),
          h.div.style({ text_size: 13, text_center: true, text_color: theme.muted }).children(note),
        ),
    );
};

const main = (h: H, theme: Theme, model: Model) => {
  const slip = State.selected(model);
  const year = model.view === "year" ? State.shownYear(model) : undefined;
  const place =
    model.view === "settings"
      ? "Impostazioni"
      : model.view === "forecast"
        ? "Previsione"
        : model.view === "lines"
          ? "Voci"
          : year !== undefined
            ? `Il tuo ${year}`
            : "Panoramica";
  const month = State.isMonthly(model.view) ? slip : undefined;
  const first = model.payslips[0];
  // The settings are the same without payslips, and long enough to scroll.
  if (first === undefined && model.view !== "settings") {
    return h.column
      .style({ flex_1: true, min_w: 0, h_full: true, px: space.page, gap: space.cards })
      .children(
        titlebar(h, { h: 52, flex_none: true }),
        ...banners(h, theme, model),
        // The overview that would say what was left out isn't there.
        checks(h, theme, model),
        empty(h, theme, model),
      );
  }
  const notes = banners(h, theme, model).filter((note) => note !== false);
  return h.column.style({ flex_1: true, min_w: 0, h_full: true }).children(
    header(h, theme, model, place, month),
    model.view === "pdf" && month
      ? h.column
          .key("pdf")
          .style({ flex_1: true, min_h: 0 })
          .children(
            notes.length > 0 &&
              h.column
                .style({ px: space.page, py: space.parts, gap: 12, flex_none: true })
                .children(...notes),
            pdf(h, theme, model, month),
          )
      : model.view === "lines"
        ? // Its two sides scroll on their own, like a PDF and its lines.
          h.column
            .key("lines")
            .style({ flex_1: true, min_h: 0 })
            .children(
              notes.length > 0 &&
                h.column
                  .style({ px: space.page, py: space.parts, gap: 12, flex_none: true })
                  .children(...notes),
              linesView(h, theme, model),
            )
        : h.column
            .key(month?.key ?? `${model.view}${year ?? ""}`)
            .id(`contenuto-${month?.key ?? `${model.view}${year ?? ""}`}`)
            .style({
              flex_1: true,
              min_h: 0,
              overflow_y_scroll: true,
              px: space.page,
              pt: 28,
              pb: space.page,
              gap: space.cards,
            })
            .children(
              ...notes,
              month
                ? model.view === "summary"
                  ? summary(h, theme, month)
                  : changes(h, theme, model, month)
                : model.view === "settings"
                  ? settings(h, theme, model)
                  : model.view === "forecast"
                    ? forecastView(h, theme, model)
                    : year !== undefined
                      ? yearView(h, theme, model, year)
                      : overview(h, theme, model),
            ),
  );
};

/** The one surface that pages are on. */
const panel = (h: H, theme: Theme) =>
  h.div.style({
    flex: true,
    flex_1: true,
    min_w: 0,
    my: 6,
    mr: 6,
    rounded: 10,
    border: 1,
    border_color: theme.line,
    bg: theme.background,
    shadow_xs: true,
  });

/** The whole window. Its "library" element is how the native side talks to the app. */
const window = (h: H, model: Model) => {
  const theme = themeOf(model.dark ?? false);
  return h
    .el("library")
    .prop("style", { size_full: true })
    .prop("actions", model.actions)
    .prop("status", State.statusOf(model))
    .on("appearance", onAppearance)
    .on("settings", onSettings)
    .on("library", onLibrary)
    .on("offered", onOffered)
    .on("deel", onDeel)
    .on("deel-imported", onDeelImport)
    .on("agents", onAgents)
    .on("plugins", onPlugins)
    .on("menu", onMenu)
    .on("update", onUpdate)
    .on("clock", onClock)
    .on("done", onDone)
    .on("control", onControl)
    .on("news", onNews)
    .children(
      model.dark !== null &&
        h.div
          .id("finestra")
          .tabStop(false)
          .focused(true)
          // The other shortcuts are in the menu bar.
          .keys({ keys: ["up", "down"] })
          .on("key_down", ({ keystroke }) =>
            Message.SteppedMonth({ by: keystroke === "up" ? 1 : -1 }),
          )
          .style({
            size_full: true,
            flex: true,
            bg: theme.sidebar,
            text_color: theme.ink,
            font_family: ".SystemUIFont",
            text_size: 14,
            line_height: "20px",
          })
          .children(sidebar(h, theme, model), panel(h, theme).children(main(h, theme, model))),
    );
};

export const App = Gpui.component({
  name: "Quadra",
  model: Model,
  message: Message,
  // The native side sends the folder again after a reload.
  restore: false,
}).make({
  init: () => initial,

  update: {
    ChangedAppearance: ($, { dark }) => $.evolve({ dark }),
    LoadedSettings: ($, saved) => State.restored($.model, saved),
    LoadedLibrary: ($, library) => State.loaded($.model, library),
    OfferedFiles: ($, files) => State.offered($.model, files),
    LoadedDeel: ($, status) => State.deelChecked($.model, status),
    FetchedFromDeel: ($, result) => State.deelImported($.model, result),
    FoundAgents: ($, { agents }) => $.evolve({ agents, connecting: null }),
    FoundPlugins: ($, { installed }) => $.evolve({ plugins: { ...$.model.plugins, installed } }),
    FinishedUpdate: ($, check) => State.updateFinished($.model, check),
    ToldTime: ($, { now }) => State.told($.model, now),
    FinishedAction: ($, { error, id }) => State.finished($.model, id, error),
    Controlled: ($, { request, seq }) => {
      const next = $.set(State.controlled($.model, seq, request));
      return request.type === "show" ? next.run(Desktop.Visible.set(true)) : next;
    },
    OpenedNews: ($, { about }) =>
      $.set(State.openNews($.model, about)).run(Desktop.Visible.set(true)),
    FailedEvent: ($, { error }) => $.evolve({ notices: [{ tone: "bad" as const, text: error }] }),

    ChoseView: ($, { view }) => State.visit($.model, view),
    ToggledYear: ($, { year }) => State.toggleYear($.model, year),
    ChoseYear: ($, { year }) => State.showYear($.model, year),
    ChoseMonth: ($, { key }) => State.select($.model, key),
    SearchedLines: ($, { text }) => $.evolve({ lines: { ...$.model.lines, search: text } }),
    ChoseLine: ($, { key }) => $.evolve({ lines: { ...$.model.lines, chosen: key } }),
    OpenedEntry: ($, { key, index }) => State.openEntry($.model, key, index),
    ExportedLines: ($) => State.exportLines($.model),
    SteppedMonth: ($, { by }) => State.stepMonth($.model, by),
    SteppedComparison: ($, { by }) => State.stepComparison($.model, by),
    ComparedYearAgo: ($) =>
      $.evolve({ compareWith: State.yearAgo($.model)?.key ?? $.model.compareWith }),
    ChoseSpan: ($, { span }) => $.evolve({ span }),
    ChoseMeasure: ($, { measure }) => $.evolve({ measure }),
    ToggledLines: ($) => $.evolve({ allLines: !$.model.allLines }),
    ChosePace: ($, { pace }) => $.evolve({ pace }),
    ChoseUnit: ($, { unit }) => $.evolve({ unit }),
    SplitYear: ($, { year }) => $.evolve({ splitYear: year }),
    ChoseCountry: ($, { country }) => State.chooseCountry($.model, country),
    EditedSalary: ($, { text }) => State.salaryFrom($.model, { ral: text }),
    EditedNet: ($, { text }) => State.salaryFrom($.model, { net: text }),
    EditedCost: ($, { text }) => State.salaryFrom($.model, { cost: text }),
    ChoseKeeps: ($, { keeps }) => State.salaryFrom($.model, { keeps }),
    EditedFundRate: ($, { text }) => $.evolve({ plan: { ...$.model.plan, fundRate: text } }),
    EditedDeclaration: ($, { field, text, year }) => State.declare($.model, year, field, text),
    ChoseResidence: ($, { country, year }) => State.reside($.model, year, country),
    SteppedPlan: ($, { by, field }) => State.stepPlan($.model, field, by),
    SearchedTown: ($, { text }) => $.evolve({ plan: { ...$.model.plan, search: text } }),
    ChoseTown: ($, { id }) => $.evolve({ plan: { ...$.model.plan, town: id, search: null } }),
    ChoseRegime: ($, { regime }) => State.chooseRegime($.model, regime),
    ClearedPlan: ($) => $.evolve({ plan: NO_PLAN }),
    ChoseAhead: ($, { key }) => $.evolve({ ahead: key }),
    ChoseTheme: ($, { theme }) => State.act({ ...$.model, theme }, { type: "theme", theme }),
    ChoseItem: ($, { index }) => $.evolve({ item: $.model.item === index ? null : index }),
    ReachedPage: ($, { page }) => $.evolve({ page }),
    TurnedPage: ($, { by }) => State.turn($.model, by),
    ChoseFit: ($, { fit }) => $.evolve({ fit }),
    Scaled: ($, { scale }) => $.evolve({ scale }),
    Zoomed: ($, { by }) => State.zoom($.model, by),
    Pinched: ($, { delta }) => State.scaleTo($.model, $.model.scale * (1 + delta)),

    CheckedDeel: ($) => State.checkDeel($.model),
    ImportedFromDeel: ($) => State.importFromDeel($.model),
    ConnectedAgent: ($, { id }) => State.connectAgent($.model, id),
    ChoseAutoSync: ($, { on }) => State.setAutoSync($.model, on),
    ChoseNotifications: ($, { on }) => State.setNotifications($.model, on),
    SwitchedPlugin: ($, { file, on }) => State.switchPlugin($.model, file, on),
    RemovedPlugin: ($, { file }) => State.removePlugin($.model, file),
    OpenedNodeSite: ($) => State.act($.model, { type: "open", path: "https://nodejs.org" }),
    CopiedText: ($, { text }) => State.act({ ...$.model, copied: text }, { type: "copy", text }),
    RequestedFiles: ($) => State.act($.model, { type: "choose" }),
    RequestedFolder: ($) => State.act($.model, { type: "choose-folder" }),
    OpenedFolder: ($) => State.act($.model, { type: "open", path: $.model.folder }),
    CheckedUpdate: ($) => State.checkUpdate($.model),
    ConfirmedUpdate: ($) => State.installUpdate($.model),
    DismissedUpdate: ($) => State.dismissUpdate($.model),
    OpenedRelease: ($) => {
      const release = $.model.update.found;
      return release ? State.act($.model, { type: "open", path: release.url }) : $.model;
    },
    ConfirmedReplacements: ($) => State.replace($.model),
    CancelledReplacements: ($) => State.decline($.model),
    ToggledAmounts: ($) => State.hideAmounts($.model, !$.model.hideAmounts),
    DismissedNotices: ($) => $.evolve({ notices: [] }),
    DismissedChecks: ($) => State.dismissChecks($.model),
    RestoredChecks: ($) => State.restoreChecks($.model),
    RevealedFile: ($) => {
      const slip = State.selected($.model);
      return slip ? State.act($.model, { type: "reveal", path: slip.path }) : $.model;
    },
    OpenedFile: ($) => {
      const slip = State.selected($.model);
      return slip ? State.act($.model, { type: "open", path: slip.path }) : $.model;
    },
    OpenedCertificate: ($, { file }) => {
      const found = $.model.certificates.find((certificate) => certificate.file === file);
      return found ? State.act($.model, { type: "open", path: found.path }) : $.model;
    },
  },

  // Every figure that is written while this runs is dots, when they are hidden.
  view: (h, model) => withHidden(model.hideAmounts, () => window(h, model)),
});
