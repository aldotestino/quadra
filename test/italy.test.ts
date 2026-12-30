import { describe, expect, test } from "bun:test";
import { stackOf, takenBy } from "../src/app/Charts.ts";
import { initial, type Model } from "../src/app/Model.ts";
import * as State from "../src/app/State.ts";
import { yearSplit } from "../src/cli/Output.ts";
import { before, lastMonths, read, split, total, trend, years } from "../src/domain/Analysis.ts";
import { brief } from "../src/domain/Brief.ts";
import { forecast, profileOf } from "../src/domain/Forecast.ts";
import { paydays } from "../src/domain/ForecastItaly.ts";
import { monthTitle } from "../src/domain/Format.ts";
import { plan } from "../src/domain/Import.ts";
import { parse } from "../src/domain/Parse.ts";
import { placeById } from "../src/domain/Places.ts";
import type { Payslip } from "../src/domain/Payslip.ts";
import type { Document } from "../src/domain/Pdf.ts";
import {
  holidays,
  irpef,
  pay,
  sap,
  simple,
  simpleSpanish,
  teamsystem,
  tim,
  zucchetti,
} from "./fixtures.ts";

const slipOf = (document: Document): Payslip => {
  const slip = parse(document);
  if (slip === undefined) throw new Error("not a payslip");
  return slip;
};
const NO_FUND = {
  name: null,
  rate: 0,
  employerRate: 0,
  tfrRate: 0,
  alone: { employerRate: 0, tfrRate: 0 },
};
const linesOf = (slip: Payslip) =>
  slip.items.map(({ amount, category, label }) => [category, label, amount]);

describe("SAP's layout", () => {
  const line = (code: string, label: string, amount: string, at: "pay" | "deduction" | "info") => ({
    code,
    label,
    amount,
    at,
  });
  const month = {
    month: "03/2027",
    lines: [
      { ...line("0RLM", "Retrib.Lorda Mensile", "1.000,00", "pay"), extra: ["X X", "26,00"] },
      line("84W7", "Ult. detraz. L.Dip. MM", "80,00", "pay"),
      line("74ED", "Ctr EFIS C/Dip", "9,00", "deduction"),
      line("3FB4", "Flexible Benefits", "200,00", "info"),
    ],
    inps: "95,00",
    tax: "150,00",
    regional: "2,00",
    taxes: "152,00",
    rounding: ["0,30", "-0,30"],
    left: "148,50",
    net: "824,00",
  } as const;

  test("reads the lines, and contributions and taxes from their boxes", () => {
    const slip = slipOf(sap(month));
    expect(slip).toMatchObject({
      key: "2027-03",
      employer: { id: "01234567890", name: "Esempio" },
      net: 824,
      reconciles: true,
      unknown: [],
      // This contract has 13 salaries.
      ral: 13_000,
      leave: 148.5,
      taxable: 10_900,
    });
    expect(linesOf(slip)).toEqual([
      ["pay", "Retrib.Lorda Mensile", 1000],
      ["bonus", "Ult. detraz. L.Dip. MM", 80],
      ["social", "Ctr EFIS C/Dip", -9],
      ["social", "Contributi INPS", -95],
      ["irpef", "IRPEF netta", -150],
      ["local", "Regionale, anno prima", -2],
      ["other", "Arrotondamento del mese prima", 0.3],
      ["other", "Arrotondamento del mese", -0.3],
    ]);
    // A few cents aren't worth a line of their own.
    expect(brief(slip).added.map(({ name }) => name)).toEqual(["Stipendio", "Bonus fiscali"]);
  });

  test("reads what goes to a pension fund from its box", () => {
    const funded = {
      ...month,
      pension: ["20,00", "22,00", "60,00", "20,00"],
      net: "804,00",
    } as const;
    const slip = slipOf(sap(funded));
    expect(slip).toMatchObject({ reconciles: true, unknown: [], fund: { name: null, rate: null } });
    expect(linesOf(slip)).toEqual(
      expect.arrayContaining([
        ["fund", "Previdenza complementare", -20],
        ["memoEmployer", "Previdenza complementare, quota dell'azienda", 22],
        ["memoTfr", "TFR alla previdenza complementare", 60],
      ]),
    );
    // Something else is in the total too, so it's left to check.
    const other = slipOf(sap({ ...funded, pension: ["20,00", "22,00", "60,00", "25,00"] }));
    expect(other.unknown).toEqual(["Trattenute fondi"]);
  });

  test("reads the last payslip of a job", () => {
    const slip = slipOf(
      sap({
        ...month,
        lines: [
          line("1102", "13 ma mensilità", "500,00", "pay"),
          line("2FUC", "Liquidazione ferie ac", "50,00", "deduction"),
          line("2PU0", "Liquidazione PAR ac", "100,00", "pay"),
          line("3A19", "Recupero Ticket", "40,00", "deduction"),
          line("4TLQ", "Liquidazione TFR", "1.000,00", "pay"),
          line("87ZD", "Rimborso IRPEF Dich.", "300,00", "pay"),
        ],
        tax: "100,00",
        tfrTax: "230,00",
        settlement: "70,00-",
        taxes: "402,00",
        rounding: undefined,
        left: null,
        net: "1.313,00",
      }),
    );
    expect(slip).toMatchObject({ reconciles: true, unknown: [], leave: 0, ended: true });
    expect(linesOf(slip)).toEqual([
      ["pay", "13 ma mensilità", 500],
      ["pay", "Liquidazione ferie ac", -50],
      ["pay", "Liquidazione PAR ac", 100],
      ["expenses", "Recupero Ticket", -40],
      ["tfr", "Liquidazione TFR", 1000],
      ["tax730", "Rimborso IRPEF Dich.", 300],
      ["social", "Contributi INPS", -95],
      ["irpef", "IRPEF netta", -100],
      ["irpef", "IRPEF sul TFR", -230],
      ["local", "Regionale, anno prima", -2],
      ["yearEnd", "Conguaglio IRPEF", -70],
    ]);
    expect(brief(slip).taken.map(({ name }) => name)).toContain("Buoni pasto");
  });

  test("reports taxes that its boxes don't explain", () => {
    const slip = slipOf(sap({ ...month, taxes: "160,00", net: "816,00" }));
    expect(slip).toMatchObject({ reconciles: true, unknown: ["Altre trattenute fiscali"] });
    expect(linesOf(slip)).toContainEqual(["other", "Altre trattenute fiscali", -8]);
  });
});

describe("the TIM group's layout", () => {
  const line = (code: string, label: string, amount: string, at: "pay" | "deduction" | "info") => ({
    code,
    label,
    amount,
    at,
  });
  const month = {
    month: "Marzo 2027",
    lines: [
      line("0RLM", "Retribuzione lorda mese", "1.000,00", "pay"),
      line("", "Contributi previdenziali", "90,00", "deduction"),
      line("", "Contributi previd complem", "10,00", "deduction"),
      line("", "Ritenute fiscali", "150,00", "deduction"),
      line("84W7", "Ult.detraz.LDip. 2027", "50,00", "pay"),
      line("9110", "Rata Acq. App. Tel.", "20,00", "deduction"),
      line("6BFC", "Benefit Cellulare", "4,50", "info"),
      { ...line("5WHE", "Assoggettament C.OreRes", "21,57", "info"), extra: ["1,87"] },
    ],
    totals: ["1.050,00", "270,00"],
    net: "780 00",
    pension: ["70,00", "14,00-"],
    days: [
      ["26,00", "20,00"],
      ["1,50", "1,50"],
    ],
  } as const;

  test("reads the lines without a code, and the pension fund's box", () => {
    const slip = slipOf(tim(month));
    expect(slip).toMatchObject({
      key: "2027-03",
      // The tax number, as on the Certificazione Unica.
      employer: { id: "02298700010", name: "Olivetti" },
      net: 780,
      reconciles: true,
      unknown: [],
      // 13 salaries and the yearly bonus.
      ral: 14_032.91,
      salaries: 13,
      yearlyBonus: 1032.91,
      // Days, at 8 hours each.
      leave: 172,
      taxable: 2700,
      fund: { name: null, rate: null },
    });
    expect(linesOf(slip)).toEqual([
      ["pay", "Retribuzione lorda mese", 1000],
      ["social", "Contributi previdenziali", -90],
      ["fund", "Contributi previd complem", -10],
      ["irpef", "Ritenute fiscali", -150],
      ["bonus", "Ult.detraz.LDip. 2027", 50],
      ["recovery", "Rata Acq. App. Tel.", -20],
      ["memoEmployer", "Previdenza complementare, quota dell'azienda", 14],
      ["memoTfr", "TFR alla previdenza complementare", 70],
    ]);
  });

  test("counts the employer's share of the fee to join the fund, but not in the net", () => {
    const fees = [
      line("16F1", "Q. Iscriz c Dip Telemaco", "5,00", "deduction"),
      line("16F2", "Q. Iscriz c Az Telemaco", "-5,00", "info"),
    ];
    const slip = slipOf(tim({ ...month, lines: [...month.lines, ...fees], net: "775,00" }));
    expect(slip).toMatchObject({ net: 775, reconciles: true, unknown: [] });
    expect(linesOf(slip)).toContainEqual(["memoEmployer", "Q. Iscriz c Az Telemaco", 5]);
    expect(total(slip, "memoEmployer")).toBe(19);
    // It's paid once, by both, so the forecast doesn't go on with it.
    const planned = profileOf([slip]);
    if (planned?.country !== "it") throw new Error("no Italian forecast");
    expect(planned.fund).toMatchObject({ rate: 1, employerRate: 1.4 });
  });

  test("names a line the same way every month", () => {
    const absence = line("0A10", "Assenza non Retribuita", "30,00", "deduction");
    const slip = slipOf(
      tim({ ...month, lines: [...month.lines, { ...absence, extra: ["02/27"] }], net: "750,00" }),
    );
    expect(slip.reconciles).toBe(true);
    expect(linesOf(slip)).toContainEqual(["pay", "Assenza non Retribuita", -30]);
  });

  test("keeps the yearly bonus as it is when the salary changes", () => {
    const { payslips } = read([tim(month)], []);
    const profile = profileOf(payslips);
    if (profile?.country !== "it") throw new Error("no Italian forecast");
    const paid = (ral: number) => {
      const months = forecast(payslips, { ...profile, ral });
      const december = months.find((slip) => slip.month === 12);
      return [months[0], december].map((slip) =>
        slip?.items.filter(({ category }) => category === "pay").map(({ amount }) => amount),
      );
    };
    expect(paid(profile.ral)).toEqual([[1000], [1000, 1000, 1032.91]]);
    expect(paid(27_032.91)).toEqual([[2000], [2000, 2000, 1032.91]]);
    // Less than the bonus alone.
    expect(paydays({ ...profile, ral: 500 })).toEqual({ month: 0, december: 500 });
  });

  test("takes the pension fund's name from the month that has it", () => {
    const enrolled = {
      ...month,
      month: "Febbraio 2027",
      lines: [...month.lines, line("16F1", "Q. Iscriz c Dip Telemaco", "5,00", "deduction")],
    } as const;
    const other = simple("Marzo 2027", "new", "new.pdf", "09876543210 \nNuova S.P.A.");
    const { payslips } = read([tim(month), tim(enrolled), other], []);
    expect(payslips.map(({ fund }) => fund?.name)).toEqual(["Telemaco", "Telemaco", undefined]);
    expect(years(payslips)[0]?.fund).toBe("Telemaco");
    // Another company's fund can be another one.
    const sister = read([tim({ ...month, company: "B100" }), tim(enrolled)], []).payslips;
    expect(sister.map(({ fund }) => fund?.name)).toEqual(["Telemaco", null]);
    // Two names don't tell which one it is.
    const moved = {
      ...enrolled,
      month: "Gennaio 2027",
      lines: [line("16F1", "Q. Iscriz c Dip Cometa", "5,00", "deduction")],
    } as const;
    const unsure = read([tim(moved), tim(enrolled), tim(month)], []).payslips;
    expect(unsure.map(({ fund }) => fund?.name)).toEqual(["Cometa", "Telemaco", null]);
  });

  test("moves a debt to the next payslip", () => {
    const { net: _, ...unpaid } = month;
    const debt = {
      ...unpaid,
      lines: [
        line("0RLM", "Retribuzione lorda mese", "1.000,00", "pay"),
        line("11AP", "Addebito penale", "1.500,00", "deduction"),
        line("9561", "Importo foglio paga neg.", "500,00", "pay"),
      ],
      totals: ["1.500,00", "1.500,00"],
    } as const;
    const slip = slipOf(tim(debt));
    expect(slip).toMatchObject({ net: 0, reconciles: true, unknown: [] });
    expect(total(slip, "recovery")).toBe(-1000);
    expect(brief(slip).taken).toMatchObject([{ name: "Penali e recuperi", amount: -1000 }]);
    // Without a net, totals that differ mean that something wasn't read.
    expect(slipOf(tim({ ...debt, totals: ["1.500,00", "1.400,00"] })).net).toBeNull();
  });

  test("names a debt that no penalty explains", () => {
    const { net: _, ...unpaid } = month;
    const pay = line("0RLM", "Retribuzione lorda mese", "300,00", "pay");
    const installment = line("9110", "Rata Acq. App. Tel.", "20,00", "deduction");
    const debt = line("9561", "Importo foglio paga neg.", "200,00", "pay");
    const social = (amount: string) => line("", "Contributi previdenziali", amount, "deduction");
    const short = (lines: ReadonlyArray<typeof pay>, total: string, net?: string) => {
      const paid = net === undefined ? {} : { net };
      const slip = slipOf(
        tim({ ...unpaid, ...paid, lines, totals: [total, net ? "0,00" : total] }),
      );
      expect(slip.reconciles).toBe(true);
      return brief(slip);
    };
    const alone = short([pay, social("500,00"), debt], "500,00");
    expect(alone).toMatchObject({ start: 500, net: 0, count: 3 });
    expect(alone.added[1]).toMatchObject({ name: "Debito rimandato", amount: 200, count: 1 });
    // The debt is the one printed, and the installment stays apart.
    const both = short([pay, social("480,00"), installment, debt], "500,00");
    expect(both).toMatchObject({ start: 500, net: 0, count: 4 });
    expect(both.added[1]).toMatchObject({ name: "Debito rimandato", amount: 200, count: 1 });
    expect(both.taken[1]).toMatchObject({ name: "Penali e recuperi", amount: -20, count: 1 });
    // A penalty given back isn't a debt.
    const refund = short([pay, line("11AQ", "Storno penale", "150,00", "pay")], "450,00", "450,00");
    expect(refund.added[1]).toMatchObject({ name: "Penali e recuperi", amount: 150 });
  });

  test("reads the last payslip of a job", () => {
    const slip = slipOf(
      tim({
        ...month,
        ended: true,
        lines: [
          line("2T01", "Tratt. Assunti - Cessati", "100,00", "deduction"),
          line("5WC1", "13ma mensilita'", "500,00", "pay"),
          line("5WC2", "Premio Annuo", "200,00", "pay"),
          line("5WC5", "Pagamento EF", "50,00", "pay"),
          line("4DHE", "Rec. Contr c/dip su C.Ore", "2,00", "pay"),
          line("/TQ3", "Liq. TFR accanton. anno", "400,00", "pay"),
          line("/TDX", "Detraz.TassazioneTFR 2008", "30,00", "pay"),
          line("4Y60", "IRPEF su TFR Totale", "92,00", "deduction"),
          line("4YQ3", "Imposta Rivalut. TFR anno", "1,00", "deduction"),
          line("84BD", "Conguaglio IRPEF netta", "60,00", "pay"),
          line("84C3", "Liquidaz.addiz.reg.AC", "40,00", "deduction"),
          line("/TD0", "IRPEF su TFR da 2001", "-92,00", "info"),
        ],
        net: "1.009,00",
      }),
    );
    expect(slip).toMatchObject({ reconciles: true, unknown: [], leave: 0, ended: true });
    const kinds = ["pay", "pay", "pay", "pay", "social", "tfr", "irpef", "irpef", "irpef"];
    expect(slip.items.map(({ category }) => category).slice(0, 11)).toEqual([
      ...(kinds as ReadonlyArray<Payslip["items"][number]["category"]>),
      "yearEnd",
      "local",
    ]);
  });

  test("tells when a job ends without a TFR to pay", () => {
    // A fund can have all of it.
    expect(slipOf(tim({ ...month, ended: true })).ended).toBe(true);
    expect(slipOf(tim(month)).ended).toBe(false);
    // An advance on it isn't the end.
    const paying = (label: string) =>
      slipOf(tim({ ...month, lines: [...month.lines, line("4TLQ", label, "400,00", "pay")] }));
    expect(paying("Liquidazione TFR").ended).toBe(true);
    expect(paying("Anticipazione TFR").ended).toBe(false);
  });

  test("keeps it beside another employer's of the same month", () => {
    const other = simple("Marzo 2027", "new", "2027-03.pdf", "09876543210 \nNuova S.P.A.");
    const old = tim(month);
    const { payslips } = read([other], []);
    expect(plan(payslips, { documents: [old], unreadable: [] })).toMatchObject({
      copies: [{ name: "2027-03-2.pdf" }],
      replacements: [],
    });
    // Another company of the group is another employer, even without a name.
    const sister = slipOf(tim({ ...month, company: "B100" }));
    expect(sister.employer).toEqual({ id: "TIM B100", name: null });
  });
});

test("refuses a payslip in a layout that it can't read", () => {
  const document: Document = {
    ...simple("Marzo 2027"),
    file: "ignoto.pdf",
    text: "Cedolino di Marzo 2027",
    rows: [],
  };
  expect(parse(document)).toBeUndefined();
  expect(read([document], [])).toMatchObject({
    payslips: [],
    problems: [expect.stringContaining("ignoto.pdf")],
  });
  expect(plan([], { documents: [document], unreadable: [] }).copies).toEqual([]);
});

test("doesn't give a new payslip the name of a file that it can't read", () => {
  const unknown = { ...simple("Marzo 2027"), text: "Marzo 2027", rows: [], file: "2027-03.PDF" };
  const library = read([unknown], ["2027-03-2.pdf"]);
  expect(library.ignored).toEqual(["2027-03-2.pdf", "2027-03.PDF"]);
  const files = { documents: [simple("Marzo 2027", "good", "good.pdf")], unreadable: [] };
  expect(plan(library.payslips, files, library.ignored)).toMatchObject({
    copies: [{ name: "2027-03-3.pdf" }],
    replacements: [],
  });
  // The window knows them too.
  const folder = { documents: [unknown], unreadable: [], folder: "/tmp", error: null };
  const { actions } = State.offered(State.loaded(initial, folder), files);
  expect(actions).toContainEqual(expect.objectContaining({ name: "2027-03-2.pdf" }));
});

describe("lines", () => {
  const item = (code: string, label: string, amount: string, at: "pay" | "deduction" | "info") => ({
    code,
    label,
    amount,
    at,
  });

  test("reads Zucchetti's last payslip of a job", () => {
    const slip = slipOf(
      zucchetti({
        month: "Novembre 2027",
        lines: [
          pay("1.000,00"),
          item("Z51020", "Permessi Ex-Fs non goduti", "100,00", "pay"),
          item("ZP8134", "Quota T.F.R. dell'anno", "900,00", "pay"),
          item("ZP8135", "T.F.R. annuo trasf.a Fondi", "600,00", "deduction"),
          item("ZP8138", "Trattenuta fondo pensione", "50,00", "deduction"),
          item("F07020", "IRPEF netta TFR", "60,00", "deduction"),
          item("F07030", "Imposta sost. su rivalutaz.", "5,00", "deduction"),
          { ...item("F09600", "IRPEF netta Lic.", "-200,00", "deduction") },
          item("F09610", "Rata add.reg. Lic. PUGLIA", "80,00", "deduction"),
          item("F09150", "Rata tratt. integ. L.21/2020", "70,00", "deduction"),
        ],
        rows: [holidays("68 00000", "100 00000", "168 00000")],
        net: "1.335,00",
      }),
    );
    expect(slip).toMatchObject({ reconciles: true, unknown: [], leave: 0, ended: true });
    expect(slip.items.map(({ category }) => category)).toEqual([
      "pay",
      "pay",
      "tfr",
      "tfr",
      "tfr",
      "irpef",
      "irpef",
      "yearEnd",
      "local",
      "bonus",
    ]);
    expect(slip.items[2]?.label).toBe("Quota T.F.R. dell'anno");
    // Severance pay isn't part of the gross salary.
    expect(brief(slip).added).toContainEqual(
      expect.objectContaining({ name: "TFR", amount: 250, count: 3 }),
    );
  });

  test("reads the hours of holiday left from their own column", () => {
    const left = (...hours: ReadonlyArray<string | undefined>) =>
      slipOf(
        zucchetti({
          month: "Marzo 2027",
          lines: [pay("1.000,00")],
          net: "1.000,00",
          ...(hours.length > 0 && { rows: [holidays(...hours)] }),
        }),
      ).leave;
    expect(left("60 00000", "20 00000", "30 00000", "50 00000")).toBe(50);
    // A new employee has no hours from the year before.
    expect(left(undefined, "20 00000", undefined, "20 00000")).toBe(20);
    expect(left("60 00000", "20 00000", "80 00000")).toBe(0);
    expect(left()).toBeNull();
  });

  test("reads any pension fund, and who pays what", () => {
    const fundLines = (...lines: ReadonlyArray<ReturnType<typeof item>>) => {
      const slip = slipOf(
        zucchetti({ month: "Marzo 2027", lines: [pay("1.000,00"), ...lines], net: "0,00" }),
      );
      const [, ...items] = slip.items;
      return { items: items.map(({ category }) => category), fund: slip.fund, slip };
    };
    const own = (label: string) => fundLines(item("Z20003", label, "10,00", "deduction"));
    const given = (label: string) => fundLines(item("Z20003", label, "( 10,00 )", "pay"));

    expect(own("Contr. vol. COMETA su retr.TFR")).toMatchObject({
      items: ["fund"],
      fund: { name: "Cometa" },
    });
    expect(own("Contributo FONCHIM").fund?.name).toBe("Fonchim");
    expect(own("CTR C/DIPE SOLIDARIETA' VENETO").fund?.name).toBe("Solidarietà Veneto");
    // One that isn't named, or isn't known.
    for (const label of [
      "Contr. FONDO PENSIONE APERTO",
      "Prev. complementare c/dip",
      "Contr. vol. ESEMPIO su retr.TFR",
    ]) {
      expect(own(label)).toMatchObject({ items: ["fund"], fund: { name: null } });
    }
    expect(given("Contributo COMETA c/ditta").items).toEqual(["memoEmployer"]);
    expect(given("Quota azienda fondo pensione").items).toEqual(["memoEmployer"]);
    expect(given("T.F.R. trasferito COMETA").items).toEqual(["memoTfr"]);
    expect(given("TFR a fondo pensione").items).toEqual(["memoTfr"]);
    expect(given("TFR - Fondo aperto").items).toEqual(["memoTfr"]);

    // It may be a pension fund or not, so it's left to check.
    const unclear = own("Contributo ESEMPIO PREVIDENZA");
    expect(unclear).toMatchObject({ items: ["other"], fund: null });
    expect(unclear.slip.unknown).toHaveLength(1);
  });

  test("doesn't take other lines for a pension fund", () => {
    const categoryOf = (label: string, amount = "10,00") =>
      slipOf(
        zucchetti({
          month: "Marzo 2027",
          lines: [item("Z20003", label, amount, "deduction")],
          net: "0,00",
        }),
      ).items[0]?.category;
    // An amount isn't the tax return.
    expect(categoryOf("Contr. vol. FONTE su retr.TFR", "730,00")).toBe("fund");
    expect(categoryOf("T.F.R. trasferito FONTE", "( 730,00 )")).toBe("memoTfr");
    expect(categoryOf("Ritenute IRPEF", "1.730,00")).toBe("irpef");
    expect(categoryOf("Conguaglio 730/2026", "50,00")).toBe("tax730");
    // Towns.
    for (const town of ["FONTE", "FONTE NUOVA", "ARCO"]) {
      expect(categoryOf(`Addizionale comunale 2026 ${town}`)).toBe("local");
    }
    expect(categoryOf("Contributo fondo pensioni INPS")).toBe("social");
    expect(categoryOf("Contributo fondo pens. lav. dip.")).toBe("social");
    expect(categoryOf("Ritenuta alla fonte")).toBe("other");
    // The TFR that INPS keeps, and what the employer pays to INPS for the fund.
    expect(categoryOf("T.F.R. trasferito Tesoreria INPS", "( 10,00 )")).toBeUndefined();
    expect(categoryOf("Contr. solidarieta 10% COMETA c/ditta", "( 10,00 )")).toBeUndefined();
  });

  test("tells a contribution from what the fund already has of the TFR", () => {
    const kept = item("ZP8138", "Trattenuta fondo pensione", "50,00", "deduction");
    const slip = (...lines: ReadonlyArray<typeof kept>) =>
      slipOf(zucchetti({ month: "Marzo 2027", lines: [...lines, kept], net: "0,00" }));
    expect(slip(pay("1.000,00"))).toMatchObject({ fund: { name: null } });
    const last = slip(item("ZP8130", "TFR liquidato", "900,00", "pay"));
    expect(last.fund).toBeNull();
    expect(total(last, "tfr")).toBe(850);
  });

  test("reads Fon.Te. in Teamsystem's payslips", () => {
    const slip = slipOf(
      teamsystem({
        month: "Dicembre 2027",
        lines: [
          item("8002", "LAVORO ORDINARIO", "1.000,00", "pay"),
          item("9108", "CTR C/DIPE FON.TE", "100,00", "deduction"),
          item("692", "CTR C/AZIE FON.TE", "15,00", "info"),
          item("633", "TFR - Fon.te", "70,00", "info"),
          item("9999", "CTR C/AZIE EST", "13,00", "info"),
          item("8993", "REC. TRATTAMENTO DL 3/20", "50,00", "deduction"),
        ],
        net: "850,00",
      }),
    );
    expect(slip).toMatchObject({ reconciles: true, unknown: [] });
    expect(slip.items.map(({ amount, category }) => [category, amount])).toEqual([
      ["pay", 1000],
      ["fund", -100],
      ["memoEmployer", 15],
      ["memoTfr", 70],
      ["bonus", -50],
    ]);
  });
});

describe("two payslips in a month", () => {
  const OLD = "01234567890 \nVecchia S.R.L.";
  const NEW = "09876543210 \nNUOVA ITALIA S.P.A.";
  const from = (employer: string, month: string, file = `${employer.slice(13, 18)} ${month}`) =>
    simple(month, file, `${file}.pdf`, employer);
  const move = [
    from(NEW, "Aprile 2027"),
    from(NEW, "Marzo 2027"),
    from(OLD, "Marzo 2027"),
    from(OLD, "Febbraio 2027"),
  ];

  test("keeps one from each employer, the new one last", () => {
    const { payslips, problems } = read(move, []);
    expect(problems).toEqual([]);
    expect(payslips.map((slip) => [slip.key, monthTitle(slip)])).toEqual([
      ["2027-02", "Febbraio 2027"],
      ["2027-03", "Marzo 2027 (Vecchia)"],
      ["2027-03-2", "Marzo 2027 (Nuova Italia)"],
      ["2027-04", "Aprile 2027"],
    ]);
    expect(years(payslips)).toMatchObject([{ months: 3, net: 3200 }]);
    expect(trend(payslips, "net", "total").at(-1)).toMatchObject({ count: 4, months: 3 });
    expect(lastMonths(payslips, 2).map((slip) => slip.key)).toEqual([
      "2027-03",
      "2027-03-2",
      "2027-04",
    ]);
  });

  test("splits the year by employer", () => {
    const [april, , old, february] = move as [Document, Document, Document, Document];
    const { payslips } = read(move, []);
    expect(years(payslips)[0]?.employers).toMatchObject([
      { country: "it", employer: "Vecchia", months: 2, net: 1600 },
      { country: "it", employer: "Nuova Italia", months: 2, net: 1600 },
    ]);
    // One that doesn't say its employer goes with the job of its time.
    const unnamed = [simple("Gennaio 2027"), simple("Maggio 2027")];
    const some = read([february, old, april, ...unnamed], []).payslips;
    expect(years(some)[0]?.employers).toMatchObject([
      { employer: "Vecchia", months: 3 },
      { employer: "Nuova Italia", months: 2 },
    ]);
  });

  test("tells a zero from what an employer never has", () => {
    const zeros = zucchetti({
      month: "Febbraio 2027",
      employer: OLD,
      lines: [
        pay("1.000,00"),
        irpef("0,00"),
        { code: "Z20001", label: "FONTE C/Ditta", amount: "0,00", at: "info" },
        { code: "Z20002", label: "T.F.R. trasferito", amount: "0,00", at: "info" },
      ],
      net: "1.000,00",
    });
    const [year] = years(read([zeros, from(NEW, "Marzo 2027")], []).payslips);
    if (year === undefined) throw new Error("no year");
    expect(year.employers).toMatchObject([
      { employer: "Vecchia", fundEmployer: 0, fundTfr: 0 },
      { employer: "Nuova Italia", fundEmployer: null, fundTfr: null },
    ]);
    expect(split(year).at(-1)).toEqual({ label: "IRPEF", amounts: [0, -200, -200] });
    const printed = yearSplit(year).split("\n");
    expect(printed.find((line) => line.startsWith("TFR a Fon.Te."))).toMatch(/0,00.*–.*0,00/);
  });

  test("still ignores a second version from the same employer", () => {
    const { payslips, problems } = read([...move, from(OLD, "Marzo 2027", "copia")], []);
    expect(payslips).toHaveLength(4);
    expect(problems).toEqual([
      "copia.pdf: stesso mese di Vecch Marzo 2027.pdf, quindi è stato ignorato.",
    ]);
  });

  test("numbers them when their employers have the same name", () => {
    const twin = from("11111111111 \nVecchia S.R.L.", "Febbraio 2027", "b");
    const { payslips } = read([from(OLD, "Febbraio 2027", "a"), twin], []);
    expect(payslips.map(monthTitle)).toEqual(["Febbraio 2027 (1)", "Febbraio 2027 (2)"]);
    expect(years(payslips)[0]?.employers.map((job) => job.employer)).toEqual([
      "Vecchia (1)",
      "Vecchia (2)",
    ]);
  });

  test("compares each with its employer's last one", () => {
    const { payslips } = read(
      [OLD, NEW].flatMap((job) => [from(job, "Marzo 2027"), from(job, "Aprile 2027")]),
      [],
    );
    const compared = payslips.map((slip) => [slip.key, before(payslips, slip)?.key]);
    expect(compared).toEqual([
      ["2027-03", undefined],
      ["2027-03-2", "2027-03"],
      ["2027-04", "2027-03"],
      ["2027-04-2", "2027-03-2"],
    ]);
  });

  test("copies the second one beside the first", () => {
    const [april, march, old] = move as [Document, Document, Document, Document];
    const { payslips } = read([{ ...old, file: "2027-03.pdf" }], []);
    const files = { documents: [march, april], unreadable: [] };
    expect(plan(payslips, files)).toEqual({
      copies: [
        { key: "2027-03", from: march.path, name: "2027-03-2.pdf" },
        { key: "2027-04", from: april.path, name: "2027-04.pdf" },
      ],
      replacements: [],
      notes: [],
    });
    // A corrected version replaces its own, not the other employer's.
    const both = read(
      [
        { ...old, file: "2027-03.pdf" },
        { ...march, file: "2027-03-2.pdf" },
      ],
      [],
    );
    const corrected = { ...march, hash: "corrected" };
    expect(plan(both.payslips, { documents: [corrected], unreadable: [] })).toMatchObject({
      copies: [],
      replacements: [{ key: "2027-03-2", name: "2027-03-2.pdf" }],
    });
  });

  test("shows either one in the window", () => {
    const load = (model: Model, documents: ReadonlyArray<Document>) =>
      State.loaded(model, { documents, unreadable: [], folder: "/tmp", error: null });
    const spain = simpleSpanish("Abril 2027");
    const model = load(load(initial, move), [...move, spain]);
    expect(model).toMatchObject({ month: "2027-04-2", compareWith: "2027-04" });
    expect(State.controlled(model, 1, { type: "show", month: "2027-03-2" })).toMatchObject({
      month: "2027-03-2",
      // The new job's first payslip has none before it.
      compareWith: "2027-03",
      controlError: null,
    });
    expect(State.stepMonth(State.select(model, "2027-03"), 1).month).toBe("2027-03-2");
  });
});

describe("the forecast after a change of job", () => {
  const OLD = "Vecchia SPA P.IVA 01234567890";
  const NEW = "Nuova SRL P.IVA 09876543210";
  const month = (name: string, employer: string, taxable?: string) => {
    const document = zucchetti({
      month: name,
      hash: `${name} ${employer}`,
      employer,
      lines: [pay("2.000,00"), irpef("300,00")],
      net: "1.700,00",
    });
    return taxable === undefined
      ? document
      : { ...document, text: `${document.text}\nImp. IRPEF\n${taxable}` };
  };
  const settled = (...documents: ReadonlyArray<ReturnType<typeof month>>) => {
    const { payslips } = read(documents, []);
    const profile = {
      country: "it",
      ral: 28_000,
      salaries: 14,
      fund: NO_FUND,
      place: null,
    } as const;
    const [december] = forecast(payslips, profile, 1);
    if (december === undefined) throw new Error("no forecast");
    return { december: total(december, "yearEnd"), taxable: december.taxable };
  };

  test("counts only what the new employer paid", () => {
    const alone = settled(month("Novembre 2026", NEW, "2.000,00"));
    expect(settled(month("Agosto 2026", OLD, "16.000,00"), month("Novembre 2026", NEW, "2.000,00")))
      // The old job's 300 of tax are not the new employer's to give back.
      .toEqual(alone);
  });

  test("leaves the old job's surtaxes to its last payslip", () => {
    const place = placeById("MILANO;MI") ?? null;
    const { payslips } = read(
      [month("Dicembre 2026", OLD, "24.000,00"), month("Gennaio 2027", NEW, "2.000,00")],
      [],
    );
    const profile = { country: "it", ral: 28_000, salaries: 14, fund: NO_FUND, place } as const;
    const local = forecast(payslips, profile, 12).map((slip) => 0 - total(slip, "local"));
    // From February to December, then January, when the new job's own begin.
    expect(local.slice(0, 11)).toEqual(Array(11).fill(0));
    expect(local[11]).toBeGreaterThan(0);
  });

  test("waits for the new job's salary", () => {
    const unknown = month("Settembre 2026", NEW);
    const starting = { ...unknown, text: unknown.text.replace(/TOTALE.*/, "") };
    const { payslips } = read([month("Agosto 2026", OLD), starting], []);
    expect(payslips.map((slip) => slip.ral)).toEqual([14_000, null]);
    expect(profileOf(payslips)).toBeUndefined();
    expect(profileOf(payslips.slice(0, 1))).toMatchObject({ ral: 14_000 });
  });

  test("counts both jobs when the new employer does", () => {
    const both = settled(
      month("Agosto 2026", OLD, "2.000,00"),
      month("Novembre 2026", NEW, "4.000,00"),
    );
    expect(both.taxable).toBeGreaterThan(4000);
    expect(both).toEqual(
      settled(month("Agosto 2026", NEW, "2.000,00"), month("Novembre 2026", NEW, "4.000,00")),
    );
  });
});

test("the forecast counts a settlement that was already paid", () => {
  const november = (settlement?: string) =>
    sap({
      month: "11/2026",
      lines: [],
      inps: "100,00",
      tax: "300,00",
      taxes: settlement === undefined ? "300,00" : "350,00",
      ...(settlement !== undefined && { settlement }),
      net: "0,00",
    });
  const profile = { country: "it", ral: 39_000, salaries: 13, fund: NO_FUND, place: null } as const;
  const december = (document: ReturnType<typeof november>) => {
    const { payslips } = read([document], []);
    const [slip] = forecast(payslips, profile, 1);
    return slip === undefined ? 0 : total(slip, "yearEnd");
  };
  expect(december(november("50,00")) - december(november())).toBeCloseTo(50);
});

test("pays the 13th salary in December when it's the only extra one", () => {
  const { payslips } = read(
    [
      sap({
        month: "12/2026",
        lines: [],
        inps: "0,00",
        tax: "0,00",
        taxes: "0,00",
        net: "0,00",
      }),
    ],
    [],
  );
  const profile = profileOf(payslips);
  expect(profile).toMatchObject({ ral: 13_000, salaries: 13 });
  if (profile?.country !== "it") throw new Error("no Italian forecast");
  expect(paydays(profile)).toEqual({ month: 1000, december: 1000 });
  expect(paydays({ ral: 42_000, salaries: 14 })).toEqual({ month: 3500, december: 0 });
  const months = forecast(payslips, profile);
  expect(months.map((slip) => total(slip, "pay"))).toEqual([...Array(11).fill(1000), 2000]);
  const december = months[11];
  if (december === undefined) throw new Error("no December");
  expect(brief(december).added.slice(0, 2)).toMatchObject([
    { name: "Stipendio", amount: 1000 },
    { name: "13ª", amount: 1000 },
  ]);
});

test("the chart shows what is taken even when more is paid out", () => {
  const [slip] = read([simple("Agosto 2026")], []).payslips;
  if (slip === undefined) throw new Error("not a payslip");
  const item = { code: "", label: "", page: 0, y: 0 };
  const last = {
    ...slip,
    items: [
      ...slip.items,
      { ...item, category: "tfr", amount: 1000 },
      { ...item, category: "bonus", amount: -70 },
    ],
  } as const;
  const rest = stackOf([last]).find(({ name }) => name === "Restituzioni, altro");
  if (rest === undefined) throw new Error("missing from the chart");
  expect(takenBy(last, rest)).toBe(70);
});

test("never guesses which employer's payslip a PDF replaces", () => {
  const { payslips } = read(
    [
      simple("Novembre 2026", "a", "a.pdf", "Vecchia SPA P.IVA 01234567890"),
      simple("Novembre 2026", "b", "b.pdf", "Nuova SRL P.IVA 09876543210"),
    ],
    [],
  );
  expect(payslips).toHaveLength(2);
  const unnamed = simple("Novembre 2026", "c", "c.pdf");
  const { copies, notes, replacements } = plan(payslips, { documents: [unnamed], unreadable: [] });
  expect([copies, replacements]).toEqual([[], []]);
  expect(notes).toMatchObject([{ ok: false }]);
  // It doesn't get in the way of the others.
  const fixed = simple("Novembre 2026", "d", "d.pdf", "Vecchia SPA P.IVA 01234567890");
  const third = simple("Novembre 2026", "e", "e.pdf", "Terza SRL P.IVA 11111111111");
  expect(plan(payslips, { documents: [unnamed, fixed, third], unreadable: [] })).toMatchObject({
    replacements: [{ from: "/tmp/d.pdf", name: "a.pdf" }],
    copies: [{ from: "/tmp/e.pdf" }],
  });
  // The very same PDF is still recognised.
  const same = plan(payslips, { documents: [{ ...unnamed, hash: "b" }], unreadable: [] });
  expect(same.notes).toMatchObject([{ ok: true }]);
});

test("doesn't take a refund from the tax return for an expense", () => {
  const refund = { code: "Z1", label: "", amount: "", at: "pay" } as const;
  const slip = slipOf(
    zucchetti({
      month: "Agosto 2027",
      lines: [
        pay("1.000,00"),
        irpef("200,00"),
        { ...refund, code: "F00880", label: "Rimborsi da 730", amount: "50,00" },
        { ...refund, code: "000070", label: "Rimborso spese", amount: "30,00" },
      ],
      net: "880,00",
    }),
  );
  expect(slip.items.map(({ category }) => category)).toEqual([
    "pay",
    "irpef",
    "tax730",
    "expenses",
  ]);
});

describe("the salary, when the PDF's text has it apart from its header", () => {
  const table = (header: string, amount: string, y = 88) => [
    { page: 0, y: 100, tokens: [{ text: header, x0: 100, x1: 160 }] },
    {
      page: 0,
      y,
      tokens: [
        { text: "9.999,00", x0: 20, x1: 60 },
        { text: "9.999,00000", x0: 20, x1: 60 },
        { text: amount, x0: 110, x1: 158 },
      ],
    },
  ];
  const ralOf = (document: Document, rows: Document["rows"], after = "") => {
    const text = document.text.replace(/(TOTALE|RETR\. DI FATTO) .*/, `$1${after}`);
    const { payslips } = State.loaded(initial, {
      documents: [{ ...document, text, rows: [...document.rows, ...rows] }],
      unreadable: [],
      folder: "/tmp",
      error: null,
    });
    return payslips.map((slip) => slip.ral);
  };
  const old = teamsystem({ month: "Dicembre 2020", lines: [pay("1.000,00")], net: "1.000,00" });

  test("is the amount under it", () => {
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00000"))).toEqual([28_000]);
    expect(ralOf(old, table("RETR. DI FATTO", "2.000,00"))).toEqual([28_000]);
  });

  test("isn't one that is somewhere else", () => {
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00000", 60))).toEqual([null]);
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00000", 112))).toEqual([null]);
    // It has five decimals, unlike the others in the table.
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00"))).toEqual([null]);
  });

  test("isn't the one the next line of the text starts with", () => {
    const next = "\n9.999,00000 2.000,00000";
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00000"), next)).toEqual([28_000]);
    expect(ralOf(simple("Dicembre 2026"), table("TOTALE", "2.000,00"), next)).toEqual([null]);
    expect(ralOf(old, table("RETR. DI FATTO", "2.000,00"), "\n9.999,00 2.000,00")).toEqual([
      28_000,
    ]);
  });
});
