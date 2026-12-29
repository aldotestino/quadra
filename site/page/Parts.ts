import { Mount } from "effect/ui";
import { HIDDEN, number } from "../../src/domain/Format.ts";
import { PAGE } from "../paper.ts";
import { covered, type H, Message, type Page } from "./Model.ts";
import { Drag, DrawRibbons, RunApp } from "./Mounts.ts";
import type { Scene } from "./Scene.ts";

// What more than one layout has. Each is only the thing itself: where it goes, and how large
// it is, is the layout's to say.

export const RELEASES = "https://github.com/aldotestino/buste-paga/releases/latest";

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
export const logo = (h: H, system: "mac" | "windows") =>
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
  larger: ["M15 3h6v6", "m21 3-7 7", "m3 21 7-7", "M9 21H3v-6"],
  smaller: ["m14 10 7-7", "M20 10h-6V4", "m3 21 7-7", "M4 14h6v6"],
  check: ["M20 6 9 17l-5-5"],
  search: ["m21 21-4.34-4.34", "M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16"],
} as const;
export const icon = (h: H, name: keyof typeof ICONS) =>
  h.svg
    .class("icon")
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(...ICONS[name].map((d) => h.path.attr("d", d)));

// Buttons

export const download = (h: H, size: "" | "small" = "") =>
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
export const requirements = ({ data, h }: Page) =>
  h.p
    .class("requirements")
    .children(
      `Versione ${data.version}, per Mac con Apple silicon e Windows 10 o 11 (x64). Su GitHub, per chi ha accesso al repository.`,
    );

const eyeName = (hidden: boolean) => (hidden ? "Mostra gli importi" : "Nascondi gli importi");
export const eye = ({ h, model }: Page, className = "eye") =>
  h.button
    .class(className)
    .attrs({
      type: "button",
      "aria-pressed": String(model.hidden) as "true" | "false",
      "aria-label": eyeName(model.hidden),
      title: eyeName(model.hidden),
    })
    .on("click", Message.ClickedEye())
    .children(icon(h, model.hidden ? "eye-off" : "eye"));

export const brand = (h: H) =>
  h.a
    .class("brand")
    .attr("href", "#top")
    .children(h.img.attrs({ src: "icon.png", alt: "", width: "32", height: "32" }), "Buste Paga");

export const bar = (page: Page, links: ReadonlyArray<readonly [href: string, name: string]>) => {
  const { h } = page;
  return h.header
    .class("bar")
    .children(
      brand(h),
      h.nav
        .attr("aria-label", "Sezioni")
        .children(...links.map(([href, name]) => h.a.attr("href", href).children(name))),
      eye(page),
      download(h, "small"),
    );
};
export const skip = (h: H) =>
  h.a.class("skip").attr("href", "#contenuto").children("Vai al contenuto");

// The app

/** The app, over a picture of it that is there before it is. */
export const app = ({ h, model }: Page, scene: Scene = model.scene) =>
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
          scene,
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
export const paper = ({ data, h }: Page) =>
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
          .children(text);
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

export const terminal = (page: Page) => {
  const { data, h } = page;
  const prompt = (command: string) => [h.b.children("$"), ` ${command}\n`];
  return h.pre
    .class("terminal")
    .attrs({ tabindex: "0", role: "region", "aria-label": "Il comando buste-paga nel Terminale" })
    .children(
      ...prompt("buste-paga overview"),
      ...words(page, data.terminal),
      "\n\n",
      ...prompt("buste-paga compare 2026-12 --with 2025-12"),
      ...prompt("buste-paga cu 2025"),
    );
};

// Installing

export const install = (h: H) => {
  const steps = (system: "mac" | "windows", name: string, all: ReadonlyArray<string>) =>
    h.div
      .class(system)
      .children(
        h.h3.children(logo(h, system), name),
        h.ol.children(...all.map((step) => h.li.children(step))),
      );
  return h.div
    .class("install")
    .children(
      steps("mac", "Su Mac", [
        "Su GitHub scarica il file .dmg, aprilo e trascina Buste Paga in Applicazioni.",
        "Apri l’app. La prima volta macOS la blocca, perché Apple non l’ha controllata.",
        "In Impostazioni di Sistema, Privacy e sicurezza, scegli Apri comunque.",
      ]),
      steps("windows", "Su Windows", [
        "Su GitHub scarica il file .exe e aprilo.",
        "Se SmartScreen lo blocca, perché non è firmato, scegli Ulteriori informazioni e poi Esegui comunque.",
        "Segui l’installazione. Non serve essere amministratore del computer.",
      ]),
    );
};

export const small = (h: H) =>
  h.p
    .class("small-print")
    .children(
      "Le buste paga di questa pagina sono inventate. Le previsioni sono stime e non sostituiscono un consulente del lavoro. Buste Paga non è collegata a Deel, Zucchetti, Teamsystem, TIM o SAP.",
    );

// The last letters of the page

const LETTERS = { width: 1440, height: 372, base: 286 } as const;

/** The app's name, with two years of payslips inside. */
export const letters = (page: Page) => {
  const { data, h, model } = page;
  const { base, height, width } = LETTERS;
  const each = width / data.months.length;
  const totals = data.months.map(({ parts }) => parts.reduce((all, { value }) => all + value, 0));
  const most = Math.max(...totals);
  const month = data.months[model.month ?? data.months.length - 1];
  return h.div.class("letters").children(
    h.svg
      .attrs({ viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Buste Paga" })
      .children(
        h.clipPath.attr("id", "letters").children(
          h.svgText
            .attrs({
              x: "-8",
              y: String(base),
              "font-size": "300",
              "font-weight": "700",
              textLength: String(width + 10),
              lengthAdjust: "spacingAndGlyphs",
            })
            .children("Buste Paga"),
        ),
        h.g.attr("clip-path", "url(#letters)").children(
          h.rect.class("empty").attrs({ width: String(width), height: String(height) }),
          ...data.months.map(({ parts }, i) => {
            let y = height;
            return h.g
              .class(`month ${model.month === i ? "on" : ""}`)
              .style({ "--i": String(i) })
              .children(
                ...parts.map(({ color, value }) => {
                  const tall = (value / most) * (height - 40);
                  y -= tall;
                  return h.rect.attrs({
                    x: (i * each).toFixed(1),
                    y: y.toFixed(1),
                    width: (each + 0.3).toFixed(1),
                    height: tall.toFixed(1),
                    style: `fill: ${color}`,
                  });
                }),
              );
          }),
        ),
        h.g.children(
          ...data.months.map((_, i) =>
            h.rect
              .class("touch")
              .attrs({
                x: (i * each).toFixed(1),
                width: each.toFixed(1),
                height: String(height),
              })
              .on("pointerenter", Message.PointedAtMonth({ month: i })),
          ),
        ),
      ),
    h.p
      .class("month-name")
      .children(
        month?.name ?? "",
        ": ",
        h.b.children(...words(page, month?.net ?? "")),
        " netti, tra due anni di buste paga inventate.",
      ),
  );
};
