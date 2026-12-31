import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import { HIDDEN, number } from "../../src/domain/Format.ts";
import { search } from "../../src/domain/Search.ts";
import { PAGE } from "../paper.ts";
import { covered, type H, Message, type Page } from "./Model.ts";
import { Dither, Drag, DrawRibbons, RunApp } from "./Mounts.ts";

// The pieces of the page. Each is only the thing itself: `Layout.ts` says where it goes.

export const REPOSITORY = "https://github.com/aldotestino/quadra";
const RELEASES = `${REPOSITORY}/releases/latest`;

/** A sentence with its amounts, which the eye can hide. */
export const words = ({ h, model }: Pick<Page, "h" | "model">, text: string) =>
  text
    .split(/([+−]?\d[\d.]*(?:,\d+)?)(?=\s?€)/g)
    .map((part, i) =>
      i % 2 === 0
        ? part.replace(/^\s?€/, "\u00a0€")
        : h.span.class("f").children(model.hidden ? HIDDEN : part),
    );
export const euro = (page: Pick<Page, "h" | "model">, value: number, decimals = 0) =>
  words(page, `${number(value, decimals, true)} €`);

// Icons and logos

const MAC =
  "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701";
const WINDOWS = "M2 2h9.5v9.5H2zM12.5 2H22v9.5h-9.5zM2 12.5h9.5V22H2zM12.5 12.5H22V22h-9.5z";
export const logo = <M>(h: Html.H<M>, system: "mac" | "windows") =>
  h.svg
    .class(`logo ${system}`)
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(h.path.attr("d", system === "mac" ? MAC : WINDOWS));

/** Lucide's, under the license in `assets/icons/LICENSE`. */
const ICONS = {
  eye: [
    "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  ],
  "eye-off": [
    "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
    "M14.084 14.158a3 3 0 0 1-4.242-4.242",
    "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
    "m2 2 20 20",
  ],
  check: ["M20 6 9 17l-5-5"],
  plus: ["M5 12h14", "M12 5v14"],
  copy: [
    "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2",
    "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
  ],
  search: ["m21 21-4.34-4.34", "M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16"],
} as const;
export const icon = <M>(h: Html.H<M>, name: keyof typeof ICONS) =>
  h.svg
    .class("icon")
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(...ICONS[name].map((d) => h.path.attr("d", d)));

// Buttons

export const download = <M>(h: Html.H<M>, size: "" | "small" = "") =>
  h.a
    .class(`button ${size}`)
    .attr("href", RELEASES)
    .children(
      logo(h, "mac"),
      logo(h, "windows"),
      h.b.children(
        "Scarica",
        size === "" && h.i.class("mac").children(" per Mac"),
        size === "" && h.i.class("windows").children(" per Windows"),
      ),
    );
const eyeName = (hidden: boolean) => (hidden ? "Mostra gli importi" : "Nascondi gli importi");
export const eye = ({ h, model }: Page) =>
  h.button
    .class("eye")
    .attrs({
      type: "button",
      "aria-pressed": String(model.hidden) as "true" | "false",
      "aria-label": eyeName(model.hidden),
      title: eyeName(model.hidden),
    })
    .on("click", Message.ClickedEye())
    .children(icon(h, model.hidden ? "eye-off" : "eye"));

const brand = <M>(h: Html.H<M>, home: string) =>
  h.a
    .class("brand")
    .attr("href", home === "" ? "#top" : home)
    .children(h.img.attrs({ src: "icon.png", alt: "", width: "32", height: "32" }), "Quadra");

/** The parts of the first page. */
export const SECTIONS = [
  ["#app", "L’app"],
  ["#funzioni", "Funzioni"],
  ["#privacy", "Privacy"],
  ["#faq", "FAQ"],
] as const;
/** `home` is where the first page is, from another one. */
export const bar = <M>(h: Html.H<M>, links: typeof SECTIONS, home = "") =>
  h.header
    .class("bar")
    .children(
      brand(h, home),
      h.nav
        .attr("aria-label", "Sezioni")
        .children(
          ...links.map(([href, name]) => h.a.attr("href", `${home}${href}`).children(name)),
        ),
      download(h, "small"),
    );
export const skip = <M>(h: Html.H<M>) =>
  h.a.class("skip").attr("href", "#contenuto").children("Vai al contenuto");

// The app

/** The app, over a picture of it that is there before it is. */
export const app = ({ h, model }: Page) =>
  h.div
    .class(`film ${model.running ? "running" : ""}`)
    .attr("data-film", "")
    .children(
      h.picture.children(
        h.source.attrs({ media: "(prefers-color-scheme: dark)", srcset: "shots/start-dark.webp" }),
        h.img.attrs({
          src: "shots/start-light.webp",
          width: "1240",
          height: "860",
          alt: "La Panoramica dell’app: il netto dell’ultimo mese in grande e, sotto, un grafico dei mesi divisi tra netto, contributi, fondo pensione, IRPEF e addizionali.",
        }),
      ),
      h.div.class("running-app").onMount(
        RunApp({
          scene: model.scene,
          at: model.at,
          hidden: covered(model),
          drops: model.drops,
          dragging: model.dragging,
        }).pipe(Mount.map((report) => Message.ReportedApp(report))),
      ),
    );

// Paper

const grayOf = (gray: number) =>
  `rgb(${Array(3)
    .fill(Math.round(gray * 255))
    .join()})`;

/** The last payslip, as it is printed. */
export const paper = ({ data, h, model }: Page) =>
  h.svg
    .class("sheet")
    .attrs({
      viewBox: `0 0 ${PAGE.width} ${PAGE.height}`,
      role: "img",
      "aria-label": `Una busta paga inventata, di ${data.month}`,
    })
    .children(
      ...data.paper.rules.map((y) =>
        h.path.attrs({
          d: `M27 ${PAGE.height - y}H568`,
          stroke: grayOf(0.85),
          "stroke-width": ".5",
        }),
      ),
      ...data.paper.texts.map(({ bold, end, gray, size, text, x, y }) => {
        const isFigure = /^[\d.,()\s%€]+$/.test(text);
        return h.svgText
          .attrs({
            x: (isFigure ? end : x).toFixed(1),
            y: String(PAGE.height - y),
            "font-size": String(size),
            fill: grayOf(gray),
            ...(bold && { "font-weight": "700" }),
            ...(isFigure && { "text-anchor": "end" }),
          })
          .children(model.hidden ? text.replace(/\d[\d.]*,\d+(?!\d|\s?%)/g, HIDDEN) : text);
      }),
    );

/** A payslip to add to the app: dragged there, or with a click. */
export const loose = (page: Page) => {
  const { h, model } = page;
  return h.button
    .class(`loose ${model.added || model.drops > 0 ? "gone" : ""}`)
    .attrs({
      type: "button",
      "aria-label": "Aggiungi all’app la busta paga di dicembre 2026",
    })
    .disabled(model.added)
    .onMount(
      Drag().pipe(
        Mount.map(({ dropped, over }) =>
          dropped ? Message.DroppedPayslip() : Message.MovedPayslip({ over }),
        ),
      ),
    )
    .children(paper(page), h.span.children("2026-12.pdf"));
};

/** The lines as they are printed, the ribbons, and what the app says of them. */
export const translation = (page: Page) => {
  const { data, h, model } = page;
  const on = (part: number) => (model.part === part ? "on" : "");
  const point = (part: number) => Message.PointedAtPart({ part });
  return h.div
    .class(`translation ${model.part === null ? "" : "pointing"}`)
    .on("pointerleave", Message.PointedAtPart({ part: null }))
    .children(
      h.div.class("printed").children(
        h.p.class("top").children(h.b.children(data.employer), h.span.children(data.month)),
        h.ol.children(
          ...data.lines.map(({ amount, code, label, part, value }) =>
            h.li
              .class(on(part))
              .attrs({ "data-line": String(part), "data-amount": String(value) })
              .on("pointerenter", point(part))
              .children(
                h.code.children(code),
                h.span.children(label),
                h.b.children(...words(page, amount)),
              ),
          ),
        ),
        h.p
          .class("bottom")
          .children(h.span.children("NETTO DEL MESE"), h.b.children(...words(page, data.net))),
      ),
      h.svg
        .class("ribbons")
        .attr("aria-hidden", "true")
        .onMount(DrawRibbons({ pointed: model.part })),
      h.div.class("parts").children(
        h.ol.children(
          ...data.parts.map(({ amount, color, name, note }, i) =>
            h.li
              .class(on(i))
              .attr("data-part", String(i))
              .style({ "--color": color })
              .on("pointerenter", point(i))
              .children(
                h.div.children(h.h4.children(name), h.b.children(...words(page, amount))),
                h.p.children(note),
              ),
          ),
        ),
        h.p.class("net").children(h.span.children("Netto"), h.b.children(...words(page, data.net))),
      ),
    );
};

// The forecast

const LOWEST = 15_000;
const HIGHEST = 100_000;

/** A year with the chosen salary, from the ones that were worked out for the page. */
const yearOf = ({ data, model }: Page) => {
  const { lowest, step, towns, years } = data.salaries;
  const local = towns.find(({ id }) => id === model.town)?.local ?? [];
  const at = Math.round((model.salary - lowest) / step);
  const netAt = (i: number) => (years[i]?.[0] ?? 0) - (local[i] ?? 0);
  const [, social = 0, irpef = 0, cost = 0] = years[at] ?? [];
  return {
    net: netAt(at),
    social,
    irpef,
    local: local[at] ?? 0,
    cost,
    more: netAt(at + 1000 / step) - netAt(at),
  };
};

export const salary = (page: Page) => {
  const { h, model } = page;
  return h.div.class("salary").children(
    h.label.attr("for", "ral").children("RAL", h.small.children("14 mensilità, terziario")),
    h.output.attr("for", "ral").children(...euro(page, model.salary)),
    h.input
      .attrs({
        id: "ral",
        type: "range",
        min: String(LOWEST),
        max: String(HIGHEST),
        step: "500",
        "aria-valuetext": model.hidden
          ? "Importo nascosto"
          : `${number(model.salary, 0, true)} euro`,
      })
      .value(String(model.salary))
      .style({ "--at": String((model.salary - LOWEST) / (HIGHEST - LOWEST)) })
      .on("input", ({ value }) => Message.UpdatedSalary({ salary: Number(value) })),
  );
};
export const town = ({ data, h, model }: Page) =>
  h.div.class("town").children(
    h.label.attr("for", "town").children("Dove abiti"),
    h.select
      .attr("id", "town")
      .value(model.town)
      .on("change", ({ value }) => Message.ChoseTown({ id: value }))
      .children(
        ...data.salaries.towns.map(({ id, name }) => h.option.attr("value", id).children(name)),
      ),
  );
export const monthly = (page: Page) =>
  page.h.p
    .class("monthly")
    .children(
      page.h.span.children("Netto medio al mese"),
      page.h.b.children(...euro(page, yearOf(page).net / 12)),
    );
export const split = (page: Page) => {
  const { h } = page;
  const { irpef, local, net, social } = yearOf(page);
  return h.div
    .class("split")
    .attr("aria-hidden", "true")
    .children(
      ...[
        ["var(--net)", net],
        ["var(--social)", social],
        ["var(--irpef)", irpef],
        ["var(--local)", local],
      ].map(([color, value]) => h.i.style({ "--color": String(color), flexGrow: String(value) })),
    );
};
export const yearly = (page: Page) => {
  const { h } = page;
  const { cost, irpef, local, more, net, social } = yearOf(page);
  const row = (name: string, value: number, color?: string) =>
    h.div
      .class(color === undefined ? "plain" : "")
      .style({ "--color": color })
      .children(h.dt.children(name), h.dd.children(...euro(page, value)));
  return h.dl
    .class("yearly")
    .children(
      row("Netto in 12 mesi", net, "var(--net)"),
      row("Contributi", social, "var(--social)"),
      row("IRPEF", irpef, "var(--irpef)"),
      row("Addizionali", local, "var(--local)"),
      row("Costo per l’azienda", cost),
      row("Di 1.000 € di RAL in più, ti restano", more),
    );
};

// Outside the window

export const widgets = (page: Page) => {
  const { data, h } = page;
  const { last, next, year } = data.widget;
  const most = Math.max(...data.months.map(({ parts }) => parts[0]?.value ?? 0));
  const glance = ({ net, note, title, tone }: typeof last) => [
    h.p.class("label").children(title),
    h.p.class("value").children(...words(page, net)),
    h.p.class(`note ${tone}`).children(...words(page, note)),
  ];
  return h.div.class("widgets").children(
    h.div.class("widget").children(
      ...glance(last),
      h.div
        .class("bars")
        .attr("aria-hidden", "true")
        .children(
          ...data.months
            .slice(-12)
            .map(({ parts }) =>
              h.i.style({ height: `${(((parts[0]?.value ?? 0) / most) * 100).toFixed(1)}%` }),
            ),
        ),
    ),
    h.div.class("widget").children(...glance(year), h.hr.style({}), ...glance(next)),
  );
};

// "Voci"

/** A field that looks for a line as the app does, and that line's months. */
export const searched = (page: Page) => {
  const { data, h, model } = page;
  const names = Object.fromEntries(data.history.map(({ category, kind }) => [category, kind]));
  const found = search(data.history, model.search, names);
  const line = found.find(({ label }) => label === model.line) ?? found[0];
  const month = model.month === null ? undefined : data.months[model.month];
  const value = model.month === null ? line?.total : line?.values[model.month];
  const most = Math.max(1, ...(line?.values ?? []).map(Math.abs));
  return h.div.class("searched").children(
    h.div.class("search").children(
      icon(h, "search"),
      h.input
        .attrs({
          type: "text",
          placeholder: "Cerca una voce",
          "aria-label": "Cerca una voce",
          autocomplete: "off",
          spellcheck: "false",
          enterkeyhint: "search",
        })
        .value(model.search)
        .on("input", ({ value: text }) => Message.SearchedLines({ text })),
    ),
    h.div.class("found").children(
      ...found.map(({ label }) =>
        h.button
          .key(label)
          .attrs({
            type: "button",
            "aria-pressed": String(label === line?.label) as "true" | "false",
          })
          .on("click", Message.ChoseLine({ label }))
          .children(label),
      ),
    ),
    h.p
      .class("worth")
      .attr("aria-live", "polite")
      .children(
        ...(line === undefined
          ? [h.span.children("Nessuna voce con queste parole.")]
          : [
              h.b.children(...euro(page, value ?? 0, 2)),
              h.span.children(
                month?.name ??
                  (line.count === 1 ? "in 1 busta paga" : `in ${line.count} buste paga`),
              ),
            ]),
      ),
    h.div
      .class("bars")
      .attr("aria-hidden", "true")
      .style({ "--color": line?.color ?? "var(--one)" })
      .on("pointerleave", Message.PointedAtMonth({ month: null }))
      .children(
        ...data.months.map((_, i) =>
          h.div
            .class(model.month === i ? "on" : "")
            .on("pointerenter", Message.PointedAtMonth({ month: i }))
            .children(
              h.i.class(line?.values[i] ? "" : "without").style({
                height: `${((Math.abs(line?.values[i] ?? 0) / most) * 100).toFixed(1)}%`,
                "--i": String(i),
              }),
            ),
        ),
      ),
  );
};

// Questions

const QUESTIONS: ReadonlyArray<readonly [question: string, answer: string]> = [
  [
    "La mia busta paga non viene da Deel. Funziona?",
    "Con un plugin. Per il gruppo TIM e per SAP c’è già. Per le altre, italiane o spagnole, lo scrive il tuo assistente AI, con una skill già pronta.",
  ],
  [
    "Chi vede le mie buste paga?",
    "Nessuno: i PDF restano sul tuo computer, e l’app li legge lì. Se colleghi un assistente AI, quello che legge arriva a chi lo fornisce.",
  ],
  [
    "Serve un account?",
    "Per scaricarla e usarla no. Per aggiornarla da dentro l’app servono il comando di GitHub e un account di GitHub: senza, scarichi la nuova versione da qui. Per prendere le buste paga da Deel serve il tuo account di Deel.",
  ],
  [
    "Quanto costa?",
    "Niente. È open source, con licenza AGPL 3.0: il codice è su GitHub, e chiunque può leggerlo, cambiarlo e contribuire.",
  ],
  [
    "Ho cambiato lavoro. Le legge insieme?",
    "Sì, anche due nello stesso mese. I totali di un anno si possono dividere per datore di lavoro.",
  ],
  [
    "Quanto è precisa la previsione?",
    "È una stima, e non sostituisce un consulente. Straordinari, rimborsi, 730 e detrazioni per i familiari non ci sono.",
  ],
  [
    "Posso presentare il 730 con Quadra?",
    "No. Quadra lo stima, dalle Certificazioni Uniche e dalle buste paga, e lo mette accanto a quello vero per controllarlo rigo per rigo. Per presentarlo ci sono il sito dell’Agenzia delle Entrate, un CAF o un commercialista.",
  ],
  [
    "Su Windows cambia qualcosa?",
    "Non ci sono i widget e l’estensione per Raycast, e per Deel serve un token invece dell’accesso dal browser. Le scorciatoie hanno Ctrl, e gli aggiornamenti si cercano dalle impostazioni.",
  ],
];

export const questions = (h: H) =>
  h.div
    .class("questions")
    .children(
      ...QUESTIONS.map(([question, answer]) =>
        h.details.children(
          h.summary.children(h.h3.children(question), icon(h, "plus")),
          h.p.children(answer),
        ),
      ),
    );

// A plugin of one's own

const SKILL = "skills/payslip-plugin";

/** Something to paste elsewhere, with a button that copies it. */
const pasted = ({ h, model }: Page, text: string, prompt = "") => {
  const copied = model.copied === text;
  return h.div.class("pasted").children(
    h.code.children(prompt !== "" && h.b.children(prompt), text),
    h.button
      .class(copied ? "copied" : "")
      .attrs({
        type: "button",
        title: copied ? "Copiato" : "Copia",
        "aria-label": copied ? "Copiato" : `Copia: ${text}`,
      })
      .on("click", Message.ClickedCopy({ text }))
      .children(icon(h, copied ? "check" : "copy")),
  );
};

export const recipe = (page: Page) => {
  const { h } = page;
  return h.ol
    .class("recipe")
    .children(
      h.li.children(
        h.h4.children("Installa la skill"),
        h.p.children(
          "È su GitHub, in ",
          h.a.attr("href", `${REPOSITORY}/tree/main/${SKILL}`).children(SKILL),
          ". Serve Node.js.",
        ),
        pasted(page, "npx skills add aldotestino/quadra", "$ "),
      ),
      h.li.children(
        h.h4.children("Chiedi il plugin"),
        h.p.children(
          "A Claude Code, Codex o un altro. Legge i PDF, che quindi arrivano a chi lo fornisce.",
        ),
        pasted(page, "Fai un plugin di Quadra per i PDF in ~/Downloads/vecchio-lavoro"),
      ),
      h.li.children(
        h.h4.children("Controlla e usa"),
        h.p.children(
          "Lo prova finché ogni busta paga torna al centesimo, ti chiede conferma di RAL e ferie, e lo installa.",
        ),
      ),
    );
};

// Installing

export const install = (h: H) => {
  const steps = (
    system: "mac" | "windows",
    name: string,
    needs: string,
    all: ReadonlyArray<string>,
  ) =>
    h.div
      .class(system)
      .children(
        h.h3.children(logo(h, system), name, h.small.children(needs)),
        h.ol.children(...all.map((step) => h.li.children(step))),
      );
  return h.div
    .class("install")
    .children(
      steps("mac", "Su Mac", "Apple silicon", [
        "Su GitHub scarica il file .dmg, aprilo e trascina Quadra in Applicazioni.",
        "Apri l’app. La prima volta macOS la blocca, perché Apple non l’ha controllata.",
        "In Impostazioni di Sistema, Privacy e sicurezza, scegli Apri comunque.",
      ]),
      steps("windows", "Su Windows", "10 o 11, x64", [
        "Su GitHub scarica il file .exe e aprilo.",
        "Se SmartScreen lo blocca, perché non è firmato, scegli Ulteriori informazioni e poi Esegui comunque.",
        "Segui l’installazione. Non serve essere amministratore del computer.",
      ]),
    );
};

// The end

const NAME = { width: 1440, height: 390 } as const;

/** Links, and the app's name, as wide as the page, that comes apart into dots. */
export const ending = <M>(h: Html.H<M>, version: string) => {
  const link = (name: string, href: string) => h.a.attr("href", href).children(name);
  return h.footer.children(
    h.nav
      .class("links")
      .attr("aria-label", "Altro")
      .children(
        link("GitHub", REPOSITORY),
        link(`Novità della ${version}`, "changelog"),
        link("Segnala un problema", `${REPOSITORY}/issues`),
        link("Privacy e note legali", "legal"),
      ),
    h.div
      .class("name")
      .attr("aria-hidden", "true")
      .onMount(Dither())
      .children(
        // What there is without scripts.
        h.svg.attr("viewBox", `0 0 ${NAME.width} ${NAME.height}`).children(
          h.svgText
            .attrs({
              x: "-8",
              y: "338",
              "font-size": "452",
              "font-weight": "700",
              textLength: String(NAME.width + 10),
              lengthAdjust: "spacingAndGlyphs",
            })
            .children("Quadra"),
        ),
        h.canvas(),
      ),
  );
};
