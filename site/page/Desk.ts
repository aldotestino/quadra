import { type Inside, Message, type Page } from "./Model.ts";
import { Frame } from "./Mounts.ts";
import {
  app,
  brand,
  download,
  eye,
  icon,
  install,
  letters,
  loose,
  requirements,
  skip,
  small,
  words,
} from "./Parts.ts";
import type { Scene } from "./Scene.ts";
import {
  assistants,
  certificate,
  command,
  desk,
  forecast,
  formats,
  privacy,
  translated,
} from "./Tiles.ts";

// The second layout: no opening, only a bento, and its first screen is all there is to
// see. The app is the largest tile, and the ones around it are its remote control.

export const Desk = (page: Page) => {
  const { data, h, model } = page;
  const remote = (scene: Scene, title: string, ...drawing: Inside) =>
    h.button
      .class(`tile remote ${scene} ${model.near && model.scene === scene ? "on" : ""}`)
      .attrs({
        type: "button",
        "aria-pressed": String(model.near && model.scene === scene) as "true" | "false",
      })
      .on("click", Message.ClickedScene({ scene }))
      .children(
        h.span
          .class("drawing")
          .attr("aria-hidden", "true")
          .children(...drawing),
        h.b.children(title),
      );
  const step = (from: number, to: number, color: string) =>
    h.i.style({ left: `${from}%`, width: `${to - from}%`, background: color });

  return h.div.class("console").children(
    skip(h),
    h.main.id("contenuto").children(
      h.section
        .class("first")
        .id("top")
        .children(
          h.div
            .class("tile opening")
            .children(
              h.div.class("row").children(brand(h), eye(page)),
              h.h1.children("Le tue buste paga, spiegate al centesimo"),
              h.p.children(
                "Trascina un PDF nella finestra. Buste Paga legge ogni voce e ti dice perché il netto è cambiato.",
              ),
              download(h),
              requirements(page),
            ),
          h.div
            .class(`tile screen ${model.large ? "large" : ""}`)
            .id("app")
            .children(
              h.div
                .class("window")
                .attr("data-lens", "")
                .on("pointerdown", Message.EnteredApp())
                .onMount(Frame({ scene: model.scene, near: model.near }))
                .children(app(page)),
              h.button
                .class("size")
                .attrs({
                  type: "button",
                  "aria-label": model.large ? "Rimpicciolisci l’app" : "Ingrandisci l’app",
                })
                .on("click", Message.ClickedSize())
                .children(icon(h, model.large ? "smaller" : "larger")),
            ),
          h.div
            .class("tile drop")
            .children(
              loose(page),
              h.p.children(
                model.added
                  ? "Dicembre è nell’app. L’ha letta e torna al centesimo."
                  : "Trascina dicembre nell’app, o cliccalo",
              ),
            ),
          remote(
            "changes",
            "Perché è cambiato",
            step(0, 78, "var(--up)"),
            step(66, 78, "var(--down)"),
            step(50, 66, "var(--down)"),
            step(22, 50, "var(--down)"),
          ),
          remote(
            "forecast",
            "E se cambiasse la RAL",
            ...[46, 52, 60, 68, 78, 90, 100].map((height) => h.i.style({ height: `${height}%` })),
          ),
          remote(
            "pdf",
            "Sul PDF",
            ...[60, 82, 48, 90, 66].map((width) => h.i.style({ width: `${width}%` })),
          ),
          remote("lines", "La storia di una voce", icon(h, "search"), h.span.children("irpef")),
          remote("hidden", "Schermo condiviso", h.span.class("dots").children("••• €")),
        ),
      h.section
        .class("wrap more")
        .children(
          h.p
            .class("statement")
            .children(
              "A dicembre, di ",
              ...words(page, `${data.months.at(-1)?.net ?? ""}`),
              " netti c’è una spiegazione per ogni centesimo.",
            ),
          h.div
            .class("bento")
            .children(
              forecast(page),
              privacy(page),
              translated(page),
              command(page),
              desk(page),
              formats(page),
              certificate(page),
              assistants(page),
            ),
          h.div.class("tile installing").id("scarica").children(install(h)),
        ),
    ),
    h.footer.children(small(h), letters(page)),
  );
};
