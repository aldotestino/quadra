import { describe, expect, test } from "bun:test";
import { netOf, read } from "../src/domain/Analysis.ts";
import { csv, lineRows, payslipRows, type Table } from "../src/domain/Export.ts";
import { type Payslip, sum } from "../src/domain/Payslip.ts";
import { simple, simpleSpanish } from "./fixtures.ts";

const [italian, spanish] = read(
  [
    simple("Novembre 2026", "it", "2026-11.pdf", "01234567890 \nVecchia S.P.A."),
    simpleSpanish("Diciembre 2026"),
  ],
  [],
).payslips as [Payslip, Payslip];

/** The same payslip, with what the employer gives to a pension fund. */
const funded: Payslip = {
  ...italian,
  fund: { name: "Cometa", rate: 1, employerRate: null, tfrRate: null },
  items: [
    ...italian.items,
    { code: "Z1", label: "Quota azienda", category: "memoEmployer", amount: 15, page: 0, y: 0 },
  ],
};

describe("payslips as tables", () => {
  test("have a row for each line, with the same groups in every country", () => {
    const employer = italian.employer?.name ?? "";
    expect(employer).not.toBe("");
    const common = "Stipendio, con le mensilità extra";
    const first = ["2026", "11", "Italia", employer, "2026-11.pdf"];
    const second = ["2026", "12", "Spagna", "", "nomina.pdf"];
    expect(lineRows([italian, spanish])).toEqual([
      [
        "Anno",
        "Mese",
        "Paese",
        "Datore di lavoro",
        "File",
        "Gruppo",
        "Codice",
        "Voce",
        "Importo",
        "Nel netto",
      ],
      [...first, common, "Z00020", "Retribuzione Ordinaria", 1000, "sì"],
      [...first, "IRPEF", "F03020", "Ritenute IRPEF", -200, "sì"],
      [...second, common, "7", "Salario Base", 1000, "sì"],
      [...second, common, "7", "Paga Extra 1", 100, "sì"],
      [...second, "IRPEF", "", "Tributación IRPF", -200, "sì"],
    ]);
    // One country's payslips keep its own names.
    expect(lineRows([italian])[1]?.[5]).toBe("Stipendio, con 13ª e 14ª");
    expect(lineRows([spanish]).at(-1)?.[5]).toBe("IRPF");
  });

  test("tell two payslips of a month apart, even from employers with the same name", () => {
    const other = { ...italian, key: "2026-11-2", file: "2026-11-2.pdf" };
    const starts = (table: Table) => new Set(table.slice(1).map((row) => row.slice(0, 5).join()));
    expect(starts(lineRows([italian, other])).size).toBe(2);
    expect(starts(payslipRows([italian, other])).size).toBe(2);
  });

  test("tell apart what isn't in the net", () => {
    const rows = lineRows([funded]);
    expect(rows.at(-1)).toEqual([
      "2026",
      "11",
      "Italia",
      italian.employer?.name ?? "",
      "2026-11.pdf",
      "Cometa dall'azienda",
      "Z1",
      "Quota azienda",
      15,
      "no",
    ]);
    // The rest adds up to the net.
    const inNet = rows.slice(1).filter((row) => row.at(-1) === "sì");
    expect(sum(inNet.map((row) => row[8] as number))).toBe(netOf(funded));
  });

  test("have a row for each payslip, with only the groups that some of them have", () => {
    const [names, ...rows] = payslipRows([italian, spanish]);
    const employer = italian.employer?.name ?? "";
    expect(names).toEqual([
      "Anno",
      "Mese",
      "Paese",
      "Datore di lavoro",
      "File",
      "Stipendio, con le mensilità extra",
      "IRPEF",
      "Netto",
      "RAL",
      "Ore di ferie residue",
      "Le voci tornano",
    ]);
    expect(rows).toEqual([
      ["2026", "11", "Italia", employer, "2026-11.pdf", 1000, -200, 800, 14_000, null, "sì"],
      ["2026", "12", "Spagna", "", "nomina.pdf", 1100, -200, 900, 13_200, null, "sì"],
    ]);
    // What goes to a fund comes after the net, which it isn't part of.
    const [withFund, row] = payslipRows([{ ...funded, reconciles: false, leave: 12.5 }]);
    expect(withFund?.slice(-5)).toEqual([
      "Netto",
      "Cometa dall'azienda",
      "RAL",
      "Ore di ferie residue",
      "Le voci tornano",
    ]);
    expect(row?.slice(-5)).toEqual([800, 15, 14_000, 12.5, "no"]);
  });
});

describe("CSV", () => {
  const table: Table = [
    ["Voce", "Importo"],
    ["Stipendio, base", 1234.5],
    ['Detta "extra"', -0.4],
    ["a;b", null],
    // What a spreadsheet would run.
    ["=SUM(A1)", 0],
    ["-Dietas", 1],
    ["@voce", 1],
  ];

  test("is what a spreadsheet set to Italian reads", () => {
    expect(csv(table).split("\n")).toEqual([
      "Voce;Importo",
      '"Stipendio, base";1234,50',
      '"Detta ""extra""";-0,40',
      '"a;b";',
      "'=SUM(A1);0,00",
      "'-Dietas;1,00",
      "'@voce;1,00",
    ]);
  });

  test("or one set to English", () => {
    expect(csv(table, true).split("\n").slice(0, 4)).toEqual([
      "Voce,Importo",
      '"Stipendio, base",1234.50',
      '"Detta ""extra""",-0.40',
      '"a;b",',
    ]);
  });
});
