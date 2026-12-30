import type { Document } from "../src/domain/Pdf.ts";
import { monthTitle, number } from "../src/domain/Format.ts";
import { type Demo, TAX_NUMBERS } from "./payslips.ts";

// A made-up payslip as it is printed: what goes where on the page, in PDF points from its
// bottom left. `demo.ts` makes PDFs of it, and the page draws it and has the app read it.

export const PAGE = { width: 595, height: 842 } as const;

export interface Text {
  readonly text: string;
  readonly x: number;
  /** Where it ends. */
  readonly end: number;
  readonly y: number;
  readonly size: number;
  readonly bold: boolean;
  /** 0 is black. */
  readonly gray: number;
}
export interface Paper {
  readonly texts: ReadonlyArray<Text>;
  /** The heights of the lines across the page. */
  readonly rules: ReadonlyArray<number>;
}

const RULE = { from: 27, to: 568, gray: 0.85 } as const;

/** Helvetica's digits all have the same width, so amounts can be lined up without its table. */
const widthOf = (text: string, size: number) =>
  text
    .split("")
    .reduce(
      (width, c) =>
        width + (/[.,\s]/.test(c) ? 278 : c === "%" ? 889 : c === "(" || c === ")" ? 333 : 556),
      0,
    ) *
  (size / 1000);

type Look = Partial<Pick<Text, "size" | "bold" | "gray">>;
const write = (x: number, y: number, text: string, look: Look = {}): Text => {
  const { bold = false, gray = 0.15, size = 8 } = look;
  return { text, x, end: x + widthOf(text, size), y, size, bold, gray };
};
/** Ends at `x`. */
const writeUpTo = (x: number, y: number, text: string, look: Look = {}): Text => {
  const start = x - widthOf(text, look.size ?? 8);
  return { ...write(start, y, text, look), end: x };
};

const DEDUCTION = 493;
const PAY = 568;
const quiet = { gray: 0.45 };
const title = { size: 12, bold: true };
const column = { size: 7, bold: true, gray: 0.45 };

export const paperOf = ({ hours, job, lines, slip }: Demo): Paper => {
  const { employer, ral } = job;
  const money = (value: number) => number(Math.abs(value), 2, true).replace("−", "-");
  const top = 668;
  return {
    rules: [772, 730, 692, 172, 126],
    texts: [
      write(27, 800, employer, title),
      write(27, 786, `Codice fiscale ${TAX_NUMBERS[employer]}`, quiet),
      write(400, 800, monthTitle(slip), title),
      write(400, 786, "Busta paga inventata, a scopo di esempio", quiet),
      write(27, 756, "GIULIA PROVA", { size: 9, bold: true }),
      write(27, 743, "Impiegata, 3. livello, tempo indeterminato", quiet),
      write(400, 756, `TOTALE ${number(ral / 14, 5, true)}`),
      write(400, 743, `Imp. IRPEF ${money(slip.taxable ?? 0)}`),
      write(27, 700, "VOCE", column),
      write(300, 700, "RIFERIMENTO", column),
      write(446, 700, "TRATTENUTE", column),
      write(518, 700, "COMPETENZE", column),
      ...lines.flatMap(({ amount, category, code, label, rate }, i) => {
        const memo = category.startsWith("memo");
        const y = top - i * 19;
        return [
          write(27, y, code, quiet),
          write(72, y, label),
          ...(rate === undefined ? [] : [writeUpTo(345, y, rate)]),
          writeUpTo(
            memo ? 410 : amount > 0 ? PAY : DEDUCTION,
            y,
            memo ? `(${money(amount)})` : money(amount),
          ),
        ];
      }),
      write(27, 156, "FERIE", column),
      ...hours.map((value, i) =>
        writeUpTo([155, 221, 285, 349][i] ?? 0, 140, number(value, 5, true)),
      ),
      writeUpTo(389, 140, "ORE"),
      write(400, 104, "NETTO DEL MESE", column),
      writeUpTo(PAY, 82, `${money(slip.net ?? 0)} €`, { size: 15, bold: true }),
      // The app reads this layout when the PDF names it.
      write(27, 40, "Modello Zucchetti", { size: 6, gray: 0.75 }),
    ],
  };
};

/** The page as the PDF that `demo.ts` writes draws it. */
export const pdfOf = ({ rules, texts }: Paper) => {
  const escaped = (text: string) =>
    text
      .replaceAll("€", "\\200")
      .replaceAll("à", "\\340")
      .replace(/[()]/g, (c) => `\\${c}`);
  return [
    ...rules.map((y) => `${RULE.gray} G 0.5 w ${RULE.from} ${y} m ${RULE.to} ${y} l S`),
    ...texts.map(
      ({ bold, gray, size, text, x, y }) =>
        `BT /${bold ? "F2" : "F1"} ${size} Tf ${gray} g ${x.toFixed(2)} ${y.toFixed(2)} Td (${escaped(text)}) Tj ET`,
    ),
  ].join("\n");
};

const grayOf = (gray: number) =>
  `rgb(${[gray, gray, gray].map((c) => Math.round(c * 255)).join()})`;

/** The same page as an SVG's content. The amounts end where they should, whatever the font. */
export const svgOf = ({ rules, texts }: Paper) => {
  const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  return [
    ...rules.map(
      (y) =>
        `<path d="M${RULE.from} ${PAGE.height - y}H${RULE.to}" stroke="${grayOf(RULE.gray)}" stroke-width=".5"/>`,
    ),
    ...texts.map(({ bold, end, gray, size, text, x, y }) => {
      const isFigure = /^[\d.,()\s%€]+$/.test(text);
      return `<text x="${(isFigure ? end : x).toFixed(2)}" y="${PAGE.height - y}" font-size="${size}" fill="${grayOf(gray)}"${bold ? ' font-weight="700"' : ""}${isFigure ? ' text-anchor="end"' : ""}>${escaped(text)}</text>`;
    }),
  ].join("");
};

/** What the native side reads in that PDF. */
export const documentOf = (demo: Demo, folder: string): Document => {
  const { texts } = paperOf(demo);
  const heights = [...new Set(texts.map(({ y }) => y))].toSorted((a, b) => b - a);
  const rows = heights.map((height) => {
    const own = texts.filter(({ y }) => y === height).toSorted((a, b) => a.x - b.x);
    return {
      page: 0,
      // A row is where the middle of its letters is.
      y: height + (own[0]?.size ?? 8) * 0.35,
      tokens: own.map(({ end, text, x }) => ({ text, x0: x, x1: end })),
    };
  });
  const file = `${demo.slip.key}.pdf`;
  return {
    file,
    path: `${folder}/${file}`,
    hash: `inventata-${demo.slip.key}`,
    pages: [PAGE],
    text: rows.map(({ tokens }) => tokens.map(({ text }) => text).join(" ")).join("\n"),
    rows,
  };
};
