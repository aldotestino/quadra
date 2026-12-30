import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Layer } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

// Writes `src/domain/towns.json` from the Finance Department's list of municipal
// surtax rates: `bun scripts/towns.ts 2026`. Rates change every year. The regions'
// are in `src/domain/Places.ts`. A year before the list's, such as
// `bun scripts/towns.ts 2025 --before`, only writes the towns that were different, in
// `towns-2025.json`: a tax return is about the year that is over.

const SITE =
  "https://www1.finanze.gov.it/finanze2/dipartimentopolitichefiscali/fiscalitalocale/nuova_addcomirpef/download/download.php?anno=";
const FIRST_RATE = 8;
const RATES = 12;

const amounts = (text: string) =>
  [...text.matchAll(/\d[\d.]*(?:,\d+)?/g)].map(([found]) => {
    const amount = Math.floor(Number(found.replaceAll(".", "").replace(",", ".")));
    // One town writes its cents after a dot: 28.000.00.
    return amount >= 1_000_000 ? amount / 100 : amount;
  });

/** `CORATO;BA;12000;0.8`: name, province, exempt income, then a rate for each
 * bracket, with its top unless it's the last: `28000:0.76,50000:0.77,0.8`. */
const townOf = (line: string) => {
  const cells = line.split(";").map((cell) => cell.trim());
  const name = cells[1] ?? "";
  const province = cells[2] ?? "";
  let exempt = 0;
  let odd = false;
  const brackets: Array<readonly [number, number]> = [];
  for (let i = 0; i < RATES; i++) {
    const rate = Number((cells[FIRST_RATE + i * 2] ?? "").replace("*", "").replace(",", "."));
    const text = cells[FIRST_RATE + i * 2 + 1] ?? "";
    if (text === "") continue;
    const [low = 0, high] = amounts(text);
    if (/^Esenzione per redditi imponibili fino a euro [\d.,]+$/i.test(text)) exempt = low;
    else if (/^Aliquota unica/i.test(text)) brackets.push([Infinity, rate]);
    else if (/^Applicabile a/i.test(text) && low > 0)
      brackets.push([high ?? (/oltre|superior/i.test(text) ? Infinity : low), rate]);
    // Exemptions for some people only, such as pensioners.
    else odd = true;
  }
  brackets.sort(([a], [b]) => a - b);
  const rates = brackets.map(([top, rate], i) =>
    i === brackets.length - 1 ? `${rate}` : `${top}:${rate}`,
  );
  return { odd, town: [name, province, exempt, rates.join(",") || "0"].join(";") };
};

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const year = Bun.argv[2] ?? "2026";
  const response = yield* HttpClient.get(`${SITE}${year}`);
  const [, ...lines] = (yield* response.text).split(/\r?\n/).filter((line) => line !== "");
  const towns = lines.map(townOf);
  // The names have no quotes or backslashes to escape.
  const latest = "src/domain/towns.json";
  const before = Bun.argv.includes("--before");
  const known = new Set(before ? (yield* fs.readFileString(latest)).split(/,?\n/) : []);
  const list = towns
    .map(({ town }) => `  "${town}"`)
    .filter((town) => !known.has(town))
    .join(",\n");
  yield* fs.writeFileString(before ? `src/domain/towns-${year}.json` : latest, `[\n${list}\n]\n`);
  yield* Console.log(
    `${towns.length} towns, ${towns.filter(({ odd }) => odd).length} with rules left out`,
  );
});

program.pipe(
  Effect.provide(Layer.mergeAll(BunServices.layer, FetchHttpClient.layer)),
  BunRuntime.runMain,
);
