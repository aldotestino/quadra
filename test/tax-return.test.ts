import { describe, expect, test } from "bun:test";
import { App } from "../src/app/App.ts";
import { initial, Message, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { taxReturn as printed } from "../src/cli/Output.ts";
import { read } from "../src/domain/Analysis.ts";
import { typedAmount } from "../src/domain/Format.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { placeNamed } from "../src/domain/Places.ts";
import { abroadIn, type Declared, taxReturn } from "../src/domain/TaxReturn.ts";
import {
  certificate,
  feeCertificate,
  filedReturn,
  irpef,
  irpf,
  pay,
  simple,
  simpleSpanish,
  spanish,
  spanishPay,
  zucchetti,
} from "./fixtures.ts";

const FIRST = "01234567890";
const SECOND = "09876543210";

const MONTHS = [
  "Gennaio",
  "Febbraio",
  "Marzo",
  "Aprile",
  "Maggio",
  "Giugno",
  "Luglio",
  "Agosto",
  "Settembre",
  "Ottobre",
  "Novembre",
  "Dicembre",
];

/** A payslip of the year after, whose surtaxes say where the person lived. */
const surtaxes = (town: string, region: string) =>
  zucchetti({
    month: "Gennaio 2026",
    lines: [
      pay("1.000,00"),
      irpef("200,00"),
      {
        code: "F09100",
        label: `Addizionale regionale 2025 ${region}`,
        amount: "10,00",
        at: "deduction",
      },
      {
        code: "F09130",
        label: `Addizionale comunale 2025 ${town}`,
        amount: "10,00",
        at: "deduction",
      },
    ],
    net: "780,00",
  });

/** A month of pay in Spain: 4.000 €, less 254 € of contributions, with 760 € of tax withheld. */
const nomina = (month: string) =>
  spanish({
    month,
    lines: [
      spanishPay("4000 00"),
      { label: "Cotización Cont. Comu", amount: "254,00", at: "deduction" },
      irpf("760,00", "19.00"),
    ],
    net: "2.986,00",
  });

const outcome = (documents: ReadonlyArray<Document>, year = 2025, declared?: Declared) => {
  const { certificates, filed, payslips } = read(documents, []);
  return taxReturn(
    payslips,
    certificates,
    year,
    declared,
    filed.find((one) => one.year === year),
  );
};
const estimate = (documents: ReadonlyArray<Document>, declared?: Declared) => {
  const result = outcome(documents, 2025, declared);
  if (result === undefined || "why" in result) throw new Error(result?.why ?? "nothing");
  return result.found;
};
const why = (documents: ReadonlyArray<Document>, year?: number) => {
  const result = outcome(documents, year);
  return result !== undefined && "why" in result ? result.why : undefined;
};
/** The steps by their number on the 730-3. */
const lines = ({ steps }: ReturnType<typeof estimate>) =>
  Object.fromEntries(steps.map(({ amount, line }) => [line, amount]));
const results = (found: ReturnType<typeof estimate>) => found.results.map(({ amount }) => amount);

/** A whole year with one employer, who withheld what was due. */
const settled = (fiscal: Readonly<Record<number, string>> = {}) =>
  certificate({
    year: 2025,
    employer: FIRST,
    days: 365,
    fiscal: {
      1: "30.000,00",
      21: "4.339,00",
      22: "424,30",
      26: "72,00",
      27: "168,00",
      29: "72,00",
      ...fiscal,
    },
  });

describe("a year's 730", () => {
  test("comes to nothing when the only employer settled the year", () => {
    const found = estimate([settled(), surtaxes("MILANO", "LOMBARDIA")]);
    // By the tables of the 730/2026's instructions: 6.440 € and 35% of what is over 28.000 €.
    // The credit is 1.910 € by 0,9090, and 65 €; the law 207/2024 adds 1.000 €.
    expect(lines(found)).toEqual({
      11: 30000,
      14: 30000,
      16: 7140,
      25: 1801,
      34: 1000,
      50: 4339,
      59: 4339,
      72: 424,
      73: 424,
      75: 240,
      76: 240,
      78: 72,
      79: 72,
    });
    expect(found).toMatchObject({ form: 2026, days: 365, town: "Milano (MI)", total: 0 });
    expect(found.verdict).toBe("Il 730 del 2026 dovrebbe chiudersi in pari.");
  });

  test("gives back what the person's own expenses are worth", () => {
    const documents = [settled(), surtaxes("MILANO", "LOMBARDIA")];
    expect(estimate(documents, { credits: 500 }).total).toBe(500);
    // 1.000 € less of income: 35% of IRPEF, and the surtaxes on it, which are too little to
    // be given back. The credits are on the income before it.
    const less = estimate(documents, { deductible: 1000 });
    expect(results(less)).toEqual([350, 17, 8]);
    expect(less.total).toBe(367);
    expect(less.notes.join(" ")).toContain("Un'imposta fino a 12,00 €");
    // A negative amount isn't an expense.
    expect(estimate(documents, { credits: -500, deductible: -5 }).total).toBe(0);
  });

  test("counts the credits that the employer gave, until the person says theirs", () => {
    // 500 € for the family, 100 € for expenses.
    const documents = [settled({ 21: "3.739,00", 362: "500,00" })];
    const given = certificate({
      year: 2025,
      employer: FIRST,
      days: 365,
      fiscal: { 1: "30.000,00", 21: "3.739,00", 362: "500,00" },
      others: { 369: "100,00" },
    });
    expect(estimate(documents).total).toBe(-100);
    expect(estimate([given]).total).toBe(0);
    expect(estimate([given], { credits: 250 }).total).toBe(150);
    // What was spent on health takes their place too, and a note says that they aren't there.
    const cured = estimate([given], { medical: 1129 });
    expect(cured.total).toBe(90);
    expect(cured.notes.join(" ")).toContain(
      "Le detrazioni per spese già date dal datore di lavoro, 100 €, qui non ci sono",
    );
  });

  test("works out the credit of what was spent on health", () => {
    const documents = [settled(), surtaxes("MILANO", "LOMBARDIA")];
    // 19% of what is over the first 129,11 €: of 999,89 €.
    const cured = estimate(documents, { medical: 1129 });
    expect(lines(cured)).toMatchObject({ "28–33, 37–38": 190, 50: 4149 });
    expect(cured.total).toBe(190);
    expect(cured.notes.join(" ")).toContain(
      "Le spese sanitarie, 1.129 €, danno 190 € di detrazione: il 19% di quello che supera 129,11 €.",
    );
    // It adds to the other credits, which are written as credits.
    expect(estimate(documents, { medical: 1129, credits: 500 }).total).toBe(690);
    // Up to that much there is none, and it says so.
    const little = estimate(documents, { medical: 129 });
    expect(little.total).toBe(0);
    expect(little.notes.join(" ")).toContain("Le spese sanitarie, 129 €, non danno detrazione");
    expect(estimate(documents, { medical: -40 }).total).toBe(0);
    expect(estimate(documents).notes.join(" ")).not.toContain("spese sanitarie");
  });

  test("asks for the difference when two employers didn't know of each other", () => {
    const one = (employer: string, days: number) =>
      certificate({
        year: 2025,
        employer,
        days,
        fiscal: { 1: "14.000,00", 21: "1.200,00", 391: "600,00" },
        others: { 725: "650,00" },
        hash: employer,
      });
    const found = estimate([one(FIRST, 181), one(SECOND, 184)]);
    // 28.000 € together: neither bonus is due, and the credits are one year's.
    expect(lines(found)).toMatchObject({
      11: 28000,
      16: 6440,
      25: 1975,
      34: 1000,
      50: 3465,
      59: 2400,
      65: 0,
      67: 1300,
      68: 0,
      70: 1200,
    });
    expect(found.total).toBe(2400 - 3465 - 1300 - 1200);
    expect(found.verdict).toBe("Il 730 del 2026 dovrebbe chiedere circa 3.565 €.");
    expect(found.notes.join(" ")).toContain("può chiedere anche un acconto IRPEF per il 2026");
  });

  test("asks for the rest of the town's advance, which each employer took on its own income", () => {
    const one = (employer: string, days: number, ahead: Readonly<Record<number, string>>) =>
      certificate({
        year: 2025,
        employer,
        days,
        fiscal: { 1: "15.000,00", 21: "2.169,50", 22: "212,00", 27: "120,00", ...ahead },
        hash: employer,
      });
    // The first job ended, so its employer took none: 30% of 240 € is 72 €.
    const found = estimate([
      one(FIRST, 181, {}),
      one(SECOND, 184, { 29: "36,00" }),
      surtaxes("MILANO", "LOMBARDIA"),
    ]);
    expect(lines(found)).toMatchObject({ 78: 72, 79: 36 });
    expect(found.results.at(-1)).toMatchObject({ line: "97", amount: -36, ignored: false });
    expect(found.total).toBe(-36);
  });

  test("doesn't count twice an income that the second employer counted", () => {
    const first = certificate({
      year: 2025,
      employer: FIRST,
      days: 181,
      fiscal: { 1: "12.000,00", 21: "1.500,00" },
      hash: "first",
    });
    const second = certificate({
      year: 2025,
      employer: SECOND,
      days: 365,
      fiscal: { 1: "30.000,00", 21: "4.339,00" },
      others: { 531: "12.000,00" },
      hash: "second",
    });
    const found = estimate([first, second]);
    expect(lines(found)).toMatchObject({ 11: 30000, 59: 4339 });
    expect(found).toMatchObject({ days: 365, total: 0 });
    // The first one's payslips, without its certificate, are in there too.
    const slips = MONTHS.slice(0, 6).map((month) =>
      simple(`${month} 2025`, month, `${month}.pdf`, `${FIRST} \nEsempio S.p.A.`),
    );
    expect(estimate([...slips, second]).sources).toEqual([
      { employer: "ESEMPIO S.P.A.", from: "cu", country: "it" },
    ]);
  });

  test("counts once the payslips that don't name their employer, beside a certificate", () => {
    const slips = MONTHS.map((month) => simple(`${month} 2025`, month, `${month}.pdf`));
    const one = (income: string) =>
      estimate([
        certificate({
          year: 2025,
          employer: FIRST,
          days: 365,
          fiscal: { 1: income, 21: "2.400,00" },
        }),
        ...slips,
      ]);
    const same = one("12.000,00");
    expect(lines(same)).toMatchObject({ 11: 12000, 59: 2400 });
    expect(same.notes.join(" ")).not.toContain("Non è chiaro");
    // They don't match the certificate, so it says that something could be off.
    const apart = one("30.000,00");
    expect(lines(apart)).toMatchObject({ 11: 30000 });
    expect(apart.notes.join(" ")).toContain("Non è chiaro");
  });

  test("keeps a job that has only payslips beside a certificate that counts another one", () => {
    const of = (employer: string, days: number, income: string, others = {}) =>
      certificate({ year: 2025, employer, days, fiscal: { 1: income }, others, hash: employer });
    const third = [
      ...MONTHS.slice(0, 3).map((month) =>
        simple(`${month} 2025`, month, `${month}.pdf`, "05555555555 \nTerza S.p.A."),
      ),
      // The last job goes on after it.
      simple("Dicembre 2025", "last", "last.pdf", `${SECOND} \nSeconda S.p.A.`),
    ];
    const both = of(SECOND, 184, "30.000,00", { 531: "12.000,00" });
    // The first job's certificate explains what the second one counted: the third is apart.
    const found = estimate([of(FIRST, 181, "12.000,00"), both, ...third]);
    expect(lines(found)).toMatchObject({ 11: 33000 });
    expect(found.sources.map(({ from }) => from)).toEqual(["cu", "payslips"]);
    // Without it, the third could be what it counted, and that isn't certain.
    const without = estimate([both, ...third]);
    expect(lines(without)).toMatchObject({ 11: 30000 });
    expect(without.notes.join(" ")).toContain("Non è chiaro");
  });

  test("keeps a later job that earned as much as one that a certificate counted", () => {
    const job = (from: number, to: number, employer: string) =>
      MONTHS.slice(from, to).map((month) =>
        simple(`${month} 2025`, month, `${month}.pdf`, employer),
      );
    const found = estimate([
      // The second employer's certificate has 6.000 € of a first job, which isn't here.
      certificate({
        year: 2025,
        employer: SECOND,
        days: 181,
        fiscal: { 1: "12.000,00" },
        others: { 531: "6.000,00" },
      }),
      ...job(0, 6, `${SECOND} \nSeconda S.p.A.`),
      ...job(6, 12, "05555555555 \nTerza S.p.A."),
    ]);
    expect(lines(found)).toMatchObject({ 11: 18000 });
    expect(found.sources.map(({ from }) => from)).toEqual(["cu", "payslips"]);
  });

  test("counts once the days that two jobs share, by when each one was", () => {
    const of = (employer: string, days: number, start: string, end?: string) =>
      certificate({
        year: 2025,
        employer,
        days,
        start,
        ...(end !== undefined && { end }),
        fiscal: { 1: "9.000,00" },
        hash: employer,
      });
    const days = (...documents: ReadonlyArray<Document>) => {
      const { days, notes } = estimate(documents);
      const said = notes.join(" ");
      return [
        days,
        said.includes("in comune tra due lavori"),
        said.includes("non si sa quali giorni"),
      ];
    };
    const first = of(FIRST, 181, "01/03/2020", "30/06/2025");
    // Both from January to June: 181 days, not 362.
    expect(days(first, of(SECOND, 181, "01/01/2025", "30/06/2025"))).toEqual([181, true, false]);
    // One after the other: nothing to say.
    expect(days(first, of(SECOND, 184, "01/07/2025"))).toEqual([365, false, false]);
    // From April, of which three months are shared.
    expect(days(first, of(SECOND, 275, "01/04/2025"))).toEqual([365, true, false]);
    // A few days in a longer contract: they could be any, so it only says so.
    expect(days(first, of(SECOND, 10, "01/06/2025", "31/08/2025"))).toEqual([191, false, true]);
    // A date that can't be read, or that doesn't fit the days.
    expect(days(first, of(SECOND, 100, "99/99/2025"))).toEqual([281, false, true]);
    expect(days(first, of(SECOND, 100, "01/12/2025"))).toEqual([281, false, true]);
    expect(days(first)).toEqual([181, false, false]);
    // One overlap is known, and another job could have one too: both are said.
    const spring = (employer: string) => of(employer, 120, "01/01/2025", "30/04/2025");
    expect(days(spring(FIRST), spring(SECOND), of("05555555555", 30, "99/99/2025"))).toEqual([
      150,
      true,
      true,
    ]);
    // Even when they fill the year.
    expect(days(of(FIRST, 200, "99/99/2025"), of(SECOND, 200, "99/99/2025"))).toEqual([
      365,
      true,
      true,
    ]);
    // But not when one job fills it alone, or two that are certain do.
    const few = of("05555555555", 10, "01/06/2025", "31/08/2025");
    expect(days(of(FIRST, 365, "01/01/2025"), few)).toEqual([365, true, false]);
    expect(days(first, of(SECOND, 184, "01/07/2025"), few)).toEqual([365, true, false]);
    // Until October, whose number is also the one of the next box.
    const autumn = (employer: string) => of(employer, 304, "01/01/2025", "31/10/2025");
    expect(days(autumn(FIRST), autumn(SECOND))).toEqual([304, true, false]);
  });

  const fee = (reason: string, boxes: Readonly<Record<number, string>>) =>
    feeCertificate({ year: 2025, fees: [{ reason, boxes }] });

  test("adds an occasional fee to the pay, with its tax and without days", () => {
    const found = estimate([settled(), fee("M1", { 4: "250,50", 8: "250,50", 9: "50,10" })]);
    // 251 € more at 35%, a lower credit for work, and 50 € already withheld.
    expect(lines(found)).toMatchObject({ 4: 30000, 5: 251, 11: 30251, 16: 7228, 59: 4389 });
    expect(found.days).toBe(365);
    expect(found.sources.at(-1)).toEqual({
      employer: "BANCA ESEMPIO",
      from: "cu",
      country: "it",
    });
    expect(found.notes.join(" ")).toContain("Il compenso di BANCA ESEMPIO qui è al lordo");
    expect(lines(estimate([settled()]))).not.toHaveProperty("5");
  });

  test("gives a fee its own credit when there is no job, or when it's the better one", () => {
    // 23% of 4.000 € is 920 €, and the credit is 1.265 €: the 800 € withheld come back.
    const alone = estimate([fee("M", { 4: "4.000,00", 8: "4.000,00", 9: "800,00" })]);
    expect(lines(alone)).toMatchObject({ 4: 0, 5: 4000, 27: 1265, 50: 0, 59: 800 });
    expect(alone.total).toBe(800);
    // Ten days of work are worth 690 €, the least there is.
    const short = certificate({
      year: 2025,
      employer: FIRST,
      days: 10,
      fiscal: { 1: "1.000,00", 21: "0,00", 391: "33,00" },
      others: { 725: "53,00" },
    });
    expect(lines(estimate([short, fee("M", { 4: "3.000,00", 9: "600,00" })]))).toMatchObject({
      11: 4000,
      27: 1265,
    });
  });

  test("doesn't put in a 730 a fee that has rules of its own", () => {
    expect(why([settled(), fee("U", { 4: "1.000,00" })])).toContain("causale U");
    expect(why([settled(), fee("B", { 4: "1.000,00" })])).toContain("solo quelli occasionali");
    expect(why([settled(), fee("M", { 4: "1.000,00", 10: "300,00" })])).toContain("causale M");
  });

  test("gives the bonuses that weren't paid to a low income", () => {
    const low = (fiscal: Readonly<Record<number, string>>, others = {}) =>
      estimate([
        certificate({
          year: 2025,
          employer: FIRST,
          days: 365,
          fiscal: { 1: "14.000,00", 21: "1.265,00", ...fiscal },
          others,
        }),
      ]);
    // 1.200 €, and 5,3% of the income.
    const none = low({});
    expect(lines(none)).toMatchObject({ 16: 3220, 25: 1955, 50: 1265, 65: 742, 66: 742, 69: 1200 });
    expect(none.total).toBe(1942);
    expect(low({ 391: "1.200,00" }, { 725: "742,00" }).total).toBe(0);
  });

  test("doesn't promise again a sum that the form of the year before can't state", () => {
    // Half a year: 23% of 11.400 €, less 1.955 € by 181 days out of 365. The bonuses are 1.200 €
    // by the same days and 4,8% of the pay, whose rate is a whole year's. The employer paid both.
    const job = (title: string, others: Readonly<Record<number, string>> = {}) =>
      certificate({
        year: 2025,
        employer: FIRST,
        days: 181,
        start: "01/01/2025",
        end: "30/06/2025",
        fiscal: { 1: "11.400,00", 21: "1.653,00", 391: "595,00" },
        others,
        title: [title],
      });
    const final = estimate([job("UNICA2026", { 725: "547,20" })]);
    expect(lines(final)).toMatchObject({ 16: 2622, 25: 969, 50: 1653, 65: 547, 68: 595 });
    expect(lines(final)).not.toHaveProperty("66");
    expect(final.total).toBe(0);
    // On the year's own form an empty box means that nothing was paid.
    expect(estimate([job("UNICA2026")]).total).toBe(547);

    // A job that ends in June is certified then, on the form of 2025: it has no box for the sum.
    const early = estimate([job("UNICA2025")]);
    expect(lines(early)).toMatchObject({ 50: 1653, 59: 1653, 68: 595 });
    expect(lines(early)).not.toHaveProperty("65");
    expect(early.total).toBe(0);
    expect(early.notes.join(" ")).toContain("è sul modello dell'anno prima");
    expect(final.notes.join(" ")).not.toContain("modello dell'anno prima");

    // With a second job the income is over 20.000 €, so no sum is due: what the second employer
    // says it paid goes back, whatever the first one paid.
    const first = certificate({
      year: 2025,
      employer: FIRST,
      days: 151,
      start: "01/01/2025",
      end: "31/05/2025",
      fiscal: { 1: "10.000,00", 21: "900,00" },
      title: ["UNICA2025"],
    });
    const second = certificate({
      year: 2025,
      employer: SECOND,
      name: "ALTRA S.R.L.",
      days: 214,
      start: "01/06/2025",
      fiscal: { 1: "15.000,00", 21: "2.000,00" },
      others: { 725: "720,00" },
      title: ["UNICA2026"],
    });
    const both = estimate([first, second]);
    expect(lines(both)).toMatchObject({ 11: 25000, 65: 0, 67: 720 });
    expect(both.notes.join(" ")).toContain(
      "quella pagata da questo datore di lavoro qui non è contata",
    );
  });

  test("uses the days of the certificate for the credits", () => {
    const found = estimate([
      certificate({
        year: 2025,
        employer: FIRST,
        days: 146,
        fiscal: { 1: "22.000,00", 21: "0,00" },
      }),
    ]);
    // 146 days are 40% of a year: of 1.910 € and 1.190 € by 0,4615, and of 1.000 €.
    expect(lines(found)).toMatchObject({ 25: 984, 34: 400 });
  });

  test("starts from the payslips when a certificate isn't there yet", () => {
    const year = MONTHS.map((month) => simple(`${month} 2025`, month, `${month}.pdf`));
    const found = estimate(year);
    expect(found.sources.map(({ from }) => from)).toEqual(["payslips"]);
    // Twelve payslips of 1.000 € with 200 € of tax: 2.760 € less a credit of 1.955 €.
    expect(lines(found)).toMatchObject({ 11: 12000, 50: 805, 59: 2400 });
    expect(results(found)).toEqual([1595]);
    expect(found.town).toBeNull();
    expect(found.notes.join(" ")).toContain("Manca la CU");
  });

  test("says why there isn't one", () => {
    const year = MONTHS.map((month) => simple(`${month} 2025`, month, `${month}.pdf`));
    expect(why(year.slice(0, 9))).toContain("non arrivano a dicembre");
    expect(why([...year.slice(0, 11), simpleSpanish("Diciembre 2025")])).toContain(
      "dipende da dove avevi la residenza fiscale",
    );
    const pension = certificate({
      year: 2025,
      employer: FIRST,
      fiscal: { 1: "9.000,00", 3: "9.000,00" },
    });
    expect(why([pension])).toContain("come una pensione");
    const old = certificate({ year: 2023, employer: FIRST, fiscal: { 1: "9.000,00" } });
    expect(why([old], 2023)).toBe("L'app ha le regole del 730 solo per i redditi del 2025 e 2026.");
    expect(outcome([], 2025)).toBeUndefined();
  });

  describe("with pay of another country too", () => {
    // Ten months in Italy, settled by the employer, and two in Spain: 4.000 € a month, less
    // 254 € of contributions, with 760 € of tax withheld.
    const italian = (fiscal: Readonly<Record<number, string>> = {}) =>
      certificate({
        year: 2025,
        employer: FIRST,
        days: 304,
        start: "01/01/2025",
        end: "31/10/2025",
        fiscal: {
          1: "30.000,00",
          21: "4.796,00",
          22: "424,30",
          26: "72,00",
          27: "168,00",
          29: "72,00",
          ...fiscal,
        },
      });
    const there = [nomina("Noviembre 2025"), nomina("Diciembre 2025")];
    const documents = [italian(), ...there, surtaxes("MILANO", "LOMBARDIA")];
    const lived = (declared: Declared, of = documents) => {
      const result = outcome(of, 2025, declared);
      if (result === undefined || "why" in result) throw new Error(result?.why ?? "nothing");
      return result.found;
    };

    test("waits to be told where the person lived, and has no 730 for who lived elsewhere", () => {
      const { payslips } = read(documents, []);
      expect([abroadIn(payslips, 2025), abroadIn(payslips, 2026)]).toEqual(["es", null]);
      expect(why(documents)).toContain(
        "Nel 2025 ci sono anche buste paga in Spagna: il conto dipende da dove avevi la residenza fiscale",
      );
      const away = outcome(documents, 2025, { resident: "es" });
      expect(away).toEqual({
        why: "Con la residenza fiscale in Spagna nel 2025 il 730 non si può usare: è per chi è residente in Italia. L'Italia tassa solo lo stipendio del lavoro fatto in Italia, con il modello Redditi Persone Fisiche, e in Spagna si dichiara tutto l'anno, scalando l'imposta pagata in Italia. Questo conto l'app non lo fa.",
      });
      // Said for a year that has only Italian pay, it is the same.
      expect(outcome([settled()], 2025, { resident: "es" })).toMatchObject({
        why: expect.stringContaining("il 730 non si può usare"),
      });
      expect(outcome([settled()], 2025, { resident: "it" })).toHaveProperty("found");
    });

    test("declares it with the rest when the person lived in Italy, less the tax paid there", () => {
      const found = lived({ resident: "it" });
      // 7.492 € more of pay: 35% of what is over 28.000 €. The credit for work is 1.910 € by
      // 0,5685, and the further one 1.000 € by 0,3135. The tax paid in Spain, 1.520 €, comes
      // off: it is less than the share of the gross tax that its income has, 1.951 €.
      expect(lines(found)).toMatchObject({
        4: 37492,
        null: 7492,
        11: 37492,
        16: 9762,
        25: 1086,
        34: 314,
        50: 8362,
        53: 1520,
        59: 4796,
      });
      expect(found.abroad).toEqual({
        country: "es",
        paid: 7492,
        withheld: 1520,
        income: 7492,
        tax: 1520,
        credit: 1520,
      });
      expect(found.days).toBe(365);
      expect(found.sources).toEqual([
        { employer: "ESEMPIO S.P.A.", from: "cu", country: "it" },
        { employer: "", from: "payslips", country: "es" },
      ]);
      // 6.842 € are due and 4.796 € were withheld. The surtaxes are on all the income.
      const lombardy = placeNamed("MILANO", "LOMBARDIA", 2025);
      expect(results(found)).toEqual([
        -2046,
        424 - Math.round(lombardy?.regional(37492) ?? 0),
        240 - Math.round(lombardy?.municipal(37492) ?? 0),
        72 - Math.round(Math.round(lombardy?.municipal(37492) ?? 0) * 0.3),
      ]);
      const notes = found.notes.join(" ");
      expect(notes).toContain(
        "Da residente in Italia nel 2025 dichiari anche lo stipendio preso in Spagna",
      );
      expect(notes).toContain("non può usare il 730");
      expect(notes).toContain("retribuzione convenzionale");
      // No certificate is missing for the pay from Spain: it has none.
      expect(notes).not.toContain("Manca la CU");
      expect(printed(found)).toMatch(/Credito per l'imposta pagata in Spagna +53 +1\.520 €/);
    });

    test("takes the tax paid there up to the Italian tax on that income", () => {
      // More tax than the share of the gross tax: 9.762 € by 7.492 € out of 37.492 €.
      expect(lines(lived({ resident: "it", foreignTax: 5000 }))).toMatchObject({ 53: 1951 });
      // A conventional pay of half the real one takes half of the tax paid there.
      const half = lived({ resident: "it", conventional: 3746, foreignTax: 1000 });
      expect(lines(half)).toMatchObject({ 11: 33746, null: 3746, 53: 500 });
      expect(half.abroad).toMatchObject({ paid: 7492, income: 3746, tax: 1000, credit: 500 });
      const said = half.notes.join(" ");
      expect(said).toContain(
        "la retribuzione convenzionale che hai scritto, 3.746 €, al posto di 7.492 € delle buste paga",
      );
      expect(said).toContain("dell'imposta pagata in Spagna conta la stessa parte: 500 €");
      // One over the real pay is the income, and all the tax counts.
      const more = lived({ resident: "it", conventional: 9000 });
      expect(more.abroad).toMatchObject({ income: 9000, credit: 1520 });
      expect(more.notes.join(" ")).not.toContain("conta la stessa parte");
      // Another tax than the payslips' is no reason to count less of it.
      const final = lived({ resident: "it", foreignTax: 1000 });
      expect(final.abroad).toMatchObject({ income: 7492, tax: 1000, credit: 1000 });
      expect(final.notes.join(" ")).toContain(
        "L'imposta pagata in Spagna è 1.000 €, come hai scritto",
      );
    });

    test("owes no surtax when the tax paid there leaves no IRPEF", () => {
      // Two months in Italy: the credit is all the tax that is left.
      const short = certificate({
        year: 2025,
        employer: FIRST,
        days: 59,
        start: "01/01/2025",
        end: "28/02/2025",
        fiscal: { 1: "2.000,00", 21: "0,00", 22: "20,00" },
      });
      const found = lived({ resident: "it" }, [short, ...there, surtaxes("MILANO", "LOMBARDIA")]);
      expect(lines(found)).toMatchObject({ 11: 9492, 16: 2183, 25: 690, 50: 1493, 53: 1493 });
      expect(lines(found)).toMatchObject({ 72: 0, 73: 20, 75: 0 });
    });

    test("waits for the year to be over there too", () => {
      const one = outcome([italian(), nomina("Noviembre 2025")], 2025, { resident: "it" });
      expect(one).toMatchObject({ why: expect.stringContaining("non arrivano a dicembre") });
    });
  });

  describe("beside the real 730 of its year", () => {
    const documents = [settled(), surtaxes("MILANO", "LOMBARDIA")];
    /** The 730 of that year as the tax office gives it back: the same year, with 190 € of
     * credits for expenses that no employer knew, which come back. */
    const real = (lines: Readonly<Record<number, number>> = {}, results = {}) =>
      filedReturn({
        year: 2025,
        lines: {
          4: 30000,
          11: 30000,
          14: 30000,
          16: 7140,
          25: 1801,
          28: 190,
          34: 1000,
          48: 2991,
          50: 4149,
          59: 4339,
          60: -190,
          71: 30000,
          72: 424,
          73: 424,
          75: 240,
          76: 240,
          78: 72,
          79: 72,
          ...lines,
        },
        results: { 91: { back: 190 }, ...results },
      });

    test("takes from it what no employer knows, and agrees line by line", () => {
      // Nothing is typed: the credits for expenses are the real return's.
      const found = estimate([...documents, real()]);
      expect(found.total).toBe(190);
      expect(found.real).toEqual({
        file: "730.pdf",
        total: 190,
        offset: 0,
        agrees: true,
        extra: [],
        verdict: "Il tuo 730/2026 dà un rimborso di 190 €, e la stima torna con lui rigo per rigo.",
      });
      // Each row has what the real one says on its lines: several lines add up.
      expect(found.steps.every(({ amount, filed }) => filed === amount)).toBe(true);
      expect(found.steps.find(({ line }) => line === "28–33, 37–38")).toMatchObject({
        amount: 190,
        filed: 190,
      });
      expect(found.results.map(({ amount, filed, line }) => [line, amount, filed])).toEqual([
        ["91", 190, 190],
        ["92", 0, 0],
        ["93", 0, 0],
      ]);
      // The income from work is a row of its own, to be held against line 4.
      expect(lines(found)).toMatchObject({ 4: 30000 });
      expect(found.notes.join(" ")).toContain(
        "Dal tuo 730/2026: le detrazioni per spese, 190 €. Quello che scrivi tu prende il loro posto.",
      );
      // Without it nothing changes: no row has another figure beside it.
      const alone = estimate(documents);
      expect(alone.real).toBeNull();
      expect(alone.steps.every(({ filed }) => filed === null)).toBe(true);
      expect(lines(alone)).not.toHaveProperty("4");
    });

    test("says where the two differ, when what is typed isn't what it has", () => {
      const found = estimate([...documents, real()], { credits: 500 });
      expect(found.total).toBe(500);
      expect(found.real).toMatchObject({
        total: 190,
        agrees: false,
        verdict: "Il tuo 730/2026 dà un rimborso di 190 €. La stima non torna in 3 righi.",
      });
      const apart = [...found.steps, ...found.results].filter(
        ({ amount, filed }) => filed !== amount,
      );
      expect(apart.map(({ line }) => line)).toEqual(["28–33, 37–38", "50", "91"]);
      expect(found.notes.join(" ")).not.toContain("Dal tuo 730/2026");
      expect(printed(found)).toMatch(/Detrazioni per spese +28–33, 37–38 +500 € +190 € +≠/);
      expect(printed(found)).toMatch(/Totale +\+500 € +\+190 € +≠/);
    });

    test("takes its deductible expenses too, and names what it has more", () => {
      // 1.000 € less of income, a house, and an advance for the year after.
      const more = real({ 3: 800, 13: 1000, 14: 29800 }, { 91: { back: 540 }, 94: { taken: 300 } });
      const found = estimate([...documents, more]);
      expect(lines(found)).toMatchObject({ 13: 1000, 14: 29000 });
      expect(found.real).toMatchObject({
        total: 240,
        agrees: false,
        extra: [
          { line: "3", amount: 800 },
          { line: "94", amount: -300 },
        ],
      });
      expect(found.notes.join(" ")).toContain(
        "Il tuo 730 ha anche il rigo 3, 800 € e il rigo 94, −300 €: nella stima non ci sono, o valgono zero.",
      );
      expect(found.notes.join(" ")).toContain("gli oneri deducibili, 1.000 € e le detrazioni");
    });

    test("says how much of what comes back pays other taxes, and isn't paid out", () => {
      const found = estimate([...documents, real({}, { 91: { back: 190, used: 70 } })]);
      expect(found.real).toMatchObject({
        total: 190,
        offset: 70,
        agrees: true,
        verdict:
          "Il tuo 730/2026 dà un credito di 190 €: 70 € per pagare altre imposte con l'F24, e 120 € a rimborso, e la stima torna con lui rigo per rigo.",
      });
    });

    test("is held against the estimate of its own year only", () => {
      const other = filedReturn({ year: 2024, lines: { 11: 5000 }, file: "old.pdf" });
      expect(estimate([...documents, other]).real).toBeNull();
      // One that closes even says so.
      const even = filedReturn({
        year: 2025,
        lines: { 4: 30000, 11: 30000, 14: 30000, 16: 7140, 25: 1801, 34: 1000, 50: 4339, 59: 4339 },
        results: { 92: { little: 9 } },
      });
      expect(estimate([...documents, even]).real).toMatchObject({
        total: 0,
        verdict: expect.stringContaining("Il tuo 730/2026 chiude in pari"),
      });
    });
  });

  test("has the surtaxes of its own year", () => {
    const of = (town: string, region: string, income: number, year?: number) =>
      Math.round(placeNamed(town, region, year)?.regional(income) ?? 0);
    // Four regions changed in 2026.
    expect([of("TORINO", "PIEMONTE", 30_000, 2025), of("TORINO", "PIEMONTE", 30_000)]).toEqual([
      575, 658,
    ]);
    expect([of("BARI", "PUGLIA", 30_000, 2025), of("BARI", "PUGLIA", 30_000)]).toEqual([418, 541]);
    expect([of("ROMA", "LAZIO", 33_000, 2025), of("ROMA", "LAZIO", 33_000)]).toEqual([799, 859]);
    expect([
      of("BOLOGNA", "EMILIA ROMAGNA", 40_000, 2025),
      of("BOLOGNA", "EMILIA ROMAGNA", 40_000),
    ]).toEqual([802, 784]);
    // And some towns.
    const alassio = (year?: number) => placeNamed("ALASSIO", "LIGURIA", year)?.municipal(20_000);
    expect(alassio(2025)).toBe(160);
    expect(alassio()).not.toBe(160);
  });

  test("is printed with the numbers of the form's lines", () => {
    const text = printed(estimate([settled(), surtaxes("MILANO", "LOMBARDIA")], { credits: 500 }));
    expect(text).toContain("730/2026, redditi del 2025. Il 730 del 2026 dovrebbe dare un rimborso");
    expect(text).toMatch(/Imposta lorda\s+16\s+7\.140 €/);
    expect(text).toMatch(/IRPEF\s+91\s+\+500 €/);
    expect(text).toContain("Non è una dichiarazione e non si può presentare.");
  });
});

describe("the days of a certificate", () => {
  const days = (document: Document) => read([document], []).certificates[0]?.days;
  test("are read wherever its printer puts them, and not from the next box", () => {
    for (const place of ["beside", "under", "right"] as const) {
      const one = certificate({ year: 2025, days: 365, fiscal: { 1: "100,00" }, place });
      expect([place, days(one)]).toEqual([place, 365]);
    }
    expect(days(certificate({ year: 2025, days: 7, fiscal: { 1: "100,00" } }))).toBe(7);
    expect(days(certificate({ year: 2025, days: null, fiscal: { 1: "100,00" } }))).toBeNull();
  });
});

const said = (model: Model) => {
  const found: Array<string> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("_tag" in value && value._tag === "Text" && "text" in value) found.push(String(value.text));
    if ("children" in value && Array.isArray(value.children)) value.children.forEach(walk);
  };
  walk((App.view as (model: Model, props: object) => unknown)({ ...model, dark: false }, {}));
  return found;
};
const update = (model: Model, message: Message) =>
  (App.update as (model: Model, message: Message, props: object) => { model: Model })(
    model,
    message,
    {},
  ).model;

describe("the 730 in the window", () => {
  const year = MONTHS.map((month) => simple(`${month} 2025`, month, `${month}.pdf`));
  const load = (documents: ReadonlyArray<Document>) =>
    State.showYear(
      State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error: null }),
      2025,
    );

  test("is on the page of the year of its income, and follows what is typed", () => {
    const model = load(year);
    const before = said(model);
    expect(before).toContain("730/2026 di prova");
    expect(before.at(before.indexOf("Totale") + 1)).toBe("+1.595 €");
    const typed = (field: "deductible" | "credits", text: string) =>
      update(model, Message.EditedDeclaration({ year: 2025, field, text }));
    const after = said(typed("credits", "100"));
    expect(after.at(after.indexOf("Totale") + 1)).toBe("+1.695 €");
    // What isn't an amount changes nothing, and says so.
    const wrong = said(typed("credits", "cento"));
    expect(wrong.at(wrong.indexOf("Totale") + 1)).toBe("+1.595 €");
    expect(wrong).toContain("Scrivi un importo, come 1.250 o 350,50.");
    // Thousands and cents, whichever sign they have.
    for (const [text, total] of [
      ["1.250", "+2.400 €"],
      ["100,50", "+1.696 €"],
      ["100.50", "+1.696 €"],
      ["€ 100", "+1.695 €"],
      ["1.25.0", "+1.595 €"],
      ["-5", "+1.595 €"],
    ] as const) {
      const shown = said(typed("credits", text));
      expect([text, shown.at(shown.indexOf("Totale") + 1)]).toEqual([text, total]);
    }
    // Another year has its own.
    expect(State.declarationOf(typed("credits", "100"), 2026).credits).toBeNull();
    expect(State.declarationOf(typed("credits", ""), 2025).credits).toBeNull();
  });

  test("has what was typed the last time, when the app opens again", () => {
    const typed = update(
      load(year),
      Message.EditedDeclaration({ year: 2025, field: "credits", text: "100" }),
    );
    // The native side is asked to keep it, and gives it back with the settings.
    const years = typed.actions.find((action) => action.type === "declared")?.years;
    expect(years).toEqual({ 2025: { credits: "100" } });
    const opened = update(
      initial,
      Message.LoadedSettings({
        theme: "system",
        autoSync: false,
        notifications: true,
        ...(years !== undefined && { declared: years }),
      }),
    );
    const again = State.showYear(
      State.loaded(opened, { documents: year, unreadable: [], folder: "/tmp", error: null }),
      2025,
    );
    const shown = said(again);
    expect(shown.at(shown.indexOf("Totale") + 1)).toBe("+1.695 €");
    expect(State.declarationOf(again, 2025).credits).toBe("100");
  });

  test("takes what was spent on health, and works out its credit", () => {
    const model = load(year);
    const typed = update(
      model,
      Message.EditedDeclaration({ year: 2025, field: "medical", text: "1.129" }),
    );
    const shown = said(typed);
    expect(shown).toContain("Spese sanitarie");
    // 190 € more than the 1.595 € of before.
    expect(shown.at(shown.indexOf("Totale") + 1)).toBe("+1.785 €");
    expect(shown.at(shown.indexOf("Detrazioni per spese") + 1)).toBe("190 €");
    // No year with pay of one country asks where the person lived.
    expect(shown).not.toContain("Residenza fiscale nel 2025");
  });

  test("asks where the person lived in a year with pay of two countries", () => {
    const model = load([...year.slice(0, 10), nomina("Noviembre 2025"), nomina("Diciembre 2025")]);
    const asked = said(model);
    expect(asked).toContain("Residenza fiscale nel 2025");
    expect(asked.join(" ")).toContain("dipende da dove avevi la residenza fiscale");
    expect(asked).toContain("Scegli");
    expect(asked).not.toContain("Totale");
    const lived = (country: "it" | "es") =>
      said(update(model, Message.ChoseResidence({ year: 2025, country })));
    // In Italy, the pay from Spain is in the count, and can be said otherwise.
    const here = lived("it");
    expect(here).toContain("Credito per l'imposta pagata in Spagna");
    expect(here).toContain("Retribuzione convenzionale");
    expect(here).toContain("Imposta pagata in Spagna");
    expect(here.at(here.indexOf("di cui dal lavoro in Spagna") + 1)).toBe("7.492 €");
    expect(here).toContain("Totale");
    // In Spain there is no 730, and the choice stays there to change.
    const there = lived("es");
    expect(there.join(" ")).toContain("il 730 non si può usare");
    expect(there).toContain("Residenza fiscale nel 2025");
    expect(there).not.toContain("Totale");
    expect(
      State.declarationOf(
        update(model, Message.ChoseResidence({ year: 2025, country: "es" })),
        2026,
      ).resident,
    ).toBeNull();
  });

  test("has the real 730 beside the estimate when its PDF is in the folder", () => {
    const real = filedReturn({
      year: 2025,
      lines: { 11: 24000, 28: 133 },
      results: { 91: { back: 1728 } },
    });
    const shown = said(load([...year, real]));
    expect(shown).toContain("Nel tuo 730");
    expect(shown.join(" ")).toContain("Il tuo 730/2026 dà un rimborso di 1.728 €");
    // What it has of the person's own is in the count, with nothing typed.
    expect(shown.at(shown.indexOf("Detrazioni per spese") + 1)).toBe("133 €");
    expect(shown.at(shown.indexOf("Totale") + 1)).toBe("+1.728 €");
    expect(shown.at(shown.indexOf("Totale") + 2)).toBe("+1.728 €");
    expect(said(load(year))).not.toContain("Nel tuo 730");
    // One that comes while the window is open says where it is.
    const before = load(year);
    const after = State.loaded(before, {
      documents: [...year, real],
      unreadable: [],
      folder: "/tmp",
      error: null,
    });
    expect(after.notices).toEqual([
      { tone: "good", text: "Il 730/2026 è nella pagina del 2025, accanto alla stima." },
    ]);
  });

  test("reads an amount as people write one, the same as the command", () => {
    // A point is between thousands only when three digits follow it.
    const read = Object.fromEntries(
      ["1250", "1.250", "1.250,5", "350,50", "350.50", "1 250 €", "12.345.678"].map((text) => [
        text,
        typedAmount(text),
      ]),
    );
    expect(read).toEqual({
      "1250": 1250,
      "1.250": 1250,
      "1.250,5": 1250.5,
      "350,50": 350.5,
      "350.50": 350.5,
      "1 250 €": 1250,
      "12.345.678": 12345678,
    });
    for (const text of ["", "abc", "-50", "1,2,3", "1.25.0", "350.5055", "1e3", "NaN"]) {
      expect([text, typedAmount(text)]).toEqual([text, undefined]);
    }
  });

  test("says why when there isn't one, and hides its figures", () => {
    expect(said(load(year.slice(0, 9))).join(" ")).toContain("non arrivano a dicembre");
    const amount = /\d €/;
    const hidden = said({ ...load(year), hideAmounts: true });
    expect(hidden).toContain("730/2026 di prova");
    expect(hidden.filter((text) => amount.test(text))).toEqual([]);
  });
});
