import type { Page } from "./Model.ts";
import {
  eye,
  icon,
  monthly,
  recipe,
  salary,
  searched,
  split,
  town,
  translation,
  widgets,
  words,
  yearly,
} from "./Parts.ts";
import { Terminal } from "./Terminal.ts";

// What the app does, one thing in each tile.

const said = ({ h }: Page, title: string, text: string) =>
  h.div.class("said").children(h.h3.children(title), h.p.children(text));

export const translated = (page: Page) =>
  page.h.article
    .class("tile translated")
    .children(
      said(
        page,
        `${page.data.lines.length} righe in codice, ${page.data.parts.length} in italiano`,
        "Le voci che parlano della stessa cosa, insieme. Se la somma non torna con il netto stampato, te lo segnala.",
      ),
      translation(page),
    );

export const privacy = (page: Page) => {
  const { data, h, model } = page;
  return h.article
    .class(`tile private ${model.hidden ? "closed" : ""}`)
    .attr("id", "privacy")
    .children(
      said(
        page,
        "Restano sul tuo computer",
        "Senza un account. L’app va in rete per Deel, se lo attivi, e per gli aggiornamenti, quando li chiedi.",
      ),
      h.ul.class("months").children(
        ...data.months
          .slice(-6, -1)
          .toReversed()
          .map(({ name, net }) =>
            h.li.children(h.span.children(name), h.b.children(...words(page, net))),
          ),
      ),
      h.div
        .class("peek")
        .children(h.p.class("amount").children(...words(page, data.net)), eye(page)),
    );
};

export const forecast = (page: Page) => {
  const { data, h } = page;
  return h.article
    .class("tile forecast")
    .attr("id", "previsione")
    .children(
      said(
        page,
        "E se la RAL fosse un’altra?",
        `Una stima con le regole del ${data.year}, con gli stessi conti dell’app.`,
      ),
      h.div.class("try").children(salary(page), town(page), monthly(page), split(page)),
      yearly(page),
    );
};

export const history = (page: Page) =>
  page.h.article
    .class("tile history")
    .children(
      said(
        page,
        "Ogni voce ha la sua storia",
        "Cercala, e vedi in quali mesi compare e quanto valeva.",
      ),
      searched(page),
    );

export const desk = (page: Page) =>
  page.h.article
    .class("tile desk")
    .children(
      said(page, "Anche a finestra chiusa", "Due widget per la Scrivania, su Mac da macOS 14."),
      widgets(page),
    );

export const command = (page: Page) =>
  page.h.article.class("tile command").children(
    said(
      page,
      "Un comando per il Terminale",
      "Le stesse cifre, da leggere o da dare a uno script. Provalo.",
    ),
    Terminal(page.h, {
      props: {
        hidden: page.model.hidden,
        version: page.data.version,
        overview: page.data.terminal,
      },
    }),
  );

export const assistants = (page: Page) => {
  const { h } = page;
  return h.article
    .class("tile assistants")
    .children(
      said(
        page,
        "Chiedilo al tuo assistente",
        "Lo colleghi con un clic. Quello che gli fai leggere arriva a chi lo fornisce.",
      ),
      h.ul.children(
        ...["Claude Code", "Codex", "OpenCode", "VS Code"].map((name) => h.li.children(name)),
      ),
    );
};

export const certificate = (page: Page) => {
  const { h } = page;
  return h.article
    .class("tile certificate")
    .children(
      said(
        page,
        "La Certificazione Unica torna?",
        "L’app la controlla con le buste paga del suo anno.",
      ),
      h.ul.children(
        ...["Reddito", "IRPEF", "Contributi", "TFR"].map((name) =>
          h.li.children(icon(h, "check"), name),
        ),
      ),
    );
};

export const estimate = (page: Page) => {
  const { h } = page;
  return h.article
    .class("tile estimate")
    .children(
      said(
        page,
        "Quanto viene il 730?",
        "L’app lo stima dalle Certificazioni Uniche, e lo mette accanto a quello vero, rigo per rigo. Non lo presenta.",
      ),
      h.ul.children(
        ...["Detrazioni", "Addizionali", "Spese sanitarie", "Italia e Spagna"].map((name) =>
          h.li.children(name),
        ),
      ),
    );
};

export const formats = (page: Page) => {
  const { h } = page;
  const row = (name: string, text: string) =>
    h.div.children(h.dt.children(name), h.dd.children(text));
  return h.article
    .class("tile formats")
    .attr("id", "formati")
    .children(
      said(page, "Quali buste paga legge", "Italiane e spagnole."),
      h.dl.children(
        row("Da sola", "Quelle di Deel: Zucchetti, TeamSystem e le spagnole"),
        row("Con un plugin pronto", "Gruppo TIM, come Olivetti, e “Libro unico” di SAP"),
        row("Con un plugin nuovo", "Le altre: lo scrive un assistente AI, dai tuoi PDF"),
      ),
    );
};

export const plugin = (page: Page) =>
  page.h.article
    .class("tile plugin")
    .attr("id", "plugin")
    .children(
      said(
        page,
        "La tua non c’è? Insegnagliela",
        "Un plugin è un solo file, e non lo devi scrivere tu: lo fa il tuo assistente AI, dai tuoi PDF.",
      ),
      recipe(page),
    );
