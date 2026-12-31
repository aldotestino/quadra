import { describe, expect, test } from "bun:test";
import { App } from "../src/app/App.ts";
import { initial, Message, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { read } from "../src/domain/Analysis.ts";
import {
  asides,
  type Certificate,
  certificateKey,
  certificateTitle,
  certified,
  checked,
  parseCertificate,
  saysExempt,
  verdict,
} from "../src/domain/Certificate.ts";
import { summary } from "../src/domain/Deel.ts";
import { plan } from "../src/domain/Import.ts";
import { certificatesArrived } from "../src/domain/News.ts";
import type { Employer, Payslip } from "../src/domain/Payslip.ts";
import { certificate, feeCertificate, simple } from "./fixtures.ts";

const FIRST = "01234567890";
const SECOND = "09876543210";

/** A year with one employer, as its form says it: every box that the app reads. */
const whole = (place?: "beside" | "under" | "right") =>
  certificate({
    year: 2025,
    employer: FIRST,
    name: "ESEMPIO S.P.A.",
    ...(place !== undefined && { place }),
    fiscal: {
      1: "13.000,50",
      21: "2.100,00",
      22: "180,25",
      27: "90,10",
      29: "27,03",
      391: "600,00",
    },
    inps: { 4: "15.000,00", 6: "1.378,50" },
    others: {
      412: "280,00",
      413: "41,20",
      725: "650,00",
      801: "1.180,00",
      804: "200,00",
      810: "1.180,00",
      813: "215,40",
      920: "0,45",
    },
  });

const read1 = (document: ReturnType<typeof certificate>) => {
  const found = parseCertificate(document);
  if (found === undefined) throw new Error("not read");
  return found;
};

describe("a Certificazione Unica", () => {
  test("is read box by box, by the number that each one has", () => {
    expect(read1(whole())).toEqual({
      year: 2025,
      employer: { id: FIRST, name: "ESEMPIO S.P.A." },
      file: "cu.pdf",
      path: "/tmp/cu.pdf",
      hash: `cu 2025 ${FIRST}`,
      known: true,
      early: false,
      income: 13000.5,
      fixedTerm: null,
      unlike: null,
      days: 214,
      start: "2024-11-15",
      end: null,
      relief: null,
      irpef: 2100,
      family: null,
      expenses: null,
      regional: 180.25,
      municipalPaid: null,
      municipal: 90.1,
      municipalAhead: 27.03,
      integrative: 600,
      exempt: 650,
      fund: 321.2,
      others: null,
      socialBase: 15000,
      social: 1378.5,
      tfrPaid: 1180,
      tfrTax: 200,
      tfrKept: 1180,
      tfrMoved: 215.4,
      tfrGrowthTax: 0.45,
      fees: [],
    });
  });

  test("is the same wherever its printer puts a figure in its box", () => {
    // Beside the box's number, under it on the right, or just under and further right.
    expect(read1(whole("under"))).toEqual(read1(whole("beside")));
    expect(read1(whole("right"))).toEqual(read1(whole("beside")));
  });

  test("has an empty box as nothing, and a figure without thousands as it is", () => {
    const little = read1(
      certificate({ year: 2024, fiscal: { 2: "4100,00", 21: "615,00" }, place: "under" }),
    );
    // The income is of a contract with an end, in the second box.
    expect(little).toMatchObject({ year: 2024, income: 4100, irpef: 615 });
    expect(little).toMatchObject({
      regional: null,
      municipal: null,
      integrative: null,
      fund: null,
      others: null,
      social: null,
      tfrPaid: null,
    });
    // More than one kind of income adds up.
    expect(read1(certificate({ year: 2024, fiscal: { 1: "1.000,00", 2: "500,50" } })).income).toBe(
      1500.5,
    );
  });

  test("has the dates of the job, whatever numbers they have", () => {
    // A day or a month can be the number of a box: 8, 9 and 10 are the ones around them.
    const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const dates = lengths.flatMap((length, month) =>
      Array.from({ length }, (_, day) => [day + 1, month + 1] as const),
    );
    const padded = (value: number) => String(value).padStart(2, "0");
    for (const [day, month] of dates) {
      const date = `2025-${padded(month)}-${padded(day)}`;
      for (const start of [`${padded(day)}/${padded(month)}/2025`, `${day}/${month}/2025`]) {
        const open = { year: 2025, fiscal: { 1: "100,00" }, start };
        expect(read1(certificate(open))).toMatchObject({ start: date, end: null });
        expect(read1(certificate({ ...open, end: start }))).toMatchObject({
          start: date,
          end: date,
          days: 214,
        });
      }
    }
  });

  test("doesn't take a day, a code or a year for a figure, nor for a box's number", () => {
    // The fixture has the days worked, a date, the form's code and the years of the surtaxes
    // beside the boxes. None of them is an amount, and none is taken for the number of one.
    const { days, ...found } = read1(whole());
    // The days are read as days, and as nothing else.
    expect(days).toBe(214);
    expect(Object.values(found)).not.toContain(214);
    expect(found.irpef).toBe(2100);
    expect(found.municipal).toBe(90.1);
  });

  test("knows the form of the year before, which a job that ended is certified on", () => {
    // What another employer withheld is in box 545 of the form of 2026, and in 543 of 2025's.
    // Box 725 is the sum of the law 207/2024 only on the first.
    const boxes = {
      year: 2025,
      fiscal: { 1: "9.000,00", 21: "700,00" },
      others: { 531: "1.000,00", 543: "84,00", 545: "60,00", 725: "432,00" },
    };
    const final = read1(certificate({ ...boxes, title: ["UNICA2026"] }));
    expect(final).toMatchObject({ early: false, known: true, exempt: 432 });
    expect(final.others).toMatchObject({ income: 1000, irpef: 60 });
    expect(saysExempt(final)).toBe(true);
    expect(asides(final).join(" ")).not.toContain("anno prima");

    for (const title of [["UNICA2025"], ["UNICA", "2025"]]) {
      const early = read1(certificate({ ...boxes, title }));
      expect(early).toMatchObject({ year: 2025, early: true, known: true, exempt: null });
      expect(early.others).toMatchObject({ income: 1000, irpef: 84 });
      expect(saysExempt(early)).toBe(false);
      expect(asides(early).join(" ")).toContain("È sul modello 2025, quello dell'anno prima");
      // It is the same certificate as the one that replaces it.
      expect(certificateKey(early)).toBe(certificateKey(final));
    }

    // Without a title, as in a copy whose first page is a drawing, it is the year's own form.
    expect(read1(certificate(boxes))).toMatchObject({ early: false, exempt: 432 });
    // A year that is neither isn't the form's.
    expect(read1(certificate({ ...boxes, title: ["UNICA2023"] }))).toMatchObject({
      early: false,
      exempt: 432,
    });
  });

  test("is read from the tax office's copy of a job too, whose first page is a drawing", () => {
    // Without the words of the first page, the title of the page about the job says what it
    // is, the year is alone above the employer, and the filing's number isn't the employer's.
    const boxes = { year: 2024, fiscal: { 2: "5.450,00", 21: "1.253,50", 22: "70,85" } };
    const drawn = certificate({ ...boxes, drawn: true });
    expect(drawn.text).not.toContain("COMMI");
    expect(read1(drawn)).toEqual(read1(certificate(boxes)));
    expect(read1(drawn)).toMatchObject({ year: 2024, employer: { id: FIRST }, income: 5450 });
  });

  test("says which year it is of, wherever the text has it", () => {
    for (const yearInText of ["beside", "elsewhere", "sheet"] as const) {
      const found = read1(certificate({ year: 2025, fiscal: { 1: "100,00" }, yearInText }));
      expect([yearInText, found.year]).toEqual([yearInText, 2025]);
    }
  });

  test("keeps nothing about the person", () => {
    const kept = JSON.stringify(read1(whole()));
    for (const personal of ["RSSMRA80A01H501U", "ROSSI", "MARIO", "1980"]) {
      expect(kept).not.toContain(personal);
    }
  });

  test("takes what another employer paid from the boxes of its year's form", () => {
    const boxes = {
      531: "13.000,50",
      543: "111,11",
      544: "22,22",
      545: "2.100,00",
      546: "180,25",
      548: "90,10",
    };
    // The form of 2026 has what was withheld elsewhere in 545, 546 and 548.
    const now = read1(certificate({ year: 2025, fiscal: { 1: "29.000,00" }, others: boxes }));
    expect(now.others).toEqual({ income: 13000.5, irpef: 2100, regional: 180.25, municipal: 90.1 });
    // The one of 2025 had it in 543, 544 and 546, and no sum of the law 207/2024.
    const before = read1(
      certificate({ year: 2024, fiscal: { 1: "29.000,00" }, others: { ...boxes, 725: "650,00" } }),
    );
    expect(before.others).toEqual({
      income: 13000.5,
      irpef: 111.11,
      regional: 22.22,
      municipal: 180.25,
    });
    expect(before.exempt).toBeNull();
    // A form that the app doesn't know says so, and those boxes aren't guessed.
    const later = read1(
      certificate({ year: 2030, fiscal: { 1: "29.000,00", 21: "5,00" }, others: boxes }),
    );
    expect(later).toMatchObject({
      known: false,
      others: null,
      exempt: null,
      income: 29000,
      irpef: 5,
    });
    expect(asides(later).at(-1)).toContain("modello 2031");
  });

  test("isn't read from what isn't one, or can't be trusted", () => {
    expect(parseCertificate(simple("Gennaio 2026"))).toBeUndefined();
    // No income of an employee: another kind of certificate.
    expect(parseCertificate(certificate({ year: 2025, fiscal: { 21: "100,00" } }))).toBeUndefined();
    // The same boxes without the law that every certificate names: some other form.
    expect(
      parseCertificate({ ...whole(), text: "Un altro modulo, con le stesse caselle" }),
    ).toBeUndefined();
    // A native side from before certificates joins the words that are close, and loses
    // digits of these forms: a token with two words is its mark, whatever else it has right.
    const joined = whole();
    const old = {
      ...joined,
      rows: [
        ...joined.rows,
        { page: 1, y: 600, tokens: [{ text: "Ritenute Irpef", x0: 137, x1: 190 }] },
      ],
    };
    expect(parseCertificate(old)).toBeUndefined();
  });
});

describe("a certificate about fees", () => {
  const occasional = (drawn = false) =>
    feeCertificate({
      year: 2025,
      drawn,
      fees: [{ reason: "M1", boxes: { 4: "250,00", 8: "250,00", 9: "50,00" } }],
    });

  test("is read from the tax office's copy, even when its form is a drawing", () => {
    for (const drawn of [false, true]) {
      const found = read1(occasional(drawn));
      // The number of the filing, above, isn't the payer's.
      expect(found).toMatchObject({
        year: 2025,
        employer: { id: "11122233344", name: "BANCA ESEMPIO" },
        income: 0,
        irpef: null,
        socialBase: null,
        fees: [{ reason: "M1", gross: 250, exempt: 0, base: 250, withheld: 50, final: null }],
      });
      expect(certificateKey(found)).toBe("cu-2026-11122233344-autonomo");
      expect(JSON.stringify(found)).not.toContain("RSSMRA80A01H501U");
    }
    // Only the cover, without the page that has the amounts.
    expect(parseCertificate(feeCertificate({ year: 2025, fees: [] }))).toBeUndefined();
  });

  test("tells what isn't income from what tax just isn't withheld on", () => {
    const boxes = { 4: "1.000,00", 7: "500,00", 8: "500,00", 9: "115,00" };
    const exempt = (code?: string) =>
      read1(
        feeCertificate({
          year: 2024,
          fees: [{ reason: "U", boxes, ...(code !== undefined && { code }) }],
        }),
      ).fees[0]?.exempt;
    expect([exempt("21"), exempt("22"), exempt()]).toEqual([0, 500, 0]);
  });

  test("says what it is for and where it is declared, with no payslips to compare", () => {
    const found = checked(read1(occasional()), read([simple("Gennaio 2025")], []).payslips);
    expect(found).toMatchObject({ payslips: 0, agrees: null });
    expect(found.verdict).toContain("non ha buste paga da confrontare");
    expect(
      found.amounts.map(({ certified, name, payslips }) => [name, certified, payslips]),
    ).toEqual([
      ["Compenso lordo", 250, null],
      ["Imponibile della ritenuta", 250, null],
      ["Ritenuta d'acconto", 50, null],
    ]);
    expect(found.notes).toEqual([
      "Causale M1, obblighi di fare, non fare o permettere. Nel 730 va nel quadro D, rigo D5.",
    ]);
    const of = (reason?: string) =>
      asides(
        read1(
          feeCertificate({
            year: 2024,
            fees: [{ boxes: { 4: "10,00" }, ...(reason !== undefined && { reason }) }],
          }),
        ),
      ).join(" ");
    expect(of("U")).toContain("non va nel 730, ma nel modello Redditi Persone Fisiche");
    expect(of("X")).toContain("che l'app non conosce");
    expect(of()).toContain("non si legge");
  });

  test("is kept beside the one of a job with the same payer", () => {
    const fee = feeCertificate({
      year: 2025,
      payer: FIRST,
      fees: [{ reason: "M", boxes: { 4: "100,00" } }],
    });
    const library = read([whole(), fee], []);
    expect(library.certificates.length).toBe(2);
    const [job] = read([whole()], []).certificates;
    if (job === undefined) throw new Error("not read");
    expect(plan([], { documents: [fee], unreadable: [] }, [], [job])).toMatchObject({
      copies: [{ name: `cu-2026-${FIRST}-autonomo.pdf` }],
      replacements: [],
    });
  });
});

const employer = (id: string, name: string): Employer => ({ id, name });
const [base] = read([simple("Gennaio 2025")], []).payslips as [Payslip];
const [line] = base.items as [Payslip["items"][number]];
const item = (category: Payslip["items"][number]["category"], label: string, amount: number) => ({
  ...line,
  category,
  label,
  amount,
});
/** A payslip of an employer, with these lines. */
const slip = (
  key: string,
  who: Employer,
  items: ReadonlyArray<ReturnType<typeof item>>,
  taxable: number | null = null,
): Payslip => {
  const [year = 0, month = 0] = key.split("-").map(Number);
  return { ...base, key, year, month, employer: who, items, taxable } as Payslip;
};

describe("a certificate beside its payslips", () => {
  const acme = employer(FIRST, "Esempio");
  const found = read1(whole());
  /** Two months that add up to what the certificate says. */
  const months = [
    slip(
      "2025-06",
      acme,
      [
        item("pay", "Retribuzione", 7500),
        item("social", "Contributi INPS", -700),
        item("social", "Ctr fondo sanitario", -50),
        item("irpef", "Ritenute IRPEF", -1000),
        item("bonus", "Bonus", 600),
        item("fund", "Fondo", -140),
        item("memoEmployer", "Fondo azienda", 20.6),
        item("memoTfr", "TFR al fondo", 100),
      ],
      6500.25,
    ),
    slip(
      "2025-07",
      acme,
      [
        item("pay", "Retribuzione", 7500),
        item("social", "Contributi INPS", -678.5),
        item("social", "Esonero contr. IVS", 40),
        item("irpef", "Ritenute IRPEF", -1200.45),
        item("yearEnd", "Conguaglio IRPEF", -100),
        item("bonus", "Somma L.207/24", 650),
        item("fund", "Fondo", -140),
        item("memoEmployer", "Fondo azienda", 20.6),
        item("memoTfr", "TFR al fondo", 115.4),
        item("tfr", "Liquidazione TFR", 1180.45),
      ],
      13000.5,
    ),
  ];
  const rows = (certificate: Certificate, payslips: ReadonlyArray<Payslip>) =>
    Object.fromEntries(
      certified(certificate, payslips).rows.map(
        ({ agrees, certified: said, name, note, payslips: sum }) => [
          name,
          [said, sum, agrees, note],
        ],
      ),
    );

  test("agrees on each amount that both have", () => {
    expect(rows(found, months)).toEqual({
      // The income since January is on the last payslip.
      "Reddito imponibile": [13000.5, 13000.5, true, ""],
      // The payslips have the tax on the TFR among the others: 200,00 € and 0,45 €.
      "IRPEF trattenuta": [
        2100,
        2300.45,
        true,
        "Le buste paga hanno qui anche 200,45 € di imposta sul TFR, che la CU certifica a parte.",
      ],
      // INPS's own lines, before a discount on them, and without another fund's.
      "Contributi INPS": [1378.5, 1378.5, true, ""],
      "Fondo pensione, tu e l'azienda": [321.2, 321.2, true, ""],
      "TFR al fondo pensione": [215.4, 215.4, true, ""],
      // The payslips have the TFR before the tax on what it earned.
      "TFR liquidato": [
        1180,
        1180.45,
        true,
        "Le buste paga hanno il TFR prima di togliere 0,45 € di imposta sulla sua rivalutazione.",
      ],
      "Bonus fiscali": [1250, 1250, true, ""],
    });
    expect(certified(found, months).agrees).toBe(true);
    expect(verdict(found, certified(found, months))).toEqual({
      text: "Torna con le sue 2 buste paga del 2025.",
      good: true,
    });
  });

  test("doesn't hold the payslips against a form that has no box for one of the bonuses", () => {
    // The same certificate on the form of the year before: box 725 isn't the sum of the law
    // 207/2024 there, so it only has the other bonus. The payslips have both.
    const document = whole();
    const title = { page: 0, y: 815, tokens: [{ text: "UNICA2025", x0: 30, x1: 75 }] };
    const early = read1({ ...document, rows: [title, ...document.rows] });
    expect(early).toMatchObject({ early: true, integrative: 600, exempt: null });
    expect(rows(early, months)["Bonus fiscali"]).toEqual([
      600,
      1250,
      null,
      "Il modello 2025 non ha una casella per la somma che non è reddito: le buste paga possono averla, questa CU no.",
    ]);
    expect(certified(early, months).agrees).toBe(true);
    // When they have the same, it agrees as on any form.
    const one = months.map((month) => ({
      ...month,
      items: month.items.filter(({ label }) => label !== "Somma L.207/24"),
    }));
    expect(rows(early, one)["Bonus fiscali"]).toEqual([600, 600, true, ""]);
  });

  test("takes the tax that the law 207/2024 lowers off the IRPEF, not among the bonuses", () => {
    const lowered = months.map((month, i) =>
      i === 0
        ? {
            ...month,
            items: [
              ...month.items.map((one) =>
                one.category === "irpef" ? { ...one, amount: one.amount - 80 } : one,
              ),
              item("bonus", "Ult.detraz.LDip. 2025", 80),
            ],
          }
        : month,
    );
    expect(rows(found, lowered)).toEqual(rows(found, months));
  });

  test("says which amounts differ, and by how much it is told apart", () => {
    const less = months.map((month, i) =>
      i === 0
        ? {
            ...month,
            items: month.items.map((one) =>
              one.category === "irpef" ? { ...one, amount: -990 } : one,
            ),
          }
        : month,
    );
    expect(rows(found, less)["IRPEF trattenuta"]).toEqual([2100, 2290.45, false, ""]);
    expect(verdict(found, certified(found, less))).toEqual({
      text: "Un importo non torna con le sue 2 buste paga del 2025.",
      good: false,
    });
    // Five cents are how far a year of months can be from its certificate.
    const near = (cents: number) =>
      months.map((month, i) =>
        i === 0
          ? { ...month, items: [...month.items, item("irpef", "Altra IRPEF", -cents / 100)] }
          : month,
      );
    expect(rows(found, near(5))["IRPEF trattenuta"]?.[2]).toBe(true);
    expect(rows(found, near(6))["IRPEF trattenuta"]?.[2]).toBe(false);
    const two = months.map((month) => ({
      ...month,
      items: month.items.map((one) =>
        one.category === "bonus" || one.category === "fund"
          ? { ...one, amount: one.amount / 2 }
          : one,
      ),
    }));
    expect(verdict(found, certified(found, two)).text).toBe(
      "2 importi non tornano con le sue 2 buste paga del 2025.",
    );
  });

  test("only counts the payslips of its employer in its year", () => {
    const other = employer(SECOND, "Altra");
    const around = [
      slip("2024-12", acme, [item("irpef", "Ritenute IRPEF", -999)], 999),
      ...months,
      slip("2025-07-2", other, [item("irpef", "Ritenute IRPEF", -999)], 999),
      slip("2026-01", acme, [item("irpef", "Ritenute IRPEF", -999)], 999),
    ];
    expect(certified(found, around).slips.map(({ key }) => key)).toEqual(["2025-06", "2025-07"]);
    expect(rows(found, around)).toEqual(rows(found, months));
  });

  test("has only the certificate's amounts when there are no payslips to hold against it", () => {
    const alone = certified(found, [slip("2025-06", employer(SECOND, "Altra"), [], 1)]);
    expect(alone.slips).toEqual([]);
    expect(alone.rows.every(({ agrees, payslips }) => agrees === null && payslips === null)).toBe(
      true,
    );
    expect(alone.rows.map(({ name }) => name)).toContain("IRPEF trattenuta");
    expect(verdict(found, alone)).toEqual({
      text: "Nessuna busta paga di questo datore di lavoro nel 2025: non c'è niente da confrontare.",
      good: null,
    });
  });

  test("leaves out what payslips don't say, and what the employer didn't certify", () => {
    // No income since January on the payslips, and no line that is INPS's by its name.
    const quiet = months.map((month) => ({
      ...month,
      taxable: null,
      items: month.items.map((one) =>
        one.category === "social" ? { ...one, label: "Ctr previdenza" } : one,
      ),
    }));
    const said = rows(found, quiet);
    expect(said["Reddito imponibile"]).toEqual([13000.5, null, null, ""]);
    expect(said["Contributi INPS"]).toEqual([1378.5, null, null, ""]);
    // The rest still agrees, and nothing counts against the certificate.
    expect(certified(found, quiet).agrees).toBe(true);
    // A bonus that the employer doesn't certify isn't held against the payslips': it wasn't
    // due, and comes back the year after.
    const without = read1(
      certificate({ year: 2025, employer: FIRST, fiscal: { 1: "13.000,50", 21: "2.300,45" } }),
    );
    expect(Object.keys(rows(without, months))).toEqual(["Reddito imponibile", "IRPEF trattenuta"]);
  });

  test("doesn't take a line that the payslips haven't for a zero", () => {
    // Payslips that print neither what goes to the fund, nor the TFR, nor a bonus.
    const bare = months.map((month) => ({
      ...month,
      items: month.items.filter(({ category }) => ["pay", "social", "irpef"].includes(category)),
    }));
    const said = rows(found, bare);
    expect(said["Fondo pensione, tu e l'azienda"]).toEqual([321.2, null, null, ""]);
    expect(said["TFR al fondo pensione"]).toEqual([215.4, null, null, ""]);
    expect(said["TFR liquidato"]).toEqual([1180, null, null, ""]);
    expect(said["Bonus fiscali"]).toEqual([1250, null, null, ""]);
    // What they do print is still compared: the IRPEF is short of the year-end's and the TFR's.
    expect(said["IRPEF trattenuta"]?.[2]).toBe(false);
    expect(verdict(found, certified(found, bare)).text).toBe(
      "Un importo non torna con le sue 2 buste paga del 2025.",
    );
    // Without any line of IRPEF, that isn't compared either.
    const untaxed = bare.map((month) => ({
      ...month,
      items: month.items.filter(({ category }) => category !== "irpef"),
    }));
    expect(rows(found, untaxed)["IRPEF trattenuta"]).toEqual([2100, null, null, ""]);
    expect(certified(found, untaxed).agrees).toBe(true);

    // Lines that are there and add up to nothing do say zero.
    const undone = months.map((month, i) =>
      i === 0
        ? { ...month, items: [...month.items, item("bonus", "Recupero bonus", -1250)] }
        : month,
    );
    expect(rows(found, undone)["Bonus fiscali"]).toEqual([1250, 0, false, ""]);
  });

  test("doesn't hold a part against the whole, when the payslips only print their own share", () => {
    const share = "Le buste paga non dicono quanto ha versato l'azienda al fondo pensione.";
    const yours = months.map((month) => ({
      ...month,
      items: month.items.filter(({ category }) => category !== "memoEmployer"),
    }));
    // 280,00 € of 321,20 €: the rest can be the employer's.
    expect(rows(found, yours)["Fondo pensione, tu e l'azienda"]).toEqual([321.2, 280, null, share]);
    expect(certified(found, yours).agrees).toBe(true);
    expect(checked(found, yours).notes).not.toContain(share);
    // When the employer adds nothing, a share alone is the whole, and agrees.
    const alone = read1(
      certificate({
        year: 2025,
        employer: FIRST,
        fiscal: { 1: "13.000,50" },
        others: { 412: "280,00" },
      }),
    );
    expect(rows(alone, yours)["Fondo pensione, tu e l'azienda"]).toEqual([280, 280, true, ""]);
    // And only the employer's: the same the other way.
    const theirs = months.map((month) => ({
      ...month,
      items: month.items.filter(({ category }) => category !== "fund"),
    }));
    expect(rows(found, theirs)["Fondo pensione, tu e l'azienda"]).toEqual([
      321.2,
      41.2,
      null,
      "Le buste paga non dicono quanto hai versato tu al fondo pensione.",
    ]);
  });

  test("takes away what another employer paid, which the second one counted too", () => {
    const second = employer(SECOND, "Seconda");
    const both = read1(
      certificate({
        year: 2025,
        employer: SECOND,
        fiscal: { 1: "29.000,00", 21: "4.900,00", 22: "400,00", 27: "200,00", 29: "60,00" },
        others: { 531: "13.000,50", 545: "2.100,00", 546: "180,25", 548: "90,10" },
      }),
    );
    const own = [slip("2025-12", second, [item("irpef", "Ritenute IRPEF", -2800)], 15999.5)];
    expect(rows(both, own)).toEqual({
      "Reddito imponibile": [15999.5, 15999.5, true, ""],
      "IRPEF trattenuta": [2800, 2800, true, ""],
    });
    // A payslip can count on from the first employer's income.
    const onward = [slip("2025-12", second, [item("irpef", "Ritenute IRPEF", -2800)], 29000)];
    expect(rows(both, onward)["Reddito imponibile"]).toEqual([15999.5, 29000, true, ""]);
    expect(asides(both)).toEqual([
      "Conta anche 13.000,50 € di reddito da un altro datore di lavoro, già nella sua CU. Qui sopra c'è solo quello di questo.",
      "Addizionali sul 2025: regionale 219,75 €, comunale 109,90 €, e 60,00 € di acconto comunale per il 2026. Si trattengono a rate l'anno dopo, o tutte insieme a fine lavoro: qui non sono confrontate con le buste paga.",
    ]);
    expect(asides(read1(certificate({ year: 2025, fiscal: { 1: "100,00" } })))).toEqual([]);
  });

  test("is told to the command line and the assistants with its year, its form and its file", () => {
    expect(checked(found, months)).toMatchObject({
      year: 2025,
      form: 2026,
      employer: { id: FIRST },
      file: "cu.pdf",
      payslips: 2,
      agrees: true,
      verdict: "Torna con le sue 2 buste paga del 2025.",
    });
    expect(checked(found, months).amounts).toHaveLength(7);
    // Where its PDF is, and a payslip of its year to open the year's page with.
    expect(checked(found, months)).toMatchObject({ path: "/tmp/cu.pdf", month: "2025-07" });
    expect(checked(found, []).month).toBeNull();
    expect(certificateKey(found)).toBe(`cu-2026-${FIRST}`);
    expect(certificateTitle(found)).toBe("CU 2026 di ESEMPIO S.P.A.");
  });
});

describe("certificates in the folder", () => {
  const first = whole();
  const again = { ...whole(), file: "copia.pdf", path: "/tmp/copia.pdf", hash: "another" };
  const other = certificate({
    year: 2025,
    employer: SECOND,
    name: "ALTRA S.R.L.",
    fiscal: { 1: "5,00" },
    file: "b.pdf",
  });
  const before = certificate({ year: 2024, employer: FIRST, fiscal: { 1: "5,00" }, file: "a.pdf" });

  test("are told apart from payslips, and aren't PDFs that were left out", () => {
    const found = read([simple("Gennaio 2026"), other, first, before], []);
    expect(found.payslips.map(({ key }) => key)).toEqual(["2026-01"]);
    // By year, then by employer.
    expect(found.certificates.map(({ file }) => file)).toEqual(["a.pdf", "cu.pdf", "b.pdf"]);
    expect(found.ignored).toEqual([]);
    expect(found.problems).toEqual([]);
  });

  test("are in the order of the year's jobs, and last the one of a job without payslips", () => {
    const third = certificate({
      year: 2025,
      employer: "05555555555",
      name: "TERZA S.R.L.",
      fiscal: { 1: "5,00" },
      file: "c.pdf",
    });
    const found = read(
      [
        third,
        first,
        other,
        // The second employer's payslips come before the first one's.
        simple("Marzo 2025", "march", "03.pdf", `${SECOND} \nAltra S.R.L.`),
        simple("Aprile 2025", "april", "04.pdf", `${SECOND} \nAltra S.R.L.`),
        simple("Maggio 2025", "may", "05.pdf", `${FIRST} \nEsempio S.P.A.`),
      ],
      [],
    );
    expect(found.payslips.map(({ employer }) => employer?.id)).toEqual([SECOND, SECOND, FIRST]);
    expect(found.certificates.map(({ file }) => file)).toEqual(["b.pdf", "cu.pdf", "c.pdf"]);
    // A payslip of another year says nothing about this one's order.
    const later = read(
      [first, other, simple("Gennaio 2026", "next", "01.pdf", `${SECOND} \nAltra S.R.L.`)],
      [],
    );
    expect(later.certificates.map(({ file }) => file)).toEqual(["cu.pdf", "b.pdf"]);
  });

  test("are one for a year and an employer", () => {
    const found = read([first, again], []);
    expect(found.certificates.map(({ file }) => file)).toEqual(["cu.pdf"]);
    expect(found.ignored).toEqual(["copia.pdf"]);
    expect(found.problems).toEqual([
      "copia.pdf: stessa certificazione di cu.pdf, quindi è stato ignorato.",
    ]);
  });

  test("keep the one on the year's own form, whichever comes first", () => {
    // The copy given when the job ended, on the form of the year before, and the other one.
    const titled = (title: string, file: string) => {
      const document = whole();
      const row = { page: 0, y: 815, tokens: [{ text: title, x0: 30, x1: 75 }] };
      return { ...document, rows: [row, ...document.rows], file, path: `/tmp/${file}`, hash: file };
    };
    const early = titled("UNICA2025", "a.pdf");
    const final = titled("UNICA2026", "z.pdf");
    for (const documents of [
      [early, final],
      [final, early],
    ]) {
      const found = read(documents, []);
      expect(found.certificates.map(({ early, file }) => [file, early])).toEqual([
        ["z.pdf", false],
      ]);
      expect(found.ignored).toEqual(["a.pdf"]);
      expect(found.problems).toEqual([
        "a.pdf: stessa certificazione di z.pdf, quindi è stato ignorato.",
      ]);
      // Added together, the same one is copied.
      const added = plan([], { documents, unreadable: [] });
      expect(added.copies).toEqual([
        { key: `cu-2026-${FIRST}`, from: "/tmp/z.pdf", name: `cu-2026-${FIRST}.pdf` },
      ]);
      expect(added.notes).toEqual([
        { ok: false, text: "a.pdf: stessa certificazione di z.pdf, quindi è stato ignorato." },
      ]);
    }
    // A third PDF of it is left out as the second of any two is: nothing is copied twice.
    const third = titled("UNICA2026", "third.pdf");
    const three = { documents: [early, final, third], unreadable: [] };
    const ignored = (file: string) => ({
      ok: false,
      text: `${file}: stessa certificazione di z.pdf, quindi è stato ignorato.`,
    });
    expect(plan([], three)).toEqual({
      copies: [{ key: `cu-2026-${FIRST}`, from: "/tmp/z.pdf", name: `cu-2026-${FIRST}.pdf` }],
      replacements: [],
      notes: [ignored("a.pdf"), ignored("third.pdf")],
    });
    expect(plan([], three, [], read([early], []).certificates)).toEqual({
      copies: [],
      replacements: [{ key: `cu-2026-${FIRST}`, from: "/tmp/z.pdf", name: "a.pdf" }],
      notes: [
        { ok: true, text: "La CU 2026 di ESEMPIO S.P.A. è già presente." },
        ignored("third.pdf"),
      ],
    });

    // The year's own replaces the other in the folder, and not the other way round.
    const files = (document: typeof early) => ({ documents: [document], unreadable: [] });
    expect(plan([], files(final), [], read([early], []).certificates)).toMatchObject({
      copies: [],
      replacements: [{ key: `cu-2026-${FIRST}`, from: "/tmp/z.pdf", name: "a.pdf" }],
      notes: [],
    });
    expect(plan([], files(early), [], read([final], []).certificates)).toEqual({
      copies: [],
      replacements: [],
      notes: [
        {
          ok: false,
          text: "a.pdf: è sul modello dell'anno prima, e z.pdf è la stessa certificazione sul suo: quindi è stato ignorato.",
        },
      ],
    });
  });

  test("are copied by the form's year and the employer, and asked about before replacing", () => {
    const files = (...documents: ReadonlyArray<ReturnType<typeof certificate>>) => ({
      documents,
      unreadable: [],
    });
    expect(plan([], files(first, other))).toEqual({
      copies: [
        { key: `cu-2026-${FIRST}`, from: "/tmp/cu.pdf", name: `cu-2026-${FIRST}.pdf` },
        { key: `cu-2026-${SECOND}`, from: "/tmp/b.pdf", name: `cu-2026-${SECOND}.pdf` },
      ],
      replacements: [],
      notes: [],
    });
    const known = read([first], []).certificates;
    // The same PDF is there already. Another PDF of the same certificate is a newer one.
    expect(plan([], files(first), [], known).notes).toEqual([
      { ok: true, text: "La CU 2026 di ESEMPIO S.P.A. è già presente." },
    ]);
    expect(plan([], files(again), [], known)).toMatchObject({
      copies: [],
      replacements: [{ key: `cu-2026-${FIRST}`, from: "/tmp/copia.pdf", name: "cu.pdf" }],
    });
    // The one that is there already, and a newer one after it: the second takes its place.
    expect(plan([], files(first, again), [], known)).toEqual({
      copies: [],
      replacements: [{ key: `cu-2026-${FIRST}`, from: "/tmp/copia.pdf", name: "cu.pdf" }],
      notes: [{ ok: true, text: "La CU 2026 di ESEMPIO S.P.A. è già presente." }],
    });
    // Two of the same in one go: the second is left out.
    expect(plan([], files(first, again)).notes).toEqual([
      { ok: false, text: "copia.pdf: stessa certificazione di cu.pdf, quindi è stato ignorato." },
    ]);
    // A name that is taken gets a number, as a payslip's does.
    expect(plan([], files(first), [`CU-2026-${FIRST}.pdf`]).copies[0]?.name).toBe(
      `cu-2026-${FIRST}-2.pdf`,
    );
  });

  test("aren't counted among Deel's payslips", () => {
    const fetched = { documents: [first], unreadable: [], total: 3, same: 3, failed: [] };
    expect(summary(fetched, plan([], fetched))).toBe(
      "Su Deel ci sono 3 buste paga: le hai già tutte. C'è anche una Certificazione Unica.",
    );
    const more = { ...fetched, documents: [first, other, simple("Gennaio 2026")], same: 2 };
    expect(summary(more, plan([], more))).toBe(
      "Buste paga su Deel: 3. 1 nuove, 2 già presenti. Ci sono anche 2 Certificazioni Uniche.",
    );
    const none = { ...fetched, total: 0, same: 0 };
    expect(summary(none, plan([], none))).toBe(
      "Su Deel non ci sono ancora buste paga. C'è anche una Certificazione Unica.",
    );
    expect(summary({ ...fetched, documents: [] }, plan([], { ...fetched, documents: [] }))).toBe(
      "Su Deel ci sono 3 buste paga: le hai già tutte.",
    );
  });
});

/** Every word that the window writes for a model. */
const said = (model: Model): ReadonlyArray<string> => {
  const found: Array<string> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("_tag" in value && value._tag === "Text" && "text" in value) found.push(String(value.text));
    if ("children" in value && Array.isArray(value.children)) value.children.forEach(walk);
  };
  walk((App.view as (model: Model, props: object) => unknown)({ ...model, dark: false }, {}));
  return found;
};

describe("certificates in the window", () => {
  const OLD = `${FIRST} \nEsempio S.p.A.`;
  const slips = ["Ottobre 2025", "Novembre 2025", "Dicembre 2025"].map((month) =>
    simple(month, month, `${month}.pdf`, OLD),
  );
  const cu = certificate({
    year: 2025,
    employer: FIRST,
    fiscal: { 1: "3.000,00", 21: "600,00" },
    file: "cu.pdf",
  });
  const load = (model: Model, documents: ReadonlyArray<(typeof slips)[number]>) =>
    State.loaded(model, { documents, unreadable: [], folder: "/tmp", error: null });
  const types = (model: Model) => model.actions.map(({ type }) => type);

  test("are on the page of the year of their income", () => {
    const model = load(initial, [...slips, cu]);
    expect(model.certificates.map(({ file }) => file)).toEqual(["cu.pdf"]);
    const year = said(State.showYear(model, 2025));
    expect(year).toContain("Certificazione Unica 2026");
    expect(year).toContain("Torna con le sue 3 buste paga del 2025.");
    // Three payslips of 200,00 € of tax each.
    const at = year.indexOf("IRPEF trattenuta");
    expect(year.slice(at, at + 4)).toEqual(["IRPEF trattenuta", "600,00 €", "600,00 €", "torna"]);
    // The payslips don't have the income since January, so there is nothing beside it.
    const income = year.indexOf("Reddito imponibile");
    expect(year.slice(income, income + 4)).toEqual(["Reddito imponibile", "3.000,00 €", "–", "–"]);
    // A year that is over, with Italian payslips and no certificate, says that one can be
    // added. The latest year doesn't: its form isn't out yet.
    const asks =
      "Aggiungi il PDF della CU del 2025 come fai con una busta paga: l'app la mette accanto alle buste paga, importo per importo.";
    const over = load(initial, [...slips, simple("Gennaio 2026", "next", "next.pdf", OLD)]);
    expect(said(State.showYear(over, 2025))).toContain(asks);
    expect(said(State.showYear(over, 2026)).join(" ")).not.toContain("Certificazione Unica");
    expect(said(State.showYear(load(initial, slips), 2025)).join(" ")).not.toContain(
      "Aggiungi il PDF della CU",
    );
    // Another year's page doesn't have it, nor a folder without one.
    const next = load(initial, [...slips, simple("Gennaio 2026", "next", "next.pdf", OLD), cu]);
    expect(said(State.showYear(next, 2025))).toContain("Certificazione Unica 2026");
    expect(said(State.showYear(next, 2026)).join(" ")).not.toContain("Certificazione Unica");
    const none = load(initial, slips);
    expect(said(State.showYear(none, 2025))).not.toContain("Certificazione Unica 2026");
    // A certificate of a year without payslips has no page to be on, and says so.
    const early = certificate({
      year: 2023,
      employer: FIRST,
      fiscal: { 1: "5,00" },
      file: "old.pdf",
    });
    expect(load(load(initial, slips), [...slips, early]).notices).toEqual([
      {
        tone: "good",
        text: "La CU 2024 di ESEMPIO S.P.A. è nella cartella: del 2023 non ci sono buste paga, quindi non ha una pagina.",
      },
    ]);
  });

  test("say what differs, and open their PDF", () => {
    const off = certificate({
      year: 2025,
      employer: FIRST,
      fiscal: { 1: "3.000,00", 21: "650,00" },
      file: "cu.pdf",
    });
    const model = State.showYear(load(initial, [...slips, off]), 2025);
    const year = said(model);
    expect(year).toContain("Un importo non torna con le sue 3 buste paga del 2025.");
    const at = year.indexOf("IRPEF trattenuta");
    expect(year.slice(at, at + 4)).toEqual([
      "IRPEF trattenuta",
      "650,00 €",
      "600,00 €",
      "−50,00 €",
    ]);
    const opened = (
      App.update as (model: Model, message: Message, props: object) => { model: Model }
    )(model, Message.OpenedCertificate({ file: "cu.pdf" }), {}).model;
    expect(opened.actions.at(-1)).toMatchObject({ type: "open", path: "/tmp/cu.pdf" });
  });

  test("hide their figures with the rest of the window", () => {
    const both = certificate({
      year: 2025,
      employer: FIRST,
      fiscal: { 1: "3.000,00", 21: "650,00", 22: "55,00", 27: "33,00" },
      others: { 531: "1.000,00" },
      file: "cu.pdf",
    });
    const model = State.showYear(load(initial, [...slips, both]), 2025);
    const amount = /\d[\d.]*,\d\d €/;
    expect(said(model).filter((text) => amount.test(text)).length).toBeGreaterThan(8);
    const hidden = said({ ...model, hideAmounts: true });
    expect(hidden.filter((text) => amount.test(text))).toEqual([]);
    // The table, the difference without its sign, and the sentences under it.
    const at = hidden.indexOf("IRPEF trattenuta");
    expect(hidden.slice(at, at + 4)).toEqual(["IRPEF trattenuta", "••• €", "••• €", "••• €"]);
    expect(hidden.some((text) => text.startsWith("Conta anche ••• € di reddito"))).toBe(true);
  });

  test("say that they came, in the window and with a notification when nobody asked", () => {
    const loaded = load(initial, slips);
    // The first reading of a folder isn't news.
    expect(load(initial, [...slips, cu]).notices).toEqual([]);
    const added = load(loaded, [...slips, cu]);
    expect(added.notices).toEqual([
      { tone: "good", text: "La CU 2026 di ESEMPIO S.P.A. è nella pagina del 2025." },
    ]);
    // Dropped on the window or chosen: no notification, the person is there.
    expect(types(added)).not.toContain("notify");
    // Brought by automatic sync: a notification too, once.
    const syncing: Model = {
      ...loaded,
      deel: { ...loaded.deel, arriving: [`cu-2026-${FIRST}.pdf`] },
    };
    const named = { ...cu, file: `cu-2026-${FIRST}.pdf` };
    const brought = load(syncing, [...slips, named]);
    expect(brought.actions.findLast(({ type }) => type === "notify")).toMatchObject({
      news: certificatesArrived(brought.certificates, brought.payslips),
    });
    expect(certificatesArrived(brought.certificates, brought.payslips)).toEqual([
      {
        id: `cu-cu 2025 ${FIRST}`,
        title: "Certificazione Unica 2026",
        body: "È arrivata quella di ESEMPIO S.P.A.: è nella pagina del 2025.",
        about: null,
      },
    ]);
    expect(brought.deel.arriving).toEqual([]);
    expect(types(load({ ...brought, actions: [] }, [...slips, named]))).not.toContain("notify");
    // Another folder has other certificates, even when it can't be read.
    const moved = State.loaded(added, {
      documents: [],
      unreadable: [],
      folder: "/other",
      error: "Permesso negato",
    });
    expect(moved.certificates).toEqual([]);
  });

  test("are offered to the folder like payslips, and named in the question about replacing", () => {
    const loaded = load(initial, [...slips, cu]);
    const newer = { ...cu, file: "nuova.pdf", path: "/tmp/nuova.pdf", hash: "newer" };
    const offered = State.offered(loaded, { documents: [newer], unreadable: [] });
    expect(offered.replacements).toEqual([
      { key: `cu-2026-${FIRST}`, from: "/tmp/nuova.pdf", name: "cu.pdf" },
    ]);
    expect(said(offered).join(" ")).toContain("CU 2026 di ESEMPIO S.P.A.: c'è già un PDF diverso.");
    const fresh = State.offered(load(initial, slips), { documents: [cu], unreadable: [] });
    expect(fresh.actions.at(-1)).toMatchObject({
      type: "import",
      from: "/tmp/cu.pdf",
      name: `cu-2026-${FIRST}.pdf`,
    });
  });
});
