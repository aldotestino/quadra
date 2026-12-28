import type { Document, Row, Token } from "../src/domain/Pdf.ts";

// Made-up payslips in the two real layouts. No real figures here.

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
  return {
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
