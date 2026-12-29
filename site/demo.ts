import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path } from "effect";
import { paperOf, pdfOf } from "./paper.ts";
import { DEMO } from "./payslips.ts";

// Writes the made-up payslips as PDFs that the app can read: `bun site/demo.ts <folder>`.

// Just enough of a PDF: one page, two of the fonts that every reader has.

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

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = path.resolve(Bun.argv[2] ?? "dist/demo");
  yield* fs.makeDirectory(folder, { recursive: true });
  for (const demo of DEMO) {
    yield* fs.writeFileString(path.join(folder, `${demo.slip.key}.pdf`), pdf(pdfOf(paperOf(demo))));
  }
  yield* Console.log(`${DEMO.length} payslips in ${folder}`);
});

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
