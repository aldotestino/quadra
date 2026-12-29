import { Mount } from "effect/ui";
import { Message, type Page } from "./Model.ts";
import { Fly } from "./Mounts.ts";
import { app, bar, download, install, letters, loose, requirements, skip, small } from "./Parts.ts";
import type { Scene } from "./Scene.ts";
import {
  assistants,
  certificate,
  command,
  desk,
  forecast,
  formats,
  history,
  privacy,
  translated,
} from "./Tiles.ts";

// The first layout: the app is the page. Scrolling flies over it, and what is around it only
// says what is being looked at. The other features are a bento, after the flight.

const SCENES: ReadonlyArray<{
  readonly scene: Scene;
  readonly title: string;
  readonly text: string;
}> = [
  {
    scene: "money",
    title: "Quanto ti resta, e dove va il resto",
    text: "Ogni mese diviso tra netto, contributi, fondo pensione, IRPEF e addizionali. Scegli una voce e la segui nel tempo.",
  },
  {
    scene: "changes",
    title: "Perché il netto è cambiato",
    text: "Metti a confronto due mesi qualsiasi. Vedi quale voce ha spostato il netto, di quanto e per quale motivo: qui un nuovo lavoro, e una quota più alta al fondo.",
  },
  {
    scene: "pdf",
    title: "Dalla cifra alla riga del PDF",
    text: "Scegli una voce e la trovi sul foglio, dov’è stampata. Niente da prendere per buono.",
  },
  {
    scene: "forecast",
    title: "La RAL sale, il netto la segue",
    text: "Continua a scorrere e l’aumento arriva. L’app rifà i conti delle prossime 12 buste paga, conguaglio e addizionali compresi.",
  },
  {
    scene: "hidden",
    title: "C’è qualcuno alle tue spalle?",
    text: "Chiudi l’occhio e ogni importo diventa •••. I grafici tengono la forma e perdono le cifre.",
  },
];

/** What comes out of the gross: the ribbons go behind the window and come out divided. */
const streams = ({ data, h }: Page) => {
  const all = data.split.reduce((sum, { value }) => sum + value, 0);
  // The net is the thickest, and what everything else rests on.
  const strands = data.split.toReversed();
  const tall = 190;
  const gap = 30;
  let from = 210 - tall / 2;
  let to = 210 - (tall + gap * (strands.length - 1)) / 2;
  return h.svg
    .class("streams")
    .attrs({ viewBox: "0 0 1440 600", preserveAspectRatio: "none", "aria-hidden": "true" })
    .children(
      ...strands.map(({ color }, i) =>
        h.linearGradient
          .attr("id", `stream-${i}`)
          .children(
            h.stop.attrs({ offset: "0.1", "stop-color": "var(--one)", "stop-opacity": "0.35" }),
            h.stop.attrs({ offset: "0.55", "stop-color": color }),
          ),
      ),
      ...strands.map(({ value }, i) => {
        const size = Math.max(5, (value / all) * tall);
        const [a, b] = [from, to];
        from += size;
        to += size + gap;
        return h.path.style({ "--i": String(i) }).attrs({
          fill: `url(#stream-${i})`,
          d: `M-40 ${a}C720 ${a} 720 ${b} 1480 ${b}V${b + size}C720 ${b + size} 720 ${a + size} -40 ${a + size}Z`,
        });
      }),
    );
};

export const Zoom = (page: Page) => {
  const { h, model } = page;
  const captions = SCENES.map(({ scene, text, title }) =>
    h.div
      .class(`said ${model.scene === scene ? "on" : ""}`)
      .children(h.h2.children(title), h.p.children(text)),
  );
  return h.div.class("zoom").children(
    skip(h),
    bar(page, [
      ["#app", "L’app"],
      ["#funzioni", "Funzioni"],
      ["#privacy", "Privacy"],
    ]),
    h.main.id("contenuto").children(
      h.section
        .class("hero")
        .id("top")
        .children(
          h.h1.children(
            h.span.children("Le tue buste paga, "),
            h.span.children("spiegate al centesimo"),
          ),
          h.div.children(
            h.p.children(
              "Trascina un PDF nella finestra. Buste Paga legge ogni voce, ti mostra dove vanno i soldi e ti dice perché questo mese il netto è cambiato.",
            ),
            download(h),
            requirements(page),
          ),
        ),
      h.section
        .class("flight")
        .id("app")
        .attr("aria-label", "L’app, da vicino")
        .onMount(
          Fly({ scenes: ["whole", ...SCENES.map(({ scene }) => scene), "free"] }).pipe(
            Mount.map((reached) => Message.ReachedScene(reached)),
          ),
        )
        .children(
          h.div.class("stage").children(
            streams(page),
            h.div.class("captions").children(...captions),
            h.div
              .class(`said last ${model.scene === "free" ? "on" : ""}`)
              .attr("aria-live", "polite")
              .children(
                h.h2.children(model.added ? "Fatto, è dentro" : "Adesso prova tu"),
                h.p.children(
                  model.added
                    ? "L’ha letta e ha controllato che torni. È l’app vera, in questa pagina: clicca dove vuoi."
                    : "Manca la busta paga di dicembre. Trascinala nella finestra, o cliccala.",
                ),
              ),
            h.div.class("window").attr("data-lens", "").children(app(page)),
            h.div.class(`tray ${model.scene === "free" ? "on" : ""}`).children(loose(page)),
          ),
        ),
      h.section
        .class("wrap features")
        .id("funzioni")
        .children(
          h.h2.children("Una risposta per ogni riga"),
          h.div
            .class("bento")
            .children(
              translated(page),
              privacy(page),
              forecast(page),
              history(page),
              desk(page),
              certificate(page),
              assistants(page),
              command(page),
              formats(page),
            ),
        ),
      h.section
        .class("wrap end")
        .id("scarica")
        .children(
          h.div.children(
            h.h2.children("Comincia dall’ultima busta paga"),
            download(h),
            requirements(page),
          ),
          install(h),
        ),
    ),
    h.footer.children(letters(page), small(h)),
  );
};
