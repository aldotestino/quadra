import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { bar, ending, REPOSITORY, SECTIONS, skip } from "./Parts.ts";

// The page about privacy, terms and licenses, `legal.html`. What it says of the site and of the
// app has to stay true: a change to what they send or keep changes this page too, and its date.

const DATE = "31 dicembre 2026";

/** A paragraph's words, and its links: `[name, where]`. */
type Words = string | readonly [name: string, href: string];
interface Part {
  readonly id: string;
  readonly title: string;
  readonly about: ReadonlyArray<
    readonly [title: string, ...paragraphs: ReadonlyArray<ReadonlyArray<Words>>]
  >;
}

const EMAIL = "aldotestino4@gmail.com";
const PARTS: ReadonlyArray<Part> = [
  {
    id: "privacy",
    title: "Privacy",
    about: [
      [
        "In breve",
        [
          "Le tue buste paga non arrivano a chi fa Quadra. Non c’è un account e non c’è un server: né l’app né questo sito raccolgono dati su di te.",
        ],
      ],
      [
        "Questo sito",
        [
          "Non usa cookie, non conta le visite e non carica niente da altri siti. Le buste paga che vedi sono inventate, e quello che scrivi o scegli nella pagina resta nel tuo browser.",
        ],
        [
          "Le pagine stanno su GitHub Pages. Quando le apri, GitHub registra il tuo indirizzo IP per motivi di sicurezza, come dice la ",
          [
            "sua documentazione",
            "https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection",
          ],
          ". Chi fa Quadra non vede quei registri. Per il resto vale l’",
          [
            "informativa di GitHub",
            "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
          ],
          ".",
        ],
      ],
      [
        "L’app",
        [
          "Legge i PDF nella cartella che scegli, sul tuo computer. Quello che scrivi nel “730 di prova” resta tra le sue impostazioni, sullo stesso computer. Non manda statistiche né segnalazioni di errori. Va in rete in due casi:",
        ],
        [
          "Per Deel, se lo configuri: chiede al comando di Deel se hai fatto l’accesso e cosa c’è di nuovo, e scarica da Deel le buste paga e le Certificazioni Uniche. Dell’accesso chiede anche quando apri le impostazioni. Il resto lo fa quando lo chiedi, e da sola se attivi la sincronizzazione.",
        ],
        [
          "Per gli aggiornamenti, quando li cerchi: chiede a GitHub l’ultima versione e, se scegli di aggiornare, la scarica da lì, con il comando di GitHub.",
        ],
        [
          "Gli accessi a Deel e a GitHub li tengono i loro comandi, e l’app non li vede. Su Windows quello a Deel è un token in una variabile del tuo account, che i tuoi programmi possono leggere: Quadra lo lascia al comando di Deel.",
        ],
        [
          "Fino alla versione 1.4.0 c’è un terzo caso. Se si blocca Bun, il programma di altri che fa funzionare il comando “quadra”, manda ai suoi autori una segnalazione tecnica dell’errore, che secondo loro non contiene dati personali. Il comando lo usano anche la sincronizzazione, gli assistenti AI e Raycast. Le versioni dopo non la mandano: basta aggiornare l’app.",
        ],
      ],
      [
        "Gli assistenti AI",
        [
          "Se ne colleghi uno, quello che legge delle tue buste paga arriva a chi lo fornisce, e vale la sua informativa. Lo stesso succede con i PDF che gli dai per scrivere un plugin.",
        ],
      ],
      [
        "Se scrivi su GitHub",
        [
          "Le segnalazioni sono pubbliche. Non metterci buste paga, importi, nomi o codici fiscali veri.",
        ],
      ],
      [
        "Chi risponde, e i tuoi diritti",
        [
          "Quadra è un progetto di ",
          ["Aldo Testino", "https://github.com/aldotestino"],
          " e di chi vi contribuisce. Per una domanda sulla privacy scrivi a ",
          [EMAIL, `mailto:${EMAIL}`],
          ". Quello che scrivi serve solo a risponderti.",
        ],
        [
          "Il regolamento europeo (GDPR) ti dà il diritto di chiedere accesso, correzione e cancellazione dei tuoi dati, e di reclamare al ",
          ["Garante per la protezione dei dati personali", "https://www.garanteprivacy.it"],
          ". Noi abbiamo solo quelli che ci scrivi: per i registri delle visite rivolgiti a GitHub.",
        ],
      ],
    ],
  },
  {
    id: "condizioni",
    title: "Condizioni d’uso",
    about: [
      [
        "Sono stime",
        [
          "Quadra spiega le buste paga e stima quelle che verranno. Può sbagliare. Non è una consulenza fiscale, del lavoro o previdenziale, e non sostituisce la busta paga, la Certificazione Unica o un professionista. Prima di una decisione, o di contestare una cifra, verifica con chi elabora le tue paghe.",
        ],
      ],
      [
        "Senza garanzie",
        [
          "L’app è gratuita ed è data così com’è, senza garanzie. Nei limiti permessi dalla legge, chi la fa non risponde dei danni che vengono dal suo uso. Il testo che vale è quello della ",
          ["licenza AGPL 3.0", `${REPOSITORY}/blob/main/LICENSE`],
          ".",
        ],
      ],
      [
        "Marchi",
        [
          "Quadra è un progetto indipendente. Non è di Deel, Zucchetti, TeamSystem, SAP, TIM, Apple, Microsoft, GitHub o Raycast, e non è approvato da loro. I loro nomi e marchi sono dei rispettivi proprietari, e servono solo a dire con cosa funziona l’app.",
        ],
      ],
    ],
  },
  {
    id: "licenze",
    title: "Licenze",
    about: [
      [
        "Quadra",
        [
          "Il codice è di Aldo Testino, Davide Abbattista e di chi vi contribuisce. È aperto, con ",
          ["licenza AGPL 3.0", `${REPOSITORY}/blob/main/LICENSE`],
          ": puoi usarlo, cambiarlo e distribuirlo. Se lo distribuisci, o fai usare in rete una versione cambiata, devi dare anche il suo codice, con la stessa licenza. L’estensione per Raycast ha la licenza MIT. Un plugin che scrivi è tuo, con la licenza che scegli. ",
          ["Come contribuire", `${REPOSITORY}/blob/main/CONTRIBUTING.md`],
          " è su GitHub.",
        ],
      ],
      [
        "Il lavoro di altri",
        [
          "Quadra è fatta con Effect, effect-gpui, GPUI, Bun e altre librerie, con le icone di Lucide e, su Windows, con PDFium. I testi delle licenze sono nella cartella ",
          "“licenses” dell’app, e quelli di ciò che usa il sito in ",
          ["questo file", "licenses.txt"],
          ".",
        ],
      ],
      [
        "I dati",
        [
          "Le addizionali comunali vengono dagli elenchi del ",
          ["Dipartimento delle Finanze", "https://www.finanze.gov.it"],
          ".",
        ],
      ],
    ],
  },
];

const Message = UiSchema.TaggedEnum({});
type H = Html.H<typeof Message.Type>;

const part = (h: H, { about, id, title }: Part) =>
  h.section
    .class("part")
    .id(id)
    .children(
      h.h2.children(title),
      h.div.children(
        ...about.map(([name, ...paragraphs]) =>
          h.div.children(
            h.h3.children(name),
            ...paragraphs.map((words) =>
              h.p.children(
                ...words.map((word) =>
                  typeof word === "string" ? word : h.a.attr("href", word[1]).children(word[0]),
                ),
              ),
            ),
          ),
        ),
      ),
    );

export const Legal = Html.component({
  name: "Legal",
  props: Schema.Struct({ version: Schema.String }),
  model: Schema.Struct({}),
  message: Message,
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.div.children(
      skip(h),
      bar(h, SECTIONS, "./"),
      h.main
        .id("contenuto")
        .class("legal")
        .children(
          h.h1.children("Privacy e note legali"),
          h.p.class("date").children(`Aggiornate il ${DATE}`),
          ...PARTS.map((each) => part(h, each)),
        ),
      ending(h, h.props.version),
    ),
});
