import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path } from "effect";
import { monthTitle, number } from "../src/domain/Format.ts";
import { DEMO, type Demo, TAX_NUMBERS } from "./payslips.ts";

// Writes the made-up payslips as PDFs that the app can read: `bun site/demo.ts <folder>`.

// Just enough of a PDF: one page, two of the fonts that every reader has.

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

const escaped = (text: string) =>
  text
    .replaceAll("€", "\\200")
    .replaceAll("à", "\\340")
    .replace(/[()]/g, (c) => `\\${c}`);

const write = (x: number, y: number, text: string, size = 8, font = "F1", gray = 0.15) =>
  `BT /${font} ${size} Tf ${gray} g ${x.toFixed(2)} ${y.toFixed(2)} Td (${escaped(text)}) Tj ET`;
/** Ends at `x`. */
const writeUpTo = (x: number, y: number, text: string, size = 8, font = "F1", gray = 0.15) =>
  write(x - widthOf(text, size), y, text, size, font, gray);
const line = (y: number) => `0.85 G 0.5 w 27 ${y} m 568 ${y} l S`;

const pdf = (content: string) => {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  let text = "%PDF-1.4\n";
  const places = objects.map((object, i) => {
    const place = text.length;
    text += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(place).padStart(10, "0")} 00000 n \n`;
  });
  const size = objects.length + 1;
  return `${text}xref\n0 ${size}\n0000000000 65535 f \n${places.join("")}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`;
};

const DEDUCTION = 493;
const PAY = 568;

const page = ({ hours, job, lines, slip }: Demo) => {
  const { employer, ral } = job;
  const money = (value: number) => number(Math.abs(value), 2, true).replace("−", "-");
  const top = 668;
  return pdf(
    [
      write(27, 800, employer, 12, "F2"),
      write(27, 786, `Codice fiscale ${TAX_NUMBERS[employer]}`, 8, "F1", 0.45),
      write(400, 800, monthTitle(slip), 12, "F2"),
      write(400, 786, "Busta paga inventata, a scopo di esempio", 8, "F1", 0.45),
      line(772),
      write(27, 756, "GIULIA PROVA", 9, "F2"),
      write(27, 743, "Impiegata, 3. livello, tempo indeterminato", 8, "F1", 0.45),
      write(400, 756, `TOTALE ${number(ral / 14, 5, true)}`),
      write(400, 743, `Imp. IRPEF ${money(slip.taxable ?? 0)}`),
      line(730),
      write(27, 700, "VOCE", 7, "F2", 0.45),
      write(300, 700, "RIFERIMENTO", 7, "F2", 0.45),
      write(446, 700, "TRATTENUTE", 7, "F2", 0.45),
      write(518, 700, "COMPETENZE", 7, "F2", 0.45),
      line(692),
      ...lines.flatMap(({ amount, category, code, label, rate }, i) => {
        const memo = category.startsWith("memo");
        const y = top - i * 19;
        const text = memo ? `(${money(amount)})` : money(amount);
        return [
          write(27, y, code, 8, "F1", 0.45),
          write(72, y, label),
          ...(rate === undefined ? [] : [writeUpTo(345, y, rate)]),
          writeUpTo(memo ? 410 : amount > 0 ? PAY : DEDUCTION, y, text),
        ];
      }),
      line(172),
      write(27, 156, "FERIE", 7, "F2", 0.45),
      ...hours.map((value, i) =>
        writeUpTo([155, 221, 285, 349][i] ?? 0, 140, number(value, 5, true)),
      ),
      writeUpTo(389, 140, "ORE"),
      line(126),
      write(400, 104, "NETTO DEL MESE", 7, "F2", 0.45),
      writeUpTo(PAY, 82, `${money(slip.net ?? 0)} €`, 15, "F2"),
      // The app reads this layout when the PDF names it.
      write(27, 40, "Modello Zucchetti", 6, "F1", 0.75),
    ].join("\n"),
  );
};

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = path.resolve(Bun.argv[2] ?? "dist/demo");
  yield* fs.makeDirectory(folder, { recursive: true });
  for (const demo of DEMO) {
    yield* fs.writeFileString(path.join(folder, `${demo.slip.key}.pdf`), page(demo));
  }
  yield* Console.log(`${DEMO.length} payslips in ${folder}`);
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
