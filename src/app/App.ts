import { Schema } from "effect";
import { Gpui } from "effect-gpui";
import * as Desktop from "effect-gpui/desktop";
import { netOf, yearsOf } from "../domain/Analysis.ts";
import { DeelStatus } from "../domain/Deel.ts";
import { euro, hide, monthName, monthShort, monthTitle, withHidden } from "../domain/Format.ts";
import { monthKey, type Payslip, sum } from "../domain/Payslip.ts";
import { Subject } from "../domain/News.ts";
import { Installed } from "../domain/Plugin.ts";
import { checkCount, checks } from "./Checks.ts";
import { forecastView } from "./Forecast.ts";
import { linesNote, linesView } from "./Lines.ts";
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
import { summary } from "./Summary.ts";
import { type Theme, themeOf } from "./Theme.ts";
import { yearNote, yearView } from "./Year.ts";
import { button, type H, icon, segments, small, space } from "./Widgets.ts";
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

/** Moves the window when dragged, unlike the library's own `dragRegion()`. */
const titlebar = (h: H, style: Gpui.Style) => h.el("titlebar").prop("style", style);

const sidebar = (h: H, theme: Theme, model: Model) => {
  const entry = (
    key: string,
    name: string,
    value: string,
    selected: boolean,
    message: Message,
    glyph?: string,
    /** What the value warns about, in words. */
    warning?: string,
  ) => {
    const row = h.button
      .key(key)
      .label(warning === undefined ? `${name} ${value}` : `${name}, ${warning}`)
      .on("click", message)
      .hover({ bg: selected ? theme.selected : theme.hover })
      .style({
        flex: true,
        flex_none: true,
        justify_between: true,
        // Months line up with the names beside the icons.
        pl: glyph === undefined ? 34 : 10,
        pr: 10,
        h: 30,
        items_center: true,
        rounded: 8,
        text_size: 13,
        line_height: "18px",
        ...(selected && { bg: theme.selected, font_medium: true }),
      })
      .children(
        h.row
          .style({ gap: 9, flex_1: true, min_w: 0 })
          .children(
            glyph !== undefined && icon(h, glyph, selected ? theme.ink : theme.muted),
            h.div.style({ min_w: 0, flex_1: true, truncate: true }).children(name),
          ),
        h.div
          .style({
            ...small,
            flex_none: true,
            pl: 6,
            text_color: warning === undefined ? theme.muted : theme.down,
          })
          .children(value),
      );
    return warning === undefined ? row : row.tooltip(warning);
  };

  /** A payslip of a month that has more than one. The month is written once, on the first,
   * and each has its employer. */
  const shared = (slip: Payslip, first: boolean, selected: boolean) => {
    const month = monthShort(slip);
    const who = slip.tag ?? "";
    // On its own, so that it's on every row whose lines don't add up, whatever is cut.
    const warning = slip.reconciles ? "" : "⚠︎";
    return h.button
      .key(slip.key)
      .label(`${month}, ${who} ${warning} ${euro(netOf(slip))}`)
      .tooltip(who)
      .on("click", Message.ChoseMonth({ key: slip.key }))
      .hover({ bg: selected ? theme.selected : theme.hover })
      .style({
        flex: true,
        flex_none: true,
        justify_between: true,
        pl: 34,
        pr: 10,
        h: 30,
        items_center: true,
        rounded: 8,
        text_size: 13,
        line_height: "18px",
        ...(selected && { bg: theme.selected, font_medium: true }),
      })
      .children(
        h.row.style({ flex_1: true, min_w: 0 }).children(
          h.div.style({ w: 30, flex_none: true }).children(first ? month : ""),
          // An employer's name can be long.
          h.div
            .style({
              min_w: 0,
              flex_1: true,
              truncate: true,
              text_color: selected ? theme.ink : theme.muted,
            })
            .children(who),
          warning !== "" && h.div.style({ flex_none: true, pl: 4 }).children(warning),
        ),
        h.div
          .style({ ...small, flex_none: true, pl: 6, text_color: theme.muted })
          .children(euro(netOf(slip))),
      );
  };

  const shown = State.isMonthly(model.view) ? model.month : null;
  const recap = model.view === "year" ? State.shownYear(model) : undefined;
  const hides = model.hideAmounts ? "Mostra gli importi" : "Nascondi gli importi";
  const toCheck = State.toCheck(model).rows.length;

  /** A row of the list, and what it is called to find it. */
  const row = <Element>(key: string, element: Element) => ({ key, element });
  const rows = [
    // The overview has the list, whatever page is on screen.
    row(
      "overview",
      entry(
        "overview",
        "Panoramica",
        toCheck === 0 ? "" : `⚠︎ ${toCheck}`,
        model.view === "overview",
        Message.ChoseView({ view: "overview" }),
        "layout-dashboard",
        toCheck === 0 ? undefined : checkCount(toCheck),
      ),
    ),
    row(
      "forecast",
      entry(
        "forecast",
        "Previsione",
        "",
        model.view === "forecast",
        Message.ChoseView({ view: "forecast" }),
        "trending-up",
      ),
    ),
    row(
      "lines",
      entry(
        "lines",
        "Voci",
        "",
        model.view === "lines",
        Message.ChoseView({ view: "lines" }),
        "search",
      ),
    ),
    ...yearsOf(model.payslips)
      .toReversed()
      .flatMap((year) => {
        const slips = model.payslips.filter((slip) => slip.year === year).toReversed();
        const open = model.openYears.includes(year);
        const inside =
          recap === year || (shown !== null && slips.some((slip) => slip.key === shown));
        const chosen = recap === year;
        // The arrow shows and hides the months, and the year opens its own page.
        const header = h.row
          .key(`year-${year}`)
          .style({ flex_none: true, mt: 12, h: 30 })
          .children(
            h.button
              .key("months")
              .label(`${year}, ${open ? "nascondi i mesi" : "mostra i mesi"}`)
              .on("click", Message.ToggledYear({ year }))
              .hover({ bg: theme.hover })
              .style({
                flex: true,
                flex_none: true,
                items_center: true,
                justify_start: true,
                // Under the other icons.
                pl: 10,
                w: 28,
                h: 30,
                rounded: 8,
              })
              .children(icon(h, open ? "chevron-down" : "chevron-right", theme.muted)),
            h.button
              .key("page")
              .label(`Il ${year}, ${euro(sum(slips.map(netOf)))} netti`)
              .on("click", Message.ChoseYear({ year }))
              .hover({ bg: chosen ? theme.selected : theme.hover })
              .style({
                flex: true,
                flex_1: true,
                min_w: 0,
                items_center: true,
                justify_between: true,
                pl: 6,
                pr: 10,
                h: 30,
                rounded: 8,
                text_size: 13,
                ...(chosen && { bg: theme.selected }),
              })
              .children(
                h.div
                  .style({
                    font_medium: true,
                    // A closed year still shows that the month on screen is in it.
                    text_color: chosen || (inside && !open) ? theme.ink : theme.muted,
                  })
                  .children(String(year)),
                h.div
                  .style({ ...small, text_color: theme.muted })
                  .children(euro(sum(slips.map(netOf)))),
              ),
          );
        if (!open) return [row(`year-${year}`, header)];
        return [
          row(`year-${year}`, header),
          ...slips.map((slip, i) =>
            row(
              slip.key,
              slip.tag === null
                ? entry(
                    slip.key,
                    `${monthShort(slip)}${slip.reconciles ? "" : " ⚠︎"}`,
                    euro(netOf(slip)),
                    slip.key === shown,
                    Message.ChoseMonth({ key: slip.key }),
                  )
                : shared(
                    slip,
                    monthKey(slips[i - 1] ?? slip) !== monthKey(slip) || i === 0,
                    slip.key === shown,
                  ),
            ),
          ),
        ];
      }),
  ];
  // The row to keep in sight: the payslip on screen, or its year while its months are
  // hidden, or the page.
  const find = (key: string) => rows.findIndex((known) => known.key === key);
  const month = model.payslips.find((slip) => slip.key === shown);
  const at =
    recap !== undefined
      ? find(`year-${recap}`)
      : month === undefined
        ? find(model.view)
        : Math.max(find(month.key), find(`year-${month.year}`));

  return h
    .el("dropzone")
    .prop("title", "Rilascia qui i PDF")
    .prop("note", "Ogni busta paga va da sola nel suo mese")
    .prop("accent", theme.net)
    .prop("background", theme.sidebar)
    .prop("muted", theme.muted)
    .prop("style", {
      w: 232,
      flex: true,
      flex_col: true,
      flex_none: true,
      h_full: true,
      bg: theme.sidebar,
      border_r: 1,
      border_color: theme.line,
    })
    .children(
      titlebar(h, { h: 52, flex_none: true }),
      // Its rows are its own children, so that it can bring into sight the one that the
      // arrows, a chart or the command line choose.
      h
        .el("scroller")
        .key("mesi")
        .prop("shown", at < 0 ? null : { index: at, key: rows[at]?.key })
        .prop("style", {
          flex: true,
          flex_col: true,
          flex_1: true,
          min_h: 0,
          px: 12,
          pb: 12,
          gap: 1,
        })
        .children(rows.map(({ element }) => element)),
      h.column
        .style({ p: 12, gap: 8, flex_none: true, border_t: 1, border_color: theme.line })
        .children(
          h.row.style({ gap: 4 }).children(
            h.column
              .style({ flex_1: true, min_w: 0 })
              .children(
                entry(
                  "settings",
                  "Impostazioni",
                  "",
                  model.view === "settings",
                  Message.ChoseView({ view: "settings" }),
                  "settings",
                ),
              ),
            // To show the app to someone, or share the screen.
            button(h, theme, hides, Message.ToggledAmounts(), { quiet: true })
              .tooltip(hides)
              .style({ w: 30, px: 0, ...(model.hideAmounts && { bg: theme.selected }) })
              .children(icon(h, model.hideAmounts ? "eye-off" : "eye", theme.ink)),
          ),
          button(h, theme, "Aggiungi PDF", Message.RequestedFiles(), { primary: true }).children(
            h.row
              .style({ gap: 6 })
              .children(icon(h, "plus", "#FFFFFF"), h.div.children("Aggiungi PDF…")),
          ),
        ),
    );
};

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
    return slip === undefined ? [] : monthTitle(slip);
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
                  ? `Scarico Buste Paga ${found.version}. Quando è pronta, l'app si riavvia.`
                  : `È disponibile Buste Paga ${found.version}.`,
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
    ? [
        "Leggo le buste paga…",
        "Se macOS chiede l'accesso alla cartella Documenti, scegli Consenti.",
      ]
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
  const last = model.payslips.at(-1);
  const good = model.payslips.filter((known) => known.reconciles).length;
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
  const header = titlebar(h, {
    h: 76,
    px: space.page,
    flex: true,
    items_center: true,
    justify_between: true,
    flex_none: true,
  }).children(
    h.column
      .style({ flex_1: true, min_w: 0, h_full: true, justify_center: true, gap: 2 })
      .children(
        h.div
          .style({ text_size: 20, line_height: "26px", font_semibold: true })
          .children(month ? monthTitle(month) : place),
        h.div
          .style({ ...small, text_color: theme.muted })
          .children(
            month
              ? `Netto ${euro(netOf(month))} · ${month.reconciles ? "le voci tornano al centesimo" : "le voci non tornano con il netto"}`
              : model.view === "settings"
                ? "Cartella, aspetto, plugin e collegamenti"
                : model.view === "forecast"
                  ? "Una stima delle prossime buste paga, dalle tue e dalle regole fiscali"
                  : model.view === "lines"
                    ? linesNote(model)
                    : year !== undefined
                      ? yearNote(model.payslips.filter((known) => known.year === year))
                      : first !== undefined &&
                        last !== undefined &&
                        `Da ${monthName(first)} a ${monthName(last)} · ${good} su ${model.payslips.length} tornano al centesimo`,
          ),
      ),
    month &&
      segments(h, theme, [
        {
          name: "In breve",
          selected: model.view === "summary",
          message: Message.ChoseView({ view: "summary" }),
        },
        {
          name: "Cosa è cambiato",
          selected: model.view === "changes",
          message: Message.ChoseView({ view: "changes" }),
        },
        {
          name: "PDF e voci",
          selected: model.view === "pdf",
          message: Message.ChoseView({ view: "pdf" }),
        },
      ]),
    model.view === "lines" &&
      button(h, theme, "Esporta CSV", Message.ExportedLines())
        .tooltip("Tutte le voci di tutte le buste paga, per un foglio di calcolo")
        .children("Esporta CSV…"),
  );
  const notes = banners(h, theme, model).filter((note) => note !== false);
  return h.column.style({ flex_1: true, min_w: 0, h_full: true }).children(
    header,
    model.view === "pdf" && month
      ? h.column
          .key("pdf")
          .style({ flex_1: true, min_h: 0 })
          .children(
            notes.length > 0 &&
              h.column
                .style({ px: space.page, pb: space.cards, gap: 12, flex_none: true })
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
                  .style({ px: space.page, pb: space.cards, gap: 12, flex_none: true })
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
            bg: theme.background,
            text_color: theme.ink,
            font_family: ".SystemUIFont",
            text_size: 14,
            line_height: "20px",
          })
          .children(sidebar(h, theme, model), main(h, theme, model)),
    );
};

export const App = Gpui.component({
  name: "BustePaga",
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
    ChoseKeeps: ($, { keeps }) => State.salaryFrom($.model, { keeps }),
    EditedFundRate: ($, { text }) => $.evolve({ plan: { ...$.model.plan, fundRate: text } }),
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
  },

  // Every figure that is written while this runs is dots, when they are hidden.
  view: (h, model) => withHidden(model.hideAmounts, () => window(h, model)),
});
