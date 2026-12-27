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
