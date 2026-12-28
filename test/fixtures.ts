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
}): Document => ({
  file: options.file ?? "cedolino.pdf",
  path: `/tmp/${options.file ?? "cedolino.pdf"}`,
  hash: options.hash ?? options.month,
  pages: [{ width: 595, height: 842 }],
  text: `ZUCCHETTI\n${options.month}\nTOTALE 1.000,00000`,
  rows: [
    ...rowsOf(options.lines, zucchettiEdge),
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

export const simple = (month: string, hash = month, file?: string) =>
  zucchetti({
    month,
    hash,
    lines: [pay("1.000,00"), irpef("200,00")],
    net: "800,00",
    ...(file !== undefined && { file }),
  });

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
