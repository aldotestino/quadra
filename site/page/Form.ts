import { type Inside, Message, type Page } from "./Model.ts";
import { BackAway, Frame } from "./Mounts.ts";
import {
  app,
  download,
  eye,
  install,
  logo,
  loose,
  monthly,
  paper,
  requirements,
  salary,
  skip,
  small,
  split,
  terminal,
  town,
  translation,
  widgets,
  words,
  yearly,
} from "./Parts.ts";

// The third layout: a payslip is a bento already, of boxes with a small name in their
// corner. The page is one: it opens on a code nobody understands, backs away until the whole
// sheet is there, and goes on in its boxes.

/** Where the code that the page opens on is printed. */
const CODE = "Z50022";

export const Form = (page: Page) => {
  const { data, h, model } = page;
  const code = data.paper.texts.find(({ text }) => text === CODE);
  const part = { x: code?.x ?? 27, y: 842 - (code?.y ?? 640) - 8, w: 132 };
  const box = (name: string, size: string, ...inside: Inside) =>
    h.section.class(`box ${size}`).children(h.h3.class("name").children(name), ...inside);

  return h.div.class("form").children(
    skip(h),
    h.main.id("contenuto").children(
      h.section
        .class("opening")
        .id("top")
        .onMount(BackAway(part))
        .children(
          h.div.class("stage").children(
            h.div
              .class("on-paper")
              .attr("data-sheet", "")
              .children(paper(page), h.i.class("mark").style({ top: `${part.y - 2}px` })),
            h.div.class("slot").attr("data-slot", ""),
            h.p.class("asking").children(`Cosa vuol dire ${CODE}?`),
            h.div
              .class("answer")
              .children(
                h.h1.children("Le tue buste paga, spiegate al centesimo"),
                h.p.children(
                  `${CODE} è un dodicesimo della tredicesima. Buste Paga legge il PDF e ti dice cos’è ogni voce, dove vanno i soldi e perché il netto è cambiato.`,
                ),
                download(h),
                requirements(page),
              ),
          ),
        ),
      h.div.class("boxes").children(
        box("Applicazione", "s4", h.p.class("large").children("Buste Paga")),
        box("Versione", "s2", h.p.class("large").children(data.version)),
        box(
          "Sistema",
          "s3",
          h.p.class("large").children(logo(h, "mac"), " Mac ", logo(h, "windows"), " Windows"),
        ),
        box(
          "Importi",
          "s3 end",
          eye(page, "eye wide"),
          h.p.children(model.hidden ? "Coperti" : "In chiaro"),
        ),
        box(
          "Da vicino",
          "s12 screen",
          h.div
            .class("window")
            .attr("data-lens", "")
            .on("pointerdown", Message.EnteredApp())
            .onMount(Frame({ scene: "whole", near: false }))
            .children(app(page, "whole")),
          h.div
            .class("beside")
            .children(
              loose(page),
              h.p.children(
                model.added
                  ? "Dicembre è dentro. È l’app vera: clicca dove vuoi."
                  : "Dicembre manca. Trascinalo nella finestra, o cliccalo.",
              ),
            ),
        ),
        box(
          "Descrizione delle voci",
          "s12",
          h.h2.children(`${data.lines.length} righe in codice, ${data.parts.length} in italiano`),
          translation(page),
        ),
        box("Retribuzione annua lorda", "s5", salary(page), town(page)),
        box("Netto previsto", "s7", monthly(page), split(page), yearly(page)),
        box(
          "Trattamento dei dati",
          "s7",
          h.h2.children("Restano sul tuo computer"),
          h.p.children(
            "I PDF stanno in una cartella dei tuoi Documenti e l’app li legge lì, senza un account. Va in rete solo per Deel, se lo attivi, e per gli aggiornamenti, quando li chiedi.",
          ),
        ),
        box(
          "Formati",
          "s5",
          h.p.children("Da sola: Deel, con Zucchetti, Teamsystem e le spagnole."),
          h.p.children("Con un plugin pronto: gruppo TIM e “Libro unico” di SAP."),
          h.p.children(
            "Le altre: un plugin nuovo, che un assistente AI può scrivere dai tuoi PDF.",
          ),
        ),
        box("Terminale", "s6 dark", terminal(page)),
        box("Scrivania", "s6", widgets(page)),
        box(
          "Certificazione Unica",
          "s4",
          h.p.children(
            "Accanto alle buste paga del suo anno. L’app controlla che reddito, IRPEF, contributi e TFR tornino.",
          ),
        ),
        box(
          "Assistenti AI",
          "s4",
          h.p.children(
            "Claude Code, Codex, OpenCode e VS Code, con un server MCP. Quello che leggono arriva a chi li fornisce.",
          ),
        ),
        box(
          "Esportazione",
          "s4",
          h.p.children("Ogni voce di ogni mese in un CSV, per il tuo foglio di calcolo."),
        ),
        box("Installazione", "s12", install(h)),
        box(
          "Netto del mese",
          "s12 net-box",
          h.div.children(h.p.class("total").children(...words(page, data.net)), download(h)),
        ),
      ),
    ),
    h.footer.children(
      h.svg
        .class("printed-letters")
        .attrs({ viewBox: "0 0 1440 330", role: "img", "aria-label": "Buste Paga" })
        .children(
          h.clipPath.attr("id", "printed-letters").children(
            h.svgText
              .attrs({
                x: "-8",
                y: "262",
                "font-size": "300",
                "font-weight": "700",
                textLength: "1450",
                lengthAdjust: "spacingAndGlyphs",
              })
              .children("Buste Paga"),
          ),
          h.g.attr("clip-path", "url(#printed-letters)").children(
            h.rect.class("empty").attrs({ width: "1440", height: "330" }),
            ...Array.from({ length: 28 }, (_, row) =>
              h.svgText
                .class(row % 2 === 0 ? "row" : "row back")
                .attrs({
                  x: "-700",
                  y: String(10 + row * 12),
                  "font-size": "13",
                  "font-weight": "700",
                })
                .children(
                  Array.from({ length: 12 }, (_, i) => {
                    const line = data.lines[(row * 5 + i) % data.lines.length];
                    return `${line?.code} ${line?.label.toUpperCase()} ${model.hidden ? "•••" : line?.amount.replace(/[−\s€]/g, "")}`;
                  }).join("   "),
                ),
            ),
          ),
        ),
      small(h),
    ),
  );
};
