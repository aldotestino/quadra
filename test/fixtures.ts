import sapPlugin from "../plugins/sap.js";
import timPlugin from "../plugins/tim.js";
import type { Document, Row, Token } from "../src/domain/Pdf.ts";

export interface Plugin {
  readonly format?: unknown;
  readonly country?: unknown;
  readonly matches: (document: Document) => boolean;
  readonly read: (document: Document) => unknown;
}

/** What the native host adds to a PDF that a plugin wants. The reading is copied there too. */
export const plug = (document: Document, plugin: Plugin): Document => {
  if (!plugin.matches(document)) return document;
  const { country, format } = plugin;
  const reading = structuredClone(plugin.read(document));
  return { ...document, plugin: { file: "mine.js", format, country, reading, error: null } };
};

// Made-up payslips in the real layouts. No real figures here.

const DEDUCTION = 493;
const PAY = 568;

const token = (text: string, x1: number): Token => ({ text, x0: x1 - text.length * 5, x1 });

interface Line {
  readonly code: string;
  readonly label: string;
  readonly amount: string;
  readonly at: "pay" | "deduction" | "info";
  readonly extra?: ReadonlyArray<string>;
}

const zucchettiEdge = { pay: PAY, deduction: DEDUCTION, info: 314 };
const teamsystemEdge = { pay: 386, deduction: 443, info: 314 };

const rowsOf = (lines: ReadonlyArray<Line>, edges: typeof zucchettiEdge): Array<Row> =>
  lines.map(({ amount, at, code, extra = [], label }, i) => ({
    page: 0,
    y: 700 - i * 10,
    tokens: [
      token(`${code} ${label}`, 180),
      ...extra.map((text, j) => token(text, 260 + j * 60)),
      token(amount, edges[at]),
    ],
  }));

export const zucchetti = (options: {
  readonly month: string;
  readonly lines: ReadonlyArray<Line>;
  readonly net: string;
  readonly hash?: string;
  readonly file?: string;
  /** Its tax number and name. */
  readonly employer?: string;
  readonly rows?: ReadonlyArray<Row>;
}): Document => ({
  file: options.file ?? "cedolino.pdf",
  path: `/tmp/${options.file ?? "cedolino.pdf"}`,
  hash: options.hash ?? options.month,
  pages: [{ width: 595, height: 842 }],
  text: `ZUCCHETTI\n${options.employer ?? ""}\n${options.month}\nTOTALE 1.000,00000`,
  rows: [
    ...rowsOf(options.lines, zucchettiEdge),
    ...(options.rows ?? []),
    { page: 0, y: 100, tokens: [token(`${options.net} €`, PAY)] },
  ],
});

export const teamsystem = (options: {
  readonly month: string;
  readonly lines: ReadonlyArray<Line>;
  readonly net: string;
}): Document => ({
  file: "vecchio.pdf",
  path: "/tmp/vecchio.pdf",
  hash: options.month,
  pages: [{ width: 595, height: 842 }],
  text: `Teamsystem\n${options.month}\nRETR. DI FATTO 1.000,00\nNETTO BUSTA ${options.net}`,
  rows: rowsOf(options.lines, teamsystemEdge),
});

export const pay = (amount: string): Line => ({
  code: "Z00020",
  label: "Retribuzione Ordinaria",
  amount,
  at: "pay",
});
export const irpef = (amount: string): Line => ({
  code: "F03020",
  label: "Ritenute IRPEF",
  amount,
  at: "deduction",
});
export const fonte = (amount: string, rate: string): Line => ({
  code: "Z20003",
  label: "Contr. vol. FONTE su retr.TFR",
  amount,
  at: "deduction",
  extra: [`${rate} %`],
});

export const simple = (month: string, hash = month, file?: string, employer?: string) =>
  zucchetti({
    month,
    hash,
    lines: [pay("1.000,00"), irpef("200,00")],
    net: "800,00",
    ...(file !== undefined && { file }),
    ...(employer !== undefined && { employer }),
  });

/** Zucchetti's holiday hours: there, earned, taken and left, with an empty one left out. */
export const holidays = (...hours: ReadonlyArray<string | undefined>): Row => ({
  page: 0,
  y: 120,
  tokens: [
    ...[155, 221, 285, 349].flatMap((edge, i) => {
      const text = hours[i];
      return text === undefined ? [] : [token(text, edge)];
    }),
    token("ORE", 389),
  ],
});

interface SapOptions {
  /** `MM/YYYY`. */
  readonly month: string;
  readonly lines: ReadonlyArray<Line>;
  /** What the boxes below the lines say. */
  readonly inps: string;
  readonly tax: string;
  readonly taxes: string;
  readonly settlement?: string;
  readonly tfrTax?: string;
  /** What the employee, the employer and the TFR give to a pension fund, and what is taken. */
  readonly pension?: readonly [string, string, string, string];
  readonly regional?: string;
  readonly rounding?: readonly [string, string];
  /** Holiday hours left, or null when that row is empty. */
  readonly left?: string | null;
  readonly net: string;
}

/** SAP's layout, with contributions and taxes in boxes. */
export const sap = (options: SapOptions): Document => {
  const cells = (...all: ReadonlyArray<readonly [string | undefined, number]>) =>
    all.flatMap(([text, x1]) => (text === undefined ? [] : [token(text, x1)]));
  const rows = [
    cells(["Imponibile", 75], ["Contributi", 141], ["Ctr IVS 1%", 194], ["TRATTENUTE", 471]),
    cells(["V M", 27], ["1.000,00", 71], [options.inps, 141]),
    cells(["D C", 27], [options.inps, 480]),
    cells(["Prev.Comp.C/Dip Prev.Comp.C/Az.", 167], ["Irpef TFR/Antic", 419]),
    cells(
      ["P M", 27],
      [options.pension?.[0], 97],
      [options.pension?.[1], 167],
      [options.pension?.[2], 243],
      [options.tfrTax, 409],
    ),
    cells(["C A", 27], [options.pension?.[3], 480]),
    cells(["Imp. IRPEF", 75], ["Irpef Lorda", 132], ["IRPEF Netta", 331]),
    cells(["I M", 27], ["900,00", 75], [options.tax, 326], ["FISCALI", 462]),
    // A long amount touches the name of its row.
    [token("S A 10.900,00", 75)],
    cells(["C C", 27], [options.settlement, 331], [options.taxes, 480]),
    cells(["Add.Reg.AP", 75], ["Add.Reg.AC", 128], ["TOTALE", 463]),
    cells(["E M", 27], [options.regional, 67], ["TRATTENUTE", 471]),
    cells(["IBAN", 40], ["EUR", 296], [options.net, 366], ["ARR.MESE PREC", 471]),
    cells([options.rounding?.[0], 471], [options.rounding?.[1], 537]),
    cells(["SPETT.", 49], ["FERIE", 88], ["P.A.R.", 125]),
    cells(["Spett.", 44], ["160,00", 88], ["104,00", 124]),
    cells(["Residuo", 49], [options.left ?? undefined, 88], ["20,00", 124]),
  ].filter((tokens) => tokens.length > 0);
  const document = {
    file: "libro unico.pdf",
    path: "/tmp/libro unico.pdf",
    hash: options.month,
    pages: [{ width: 595, height: 842 }],
    text: `LIBRO UNICO DEL LAVORO\nEsempio SPA Sede Legale: Roma C.F.01234567890 PERIODO\n${options.month}\nC.C.N.L. Metalmeccanico\nRETRIBUZIONE MENSILE 1.000,00\nARR.MESE PREC ARR.MESE CORR\nNETTO A PAGARE\n${options.net}`,
    rows: [
      ...rowsOf(options.lines, { pay: 537, deduction: 475, info: 409 }),
      ...rows.map((tokens, i) => ({ page: 0, y: 300 - i * 10, tokens })),
    ],
  };
  return plug(document, sapPlugin);
};

interface TimOptions {
  readonly month: string;
  readonly lines: ReadonlyArray<Line>;
  /** What is paid and taken in all. */
  readonly totals: readonly [string, string];
  /** Left out when nothing is paid. */
  readonly net?: string;
  /** What the TFR and the employer give to the pension fund. */
  readonly pension?: readonly [string, string];
  /** Days of holiday: to take and left, this year's and the last one's. */
  readonly days?: readonly [readonly [string, string], readonly [string, string]];
  readonly company?: string;
  readonly ended?: boolean;
}

/** The TIM group's layout, with contributions and taxes in lines without a code. */
export const tim = (options: TimOptions): Document => {
  const { company = "A200", days, pension, totals } = options;
  const edges = { pay: 456, deduction: 553, info: 285 };
  const rows = [
    [token(`70000000 ${company} ABCD S001`, 557)],
    [token(`Competenze mese: ${options.month}`, 204)],
    [token("MINIMO", 87), token("CONTINGENZA", 155), token("ANZIANITA'", 558)],
    // The last one is how many raises there are.
    [token("900,00", 94), token("100,00", 152), token("2", 545)],
    [token("VOCE", 63), token("DESCRIZIONE VOCE", 208), token("TRATTENUTE", 534)],
    ...options.lines.map(({ amount, at, code, extra = [], label }) => [
      token(`${code} ${label}`.trim(), 200),
      ...extra.map((text) => token(text, 377)),
      token(amount, edges[at]),
    ]),
    [
      token("CONTRIBUTI PREVIDENZIALI E ASSISTENZIALI", 189),
      token("TOTALE", 397),
      token(totals[0], 457),
      token("TOTALE", 487),
      token(totals[1], 553),
    ],
    [
      token("FPLD", 56),
      token("1000,00", 153),
      token("90,00-", 205),
      ...(options.net === undefined ? [] : [token(options.net, 522)]),
    ],
    [token("QUOTA TFR", 244), ...(pension ? [token(pension[0], 369)] : [])],
    [token("UOTA AZIENDA", 256)],
    [token("Q", 220), ...(pension ? [token("1000,00", 322), token(pension[1], 374)] : [])],
    [token("TOTALE", 160), token("QUOTA DEDUCIBILE", 265)],
    [token("RITENUTE FISCALI", 102)],
    [token("PROGRESSIVI ANNO", 92), token("2700,00", 171), token("600,00-", 272)],
    [token("DETTAGLIO DETRAZIONI", 117)],
    ...(["DIRITTO", "RESIDUO"] as const).map((name, i) => [
      token(name, 67),
      ...(days ? [token(days[0][i] ?? "", 110), token(days[1][i] ?? "", 144)] : []),
      token("32,00", 216),
    ]),
    [token("FESTIV.", 104)],
    [token("RESIDUO", 67), token("40", 364)],
  ];
  const document = {
    file: "tim.pdf",
    path: "/tmp/tim.pdf",
    hash: `${company} ${options.month}`,
    pages: [{ width: 595, height: 842 }],
    text: `Competenze mese: ${options.month}\n${options.ended === true ? "CESSAZIONE 20.03.2027\n" : ""}TIM PER NOI - n° Telefono`,
    rows: rows.map((tokens, i) => ({ page: 0, y: 800 - i * 10, tokens })),
  };
  return plug(document, timPlugin);
};

interface SpanishLine {
  readonly label: string;
  readonly amount: string;
  readonly at: "pay" | "deduction";
  readonly days?: string;
}

/** Deel's Spanish layout. Commas come out of the left columns on a row of their own. */
export const spanish = (options: {
  readonly month: string;
  readonly lines: ReadonlyArray<SpanishLine>;
  readonly net: string;
}): Document => {
  const names = [token("CONCEPTO", 300), token("DEVENGOS", 469), token("DEDUCCIONES", 557)];
  const totals = [token("T. DEVENGADO", 476), token("T. A DEDUCIR", 554)];
  const lines = options.lines.flatMap(({ amount, at, days = "30 00", label }) =>
    at === "pay"
      ? [
          [
            token(days, 89),
            token("10 00", 145),
            token("7", 178),
            token(label, 260),
            token(amount, 485),
          ],
          [token(",", 82), token(",", 137), token(",", 477)],
        ]
      : [[token(label, 325), token(amount, 566)]],
  );
  return {
    file: "nomina.pdf",
    path: "/tmp/nomina.pdf",
    hash: options.month,
    pages: [{ width: 595, height: 842 }],
    text: `DEVENGOS DEDUCCIONES\nMensual - 1 ${options.month} a 28 ${options.month}\nLíquido a Percibir\n${options.net}`,
    rows: [
      names,
      ...lines,
      totals,
      // The employer's share, under the totals.
      [token("Desempleo", 118), token("1000,00", 386), token("5,50 %", 459), token("55,00", 531)],
    ].map((tokens, i) => ({ page: 0, y: 700 - i * 5, tokens })),
  };
};

export const spanishPay = (amount: string, days?: string): SpanishLine => ({
  label: "*Salario Base",
  amount,
  at: "pay",
  ...(days !== undefined && { days }),
});
export const pagaExtra: SpanishLine = { label: "*Paga Extra 1", amount: "100 00", at: "pay" };
export const irpf = (amount: string, rate: string): SpanishLine => ({
  label: `Tributación IRPF(${rate}%)`,
  amount,
  at: "deduction",
});

export const simpleSpanish = (month: string) =>
  spanish({
    month,
    lines: [spanishPay("1000 00"), pagaExtra, irpf("200,00", "18.18")],
    net: "900,00",
  });

/** Where a box's figure is from its number, which each printer of the form does its own
 * way: beside it, under it on the right, or just under and further right. */
const PLACES = { beside: [19, 0], under: [60, -8], right: [50, -4] } as const;

/** A made-up "Certificazione Unica" about fees, as the tax office's site gives it: with the
 * filing's number at the top, and a page for each fee, whose boxes start from 1 again. */
export const feeCertificate = (options: {
  /** The year of the income. */
  readonly year: number;
  readonly payer?: string;
  readonly name?: string;
  readonly fees: ReadonlyArray<{
    readonly reason?: string;
    /** What box 6 has. */
    readonly code?: string;
    readonly boxes: Readonly<Record<number, string>>;
  }>;
  /** Whether the form of the first page is a drawing, so its words aren't there. */
  readonly drawn?: boolean;
  readonly file?: string;
  readonly hash?: string;
}): Document => {
  const { drawn = false, name = "BANCA ESEMPIO", payer = "11122233344", year } = options;
  const row = (page: number, y: number, ...words: ReadonlyArray<readonly [number, string]>) => ({
    page,
    y,
    tokens: words.map(([x0, text]) => ({ text, x0, x1: x0 + text.length * 5 })),
  });
  const filing = (page: number) =>
    row(
      page,
      816,
      [80, "Identificativo"],
      [152, "dichiarazione:"],
      [224, "99988877766"],
      [282, "-"],
    );
  const rows = [
    filing(0),
    ...(drawn
      ? [row(0, 765, [474, String(year)])]
      : [
          row(0, 772, [367, "COMMI"], [402, "6-ter"], [423, "e"], [431, "6-quater,"]),
          row(0, 766, [375, "RELATIVA"], [417, "ALL’ANNO"], [479, String(year)]),
        ]),
    row(0, 679, [125, payer], ...name.split(" ").map((word, i) => [268 + i * 60, word] as const)),
    row(0, 535, [125, "RSSMRA80A01H501U"], [268, "ROSSI"], [440, "MARIO"]),
    ...options.fees.flatMap(({ boxes, code, reason }, i) => {
      const page = i + 1;
      const figures = (...at: ReadonlyArray<readonly [number, number]>) =>
        at.flatMap(([number, x]) => {
          const value = boxes[number];
          return value === undefined ? [] : [[x, value] as const];
        });
      return [
        filing(page),
        row(page, 810, [28, "Codice"], [505, "Mod."], [523, "N."], [542, String(page)]),
        row(
          page,
          785,
          [163, "CERTIFICAZIONE"],
          [244, "LAVORO"],
          [287, "AUTONOMO,"],
          [356, "PROVVIGIONI"],
          [426, "E"],
          [434, "REDDITI"],
          [473, "DIVERSI"],
        ),
        row(page, 747, [122, "1"]),
        row(
          page,
          739,
          [28, "TIPOLOGIA"],
          ...(reason === undefined ? [] : [[125, reason] as const]),
        ),
        row(page, 724, [28, "DATI"], [43, "FISCALI"]),
        row(page, 712, [158, "2"], [216, "3"], [302, "4"], [454, "5"]),
        row(page, 703, ...figures([4, 371], [5, 528])),
        row(page, 676, [122, "6"], [158, "7"], [302, "8"], [454, "9"]),
        row(
          page,
          667,
          ...(code === undefined ? [] : [[129, code] as const]),
          ...figures([7, 216], [8, 359], [9, 522]),
        ),
        row(page, 640, [158, "10"], [302, "11"], [454, "12"]),
        row(page, 631, ...figures([10, 216])),
        row(page, 508, [28, "DATI"], [43, "PREVIDENZIALI"]),
        row(page, 424, [158, "34"], [302, "35"], [454, "36"]),
      ];
    }),
  ].filter(({ tokens }) => tokens.length > 0);
  const law = drawn ? "" : `COMMI 6-ter e 6-quater, RELATIVA ALL’ANNO\n${year}\n`;
  const file = options.file ?? "compenso.pdf";
  return {
    file,
    path: `/tmp/${file}`,
    hash: options.hash ?? `fee ${year} ${payer}`,
    pages: [0, ...options.fees].map(() => ({ width: 595, height: 842 })),
    text: `${law}CERTIFICAZIONE LAVORO AUTONOMO, PROVVIGIONI E REDDITI DIVERSI`,
    rows,
  };
};

/** A made-up "Certificazione Unica", with a token for each word, as the native side reads a
 * form. Boxes are by their numbers: the ones of the income's page, the ones of INPS, which
 * start from 1 again, and the others, whose numbers are theirs alone. */
export const certificate = (options: {
  /** The year of the income. The form is the year after's. */
  readonly year: number;
  /** The employer's tax number and name. */
  readonly employer?: string;
  readonly name?: string;
  readonly fiscal?: Readonly<Record<number, string>>;
  readonly inps?: Readonly<Record<number, string>>;
  readonly others?: Readonly<Record<number, string>>;
  readonly place?: keyof typeof PLACES;
  /** The days of work. Null leaves their box empty. */
  readonly days?: number | null;
  /** When the job began and ended, as `DD/MM/YYYY`. It goes on when it has no end. */
  readonly start?: string;
  readonly end?: string;
  readonly file?: string;
  readonly hash?: string;
  /** Where the year is in the text. Some printers have it far from "ALL'ANNO". */
  readonly yearInText?: "beside" | "elsewhere" | "sheet";
  /** The form's title, with the form's own year: one word, `UNICA2026`, or two. A form whose
   * first page is a drawing has none. */
  readonly title?: ReadonlyArray<string>;
  /** Whether the form of the first page is a drawing, as in the tax office's copies of some
   * years: its words aren't there, and the filing's number is at the top. */
  readonly drawn?: boolean;
}): Document => {
  const { employer = "01234567890", name = "ESEMPIO S.P.A.", place = "beside", year } = options;
  const [dx, dy] = PLACES[place];
  const words: Array<{ page: number; y: number; text: string; x: number }> = [];
  const say = (page: number, y: number, x: number, ...texts: ReadonlyArray<string>) =>
    texts.forEach((text, i) => words.push({ page, y, text, x: x + i * 42 }));
  /** A box's number, and what it has. */
  const box = (page: number, y: number, x: number, number: number, value?: string) => {
    say(page, y, x, String(number));
    if (value !== undefined) say(page, y + dy, x + dx, value);
  };

  // The first page: whose it is. The person's own details are there too.
  (options.title ?? []).forEach((text, i) => words.push({ page: 0, y: 815, text, x: 30 + i * 30 }));
  const drawn = options.drawn === true;
  if (drawn) {
    say(0, 816, 80, "Identificativo", "dichiarazione:", "99988877766");
    say(0, 765, 474, String(year));
  } else {
    say(0, 800, 100, "COMMI", "6-ter", "e", "6-quater,");
    say(0, 780, 100, "RELATIVA", "ALL’ANNO");
    // The year is beside those words, and a printer can have something else between them.
    if (options.yearInText === "elsewhere") say(0, 780, 184, "N.", String(year));
    else if (options.yearInText !== "sheet") say(0, 780, 184, String(year));
  }
  say(0, 740, 60, "1");
  say(0, 740, 80, employer);
  say(0, 740, 300, "2");
  say(0, 740, 320, ...name.split(" "));
  say(0, 740, 560, "3");
  say(0, 700, 60, "1");
  say(0, 700, 80, "RSSMRA80A01H501U");
  say(0, 700, 320, "ROSSI", "MARIO");
  say(0, 680, 80, "14", "06", "1980");
  say(0, 640, 80, "20", "02", String(year + 1));

  // The income and what was withheld on it.
  const fiscal = options.fiscal ?? {};
  say(1, 790, 27, "DATI", "FISCALI");
  [1, 2, 3, 4].forEach((number, i) => box(1, 740, 120 + i * 113, number, fiscal[number]));
  // The days, and the day the job began: figures that aren't amounts, beside their numbers.
  say(1, 700, 120, "5");
  say(1, 700, 224, "6");
  const { days = 214 } = options;
  if (days !== null) say(1, 700 + dy, 236, String(days));
  say(1, 700, 280, "7");
  say(1, 700, 322, "8");
  const { end, start = `15/11/${year - 1}` } = options;
  say(1, 700, 336, ...start.split("/"));
  say(1, 700, 456, "9");
  if (end !== undefined) say(1, 700, 468, ...end.split("/"));
  say(1, 700, 590, "10");
  say(1, 650, 27, "RITENUTE");
  say(1, 637, 137, "Ritenute", "Irpef");
  // A year in a box's own caption, between its number and its figure.
  say(1, 636, 354, "Saldo");
  say(1, 636, 396, String(year));
  [21, 22, 26, 27, 29].forEach((number, i) => box(1, 630, 118 + i * 90, number, fiscal[number]));
  [361, 362, 367, 368].forEach((number, i) => box(1, 236, 118 + i * 111, number, fiscal[number]));
  say(1, 88, 118, "390", "1");
  box(1, 88, 210, 391, fiscal[391]);
  say(1, 88, 330, "392");

  // Every other box, each with an empty one beside it.
  say(2, 790, 27, "PREVIDENZA", "COMPLEMENTARE");
  Object.entries(options.others ?? {}).forEach(([number, value], i) => {
    box(2, 760 - i * 30, 118, Number(number), value);
    say(2, 760 - i * 30, 330, String(Number(number) + 1));
  });

  // INPS, whose boxes start from 1 again.
  const inps = options.inps ?? {};
  say(3, 790, 27, "DATI", "PREVIDENZIALI");
  say(3, 740, 27, "SEZIONE", "1");
  say(3, 740, 120, "1");
  say(3, 740, 132, "7012345678");
  say(3, 740, 230, "2", "X");
  say(3, 740, 300, "3");
  box(3, 740, 340, 4, inps[4]);
  say(3, 740, 440, "5");
  box(3, 740, 470, 6, inps[6]);

  const pages = [0, 1, 2, 3];
  const rows = pages.flatMap((page) =>
    [...new Set(words.filter((word) => word.page === page).map((word) => word.y))].map((y) => ({
      page,
      y,
      tokens: words
        .filter((word) => word.page === page && word.y === y)
        .toSorted((a, b) => a.x - b.x)
        .map(({ text, x }) => ({ text, x0: x, x1: x + text.length * 5 })),
    })),
  );
  const where =
    options.yearInText === "elsewhere"
      ? `RELATIVA ALL'ANNO\nDATI ANAGRAFICI\n${employer}\n${year}`
      : options.yearInText === "sheet"
        ? `RELATIVA ALL’ANNO\nPERIODO D’IMPOSTA ${year}`
        : `RELATIVA ALL’ANNO ${year}`;
  return {
    file: options.file ?? "cu.pdf",
    path: `/tmp/${options.file ?? "cu.pdf"}`,
    hash: options.hash ?? `cu ${year} ${employer}`,
    pages: pages.map(() => ({ width: 595, height: 842 })),
    text: drawn
      ? "CERTIFICAZIONE LAVORO DIPENDENTE, ASSIMILATI ED ASSISTENZA FISCALE\nDATI FISCALI"
      : `CERTIFICAZIONE DI CUI ALL’ART. 4, COMMI 6-ter e\n6-quater, DEL D.P.R. 22 LUGLIO 1998, n. 322, ${where}`,
    rows,
  };
};

/** What a line of the taxes has in its columns: what is given back and what is taken, and in
 * the columns apart what is too little for either. */
interface Settled {
  readonly back?: number;
  /** How much of it pays other taxes with the F24, and isn't paid out. */
  readonly used?: number;
  readonly little?: number;
  readonly taken?: number;
  readonly kept?: number;
}

/** A made-up "modello 730" as the tax office gives it back, with the rows of its 730-3 as the
 * native side reads them: the number of each line at the left edge, its name, and the figure
 * joined to what the form prints for the cents. The comma of the cents comes out on a row of
 * its own, and so can the point of the thousands. */
export const filedReturn = (options: {
  /** The year of the income. The form is the year after's. */
  readonly year: number;
  /** What who declares has on each line, up to 83, and what the spouse has. */
  readonly lines?: Readonly<Record<number, number>>;
  readonly spouse?: Readonly<Record<number, number>>;
  /** The lines whose point between thousands comes out apart. */
  readonly spaced?: ReadonlyArray<number>;
  /** The taxes' lines, from 91 on, and the spouse's, from 111 on. */
  readonly results?: Readonly<Record<number, Settled>>;
  /** The lines whose figure has only the comma beside it, and the cents on the row above. */
  readonly split?: ReadonlyArray<number>;
  readonly file?: string;
  readonly hash?: string;
}): Document => {
  const { lines = {}, results = {}, spaced = [], split = [], spouse = {}, year } = options;
  const at = (text: string, x0: number): Token => ({ text, x0, x1: x0 + text.length * 4.4 });
  /** `1.671`, as the form has a figure. */
  const figure = (amount: number) =>
    `${amount < 0 ? "-" : ""}${String(Math.abs(amount)).replace(/\B(?=(\d{3})+$)/g, ".")}`;
  /** A figure that ends where its box does, with the cents after it. */
  const box = (amount: number | undefined, end: number, cents: string, apart = false) => {
    if (amount === undefined || amount === 0) return at(cents.trim(), end - 10);
    const text = `${apart ? figure(amount).replace(".", " ") : figure(amount)} ${cents}`.trim();
    return at(text, end - text.length * 4.4);
  };
  const rows: Array<Row> = [];
  const put = (page: number, y: number, ...tokens: ReadonlyArray<Token>) =>
    rows.push({ page, y, tokens: [...tokens] });
  const header = (page: number, y: number, title: string) =>
    put(
      page,
      y,
      at(title, 33),
      at("1", 332),
      at("DICHIARANTE", 356),
      at("2", 410),
      at("CONIUGE", 437),
    );

  // The form's own pages come first: nothing of them is read.
  put(0, 790, at(`MODELLO 730/${year + 1}`, 180), at(`Redditi ${year}`, 262));
  put(0, 640, at("QUADRO A - Redditi dei terreni", 42));
  put(1, 790, at("QUADRO C - Redditi di lavoro dipendente e assimilati", 42));
  put(1, 700, at("C1", 30), at("2", 44), at("1", 68), at("12.345 00", 110));

  // The summary of the incomes and the credits, then the taxes.
  put(2, 790, at("MODELLO 730-3", 130), at(`Redditi ${year}`, 253));
  const pages = [
    {
      page: 2,
      numbers: [
        1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32,
        33, 34, 37, 38, 48,
      ],
    },
    {
      page: 3,
      numbers: [50, 53, 59, 60, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 83],
    },
  ];
  for (const { numbers, page } of pages) {
    header(page, 760, "RIEPILOGO");
    numbers.forEach((number, i) => {
      const y = 744 - i * 12;
      put(
        page,
        y,
        at(String(number), number > 9 ? 35 : 37),
        at(`RIGO ${number}`, 53),
        box(lines[number], 410, "00", spaced.includes(number)),
        box(spouse[number], 489, "00"),
      );
      put(
        page,
        y - 5,
        ...(spaced.includes(number) ? [at(".", 377)] : []),
        at(",", 399),
        at(",", 478),
      );
    });
  }
  /** The table of the taxes: of who declares from 91, of the spouse from 111. */
  const taxes = (first: number, top: number) => {
    put(3, top + 22, at("LIQUIDAZIONE DELLE IMPOSTE", 44), at("CREDITI", 309), at("DEBITI", 499));
    [0, 1, 2, 3, 4, 5, 6].forEach((offset, i) => {
      const number = first + offset;
      const found = results[number] ?? {};
      const y = top - i * 12;
      const cents = split.includes(number) ? "," : ",00";
      const names = ["IRPEF", "ADDIZIONALE REGIONALE IRPEF", "ADDIZIONALE COMUNALE IRPEF"];
      // The first line has the numbers of the columns beside its own.
      put(
        3,
        y,
        at(String(number), 35),
        ...(offset === 0
          ? [at("2", 209), at("3", 252), at("4", 317), at("5", 382), at("6", 446), at("7", 490)]
          : offset === 1
            ? [at("1", 173), ...(split.includes(number) ? [at("00", 306), at("00", 436)] : [])]
            : []),
      );
      put(
        3,
        y - 4,
        at(names[offset] ?? `ACCONTO ${number}`, 54),
        // A code is in the first column: it isn't a figure.
        ...(offset === 1 ? [at("07", 181)] : []),
        ...(offset < 3
          ? [
              box(found.little, 250, cents),
              box(found.back, 315, cents),
              box(found.used, 380, cents),
              box((found.back ?? 0) - (found.used ?? 0), 444, cents),
              box(found.kept, 488, cents),
            ]
          : []),
        box(found.taken, 567, cents),
      );
    });
  };
  taxes(91, 331);
  taxes(111, 175);
  // And the pages after, whose lines have other numbers.
  put(
    4,
    790,
    at("ALTRI DATI", 34),
    at("1", 332),
    at("DICHIARANTE", 356),
    at("2", 410),
    at("CONIUGE", 437),
  );
  put(
    4,
    760,
    at("137", 33),
    at("Reddito di riferimento per agevolazioni fiscali", 53),
    at("9.999 00", 372),
  );
  put(5, 700, at("163", 33), at("7.777 00", 520));

  const file = options.file ?? "730.pdf";
  return {
    file,
    path: `/tmp/${file}`,
    hash: options.hash ?? `730 ${year}`,
    pages: [0, 1, 2, 3, 4, 5].map(() => ({ width: 595, height: 842 })),
    text: `MODELLO 730/${year + 1}\nRedditi ${year}\nMODELLO 730-3 Redditi ${year}\nprospetto di liquidazione`,
    rows,
  };
};
