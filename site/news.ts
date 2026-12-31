import type { Notes } from "./page/Release.ts";

// What each version brought, for the page about them (`changelog.html`). It's written by hand
// from `CHANGELOG.md`, shorter and in Italian: what changes for who uses the app, and not how.
// A version that isn't here yet is on the page with the first words of its changelog.

export const NEWS: Readonly<Record<string, Notes>> = {
  "1.5.0": {
    date: "31 dicembre 2026",
    title: "Il 730 di prova, accanto a quello vero",
    added: [
      [
        "730 di prova",
        "Nella pagina di un anno, quanto dovrebbe venire il tuo 730, rigo per rigo: dalle Certificazioni Uniche, o dalle buste paga quando mancano. È una stima, e non si può presentare.",
      ],
      [
        "Il 730 vero",
        "Metti nella cartella il PDF che ti dà l’Agenzia delle Entrate: sta accanto alla stima, con in rosso i righi che non tornano.",
      ],
      [
        "Spese sanitarie",
        "Scrivi quanto hai speso, e la detrazione la calcola l’app. Quello che scrivi c’è ancora la prossima volta.",
      ],
      [
        "Italia e Spagna",
        "Un anno con buste paga dei due Paesi chiede dove avevi la residenza fiscale. Da residente in Italia conta anche lo stipendio spagnolo, e scala l’imposta pagata lì.",
      ],
      [
        "CU dei compensi",
        "Anche quella di una prestazione occasionale o del bonus di una banca: il compenso, la ritenuta e dove si dichiara.",
      ],
      ["Terminale e assistenti", "“quadra 730” e gli assistenti AI danno la stessa stima."],
    ],
    fixed: [
      "Legge le copie di una Certificazione Unica che dà il sito dell’Agenzia delle Entrate.",
      "Riconosce una Certificazione Unica sul modello dell’anno prima, quella che arriva quando un lavoro finisce durante l’anno.",
      "Aggiungendo insieme una Certificazione Unica che c’è già e una sua versione più nuova, la più nuova non viene più ignorata.",
    ],
  },
  "1.4.1": {
    date: "30 dicembre 2026",
    fixed: [
      "Il comando “quadra” non legge più i file “.env” e “bunfig.toml” della cartella in cui parte: potevano cambiare le sue impostazioni e fargli eseguire uno script. Aggiorna prima di aprire con un assistente AI un progetto di cui non ti fidi.",
      "Il comando non manda più niente quando si blocca Bun, il programma che lo fa funzionare. Prima mandava ai suoi autori una segnalazione tecnica dell’errore.",
      "L’IRPEF di una Certificazione Unica con l’“ulteriore detrazione” torna con le buste paga.",
      "Le Certificazioni Uniche di Olivetti trovano le loro buste paga, e il fondo pensione conta la quota di iscrizione dell’azienda. Serve il plugin aggiornato: scarica di nuovo “tim.js” da GitHub, poi installalo con “quadra plugin add tim.js”.",
      "La previsione non ripete ogni mese la quota di iscrizione a un fondo pensione.",
      "Su Windows il pulsante che apre il PDF in un’altra app dice “Apri con l’app predefinita”.",
    ],
  },
  "1.4.0": {
    date: "30 dicembre 2026",
    title: "Buste Paga diventa Quadra, ed è open source",
    added: [
      [
        "Quadra",
        "Il nuovo nome, da “i conti quadrano”, con una nuova icona. Buste paga, impostazioni e plugin restano dove sono.",
      ],
      [
        "Open source",
        "Il codice è pubblico, con licenza AGPL 3.0: chiunque può leggerlo, cambiarlo e contribuire.",
      ],
      [
        "Il comando",
        "Nel Terminale ora è “quadra”. Quello di prima funziona ancora, e così gli assistenti AI e Raycast già collegati.",
      ],
    ],
    fixed: [
      "L’app prende il nuovo nome da sola: su Mac la prima volta che si apre dopo l’aggiornamento, su Windows mentre si installa.",
      "L’app ha dentro le licenze delle librerie con cui è fatta.",
    ],
  },
  "1.3.0": {
    date: "29 dicembre 2026",
    title: "Anche su Windows, e con la Certificazione Unica",
    added: [
      ["Windows", "Windows 10 e 11, x64. Legge le stesse buste paga, con gli stessi plugin."],
      [
        "Certificazione Unica",
        "Sta nella pagina del suo anno, e l’app controlla che torni con le buste paga.",
      ],
      ["CU da Deel", "Arrivano insieme alle buste paga, con una notifica."],
      [
        "Due buste paga in un mese",
        "Nella barra laterale il mese è uno, con la somma e sotto ogni datore di lavoro.",
      ],
    ],
    fixed: [
      "Con gli importi nascosti, la notifica di una nuova busta paga non ne dice il netto.",
      "“In tutto”, sopra il grafico della Panoramica, è la somma degli importi accanto.",
    ],
  },
  "1.2.1": {
    date: "29 dicembre 2026",
    fixed: [
      "Dopo un aggiornamento i widget mostrano di nuovo le cifre, e se ne possono aggiungere.",
    ],
  },
  "1.2.0": {
    date: "29 dicembre 2026",
    title: "Un nuovo aspetto, e la storia di ogni voce",
    shot: ["lines", "“Voci”: tutte le voci a sinistra, e a destra quella scelta, mese per mese"],
    added: [
      ["Voci", "Ogni riga di ogni busta paga, mese per mese. Si cerca, e si esporta in CSV."],
      [
        "Nuovo aspetto",
        "Pagine più pulite, dove solo il netto ha un colore forte. E una nuova icona.",
      ],
      ["L’occhio", "Nasconde ogni importo, anche nei widget e in Raycast."],
      ["Costo per l’azienda", "Scrivi quanto spende, e “Previsione” trova la RAL e il netto."],
      ["IRPEF del 2027", "Lo scaglione del 33% arriva a 55.000 €."],
      ["Quest’anno", "Un secondo widget: il netto dell’anno, e quello che dovrebbe arrivare."],
      ["Raycast", "Un’estensione per cercare buste paga e voci, e aggiungere PDF."],
    ],
    fixed: [
      "La barra laterale segue il mese che stai guardando.",
      "“Da controllare” sta solo nella Panoramica, e si può nascondere.",
      "Nella barra dei menu c’è “Composizione”, per copiare e incollare.",
    ],
  },
  "1.1.0": {
    date: "29 dicembre 2026",
    title: "I plugin nelle impostazioni",
    added: [
      ["Plugin", "Vedi quante buste paga legge ognuno, lo spegni o lo sposti nel Cestino."],
      [
        "Quote invece di euro",
        "Con “%” i mesi sono alti uguale, e si vede quanto resta di ognuno.",
      ],
      ["Cosa è successo", "Nuovi lavori, aumenti e fondo pensione, sopra il mese in cui cambiano."],
    ],
  },
  "1.0.0": {
    date: "29 dicembre 2026",
    title: "Un plugin per ogni busta paga",
    shot: [
      "year",
      "La pagina di un anno: il netto, il lordo, le tasse e un diagramma dal lordo al netto",
    ],
    added: [
      ["Plugin", "Insegnano all’app a leggere altre buste paga. Li può scrivere un assistente AI."],
      ["Una pagina per anno", "Il netto, il lordo e le tasse, a confronto con l’anno prima."],
      ["Come previsto?", "“Cosa è cambiato” mette la busta paga accanto alla sua previsione."],
      ["Dal netto alla RAL", "Scrivi il netto che vorresti, e “Previsione” trova la RAL."],
      [
        "Notifiche e widget",
        "Quando arriva una busta paga su Deel, e l’ultimo netto sulla Scrivania.",
      ],
      ["CSV", "Ogni voce in un foglio di calcolo."],
    ],
    fixed: [
      "Le buste paga di SAP e del gruppo TIM ora vogliono il loro plugin. I PDF restano dove sono.",
      "“Previsione” conta i bonus fiscali restituiti a rate, e si ferma con l’ultima.",
    ],
  },
  "0.7.1": {
    date: "29 dicembre 2026",
    fixed: ["Una busta paga sotto zero dice qual è il debito rimandato al mese dopo."],
  },
  "0.7.0": {
    date: "28 dicembre 2026",
    title: "Ogni fondo pensione",
    added: [
      ["Fondi pensione", "Non solo Fon.Te.: Cometa, Fonchim e gli altri, ognuno con il suo nome."],
      ["Quanto spende l’azienda", "“Previsione” lo dice, con i suoi contributi e il TFR."],
      ["Più datori di lavoro", "I totali di un anno si dividono tra l’uno e l’altro."],
      ["Penali e recuperi", "Hanno un gruppo loro, e non cambiano più lo stipendio o le tasse."],
    ],
    fixed: [
      "Un PDF che l’app non sa leggere viene rifiutato, e non conta più come un mese senza paga.",
    ],
  },
  "0.6.0": {
    date: "28 dicembre 2026",
    title: "Italia o Spagna, a parità di stipendio",
    added: [
      ["Previsione spagnola", "Con l’IRPF ordinario o con la legge Beckham."],
      ["Cambio di lavoro", "Un mese può avere una busta paga per ogni datore di lavoro."],
      ["L’ultima busta paga", "TFR, ferie non godute e addizionali di fine lavoro tornano."],
    ],
  },
  "0.5.0": {
    date: "28 dicembre 2026",
    title: "Buste paga spagnole",
    added: [["Spagna", "Quelle di Deel, da sole o insieme alle italiane."]],
  },
  "0.4.0": {
    date: "28 dicembre 2026",
    title: "In breve, e le prossime dodici",
    shot: [
      "forecast",
      "“Previsione”: la RAL e il resto in alto, e le prossime 12 buste paga in un grafico",
    ],
    added: [
      ["In breve", "Una busta paga in poche righe, e un diagramma di dove va il lordo."],
      ["Previsione", "Una stima delle prossime 12 buste paga, e cosa succede se cambia qualcosa."],
    ],
  },
  "0.3.0": {
    date: "28 dicembre 2026",
    title: "Si aggiorna da sola",
    added: [
      ["Cerca aggiornamenti…", "Trova la versione nuova, la installa e riavvia l’app."],
      ["Barra dei menu", "I comandi dell’app, con le loro scorciatoie."],
    ],
  },
  "0.2.0": {
    date: "27 dicembre 2026",
    title: "Il netto nel tempo",
    added: [
      ["Panoramica", "Il netto e ogni tassa, per mese, per anno o sommati."],
      ["La tua cartella", "Scegli tu dove stanno i PDF."],
    ],
  },
  "0.1.0": {
    date: "27 dicembre 2026",
    title: "La prima versione",
    added: [
      [
        "Buste Paga",
        "Un’app per Mac che legge le buste paga italiane e spiega perché il netto cambia.",
      ],
      ["Anche fuori dalla finestra", "Una riga di comando, un server MCP e le buste paga da Deel."],
    ],
  },
};
