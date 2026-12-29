import { expect, test } from "bun:test";
import { read } from "../src/domain/Analysis.ts";
import { arrived, glance } from "../src/domain/News.ts";
import { irpef, pay, simple, zucchetti } from "./fixtures.ts";

const raise = zucchetti({
  month: "Dicembre 2026",
  lines: [pay("1.100,00"), irpef("200,00")],
  net: "900,00",
});
const { payslips } = read([simple("Novembre 2026"), raise], []);

test("sums up the latest payslip for the widget", () => {
  expect(glance(payslips)).toEqual({
    month: "Dicembre 2026",
    net: "900,00 €",
    change: { text: "+100,00 € su novembre", up: true },
    bars: [
      { month: "2026-11", net: 800 },
      { month: "2026-12", net: 900 },
    ],
  });
  expect(glance(payslips.slice(0, 1))?.change).toBeNull();
  expect(glance([])).toBeNull();
});

test("adds up a month's payslips in one bar, for the last 12 months", () => {
  const two = read(
    [
      ...Array.from({ length: 12 }, (_, i) =>
        simple(
          `${["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"][i]} 2025`,
        ),
      ),
      simple("Gennaio 2026", "a", "a.pdf", "Azienda 01234567890 ACME SRL"),
      simple("Gennaio 2026", "b", "b.pdf", "Azienda 09876543210 ALTRA SRL"),
    ],
    [],
  ).payslips;
  const bars = glance(two)?.bars ?? [];
  expect(bars).toHaveLength(12);
  expect(bars[0]?.month).toBe("2025-02");
  expect(bars.at(-1)?.month).toBe("2026-01");
  expect(bars.at(-1)?.net).toBe(two.filter((slip) => slip.year === 2026).length * 800);
});

test("notifies about each new payslip, or about many at once", () => {
  expect(arrived(payslips, payslips.slice(-1))).toEqual([
    {
      id: "new-Dicembre 2026",
      title: "Busta paga di dicembre 2026",
      body: "Netto 900,00 €. +100,00 € su novembre.",
      about: { hash: "Dicembre 2026", month: "2026-12", country: "it", employer: null },
    },
  ]);
  const many = read(
    ["Marzo", "Aprile", "Maggio", "Giugno"].map((month) => simple(`${month} 2026`)),
    [],
  ).payslips;
  expect(arrived(many, many)).toMatchObject([
    {
      title: "4 nuove buste paga",
      body: "Da marzo 2026 a giugno 2026.",
      about: { hash: "Giugno 2026" },
    },
  ]);
  expect(arrived(payslips, [])).toEqual([]);
});
