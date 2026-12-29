import type { Page } from "./Model.ts";
import {
  eye,
  icon,
  monthly,
  salary,
  split,
  terminal,
  town,
  translation,
  widgets,
  words,
  yearly,
} from "./Parts.ts";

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
        "Senza un account. L’app va in rete solo per Deel, se lo attivi, e per gli aggiornamenti, quando li chiedi.",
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

export const history = (page: Page) => {
  const { data, h } = page;
  const taxes = data.months.map(
    ({ parts }) => parts.find(({ color }) => color === "var(--irpef)")?.value ?? 0,
  );
  const most = Math.max(...taxes);
  return h.article.class("tile history").children(
    said(
      page,
      "Ogni voce ha la sua storia",
      "Cercala, e vedi in quali mesi compare e quanto valeva.",
    ),
    h.div
      .class("searched")
      .attr("aria-hidden", "true")
      .children(
        h.p.class("search").children(icon(h, "search"), h.span.children("irpef")),
        h.div
          .class("bars")
          .children(
            ...taxes.map((value, i) =>
              h.i.style({ height: `${((value / most) * 100).toFixed(1)}%`, "--i": String(i) }),
            ),
          ),
      ),
  );
};

export const desk = (page: Page) =>
  page.h.article
    .class("tile desk")
    .children(
      said(page, "Anche a finestra chiusa", "Due widget per la Scrivania, su Mac da macOS 14."),
      widgets(page),
    );

export const command = (page: Page) =>
  page.h.article
    .class("tile command")
    .children(
      said(
        page,
        "Un comando per il Terminale",
        "Le stesse cifre, da leggere o da dare a uno script.",
      ),
      terminal(page),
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
        row("Da sola", "Quelle di Deel: Zucchetti, Teamsystem e le spagnole"),
        row("Con un plugin pronto", "Gruppo TIM, come Olivetti, e “Libro unico” di SAP"),
        row("Con un plugin nuovo", "Le altre: lo scrive un assistente AI, dai tuoi PDF"),
      ),
    );
};
