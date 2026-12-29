import { expect, test } from "bun:test";
import { read } from "../src/domain/Analysis.ts";
import { withHidden } from "../src/domain/Format.ts";
import { arrived, glance, overview } from "../src/domain/News.ts";
import { irpef, pay, simple, zucchetti } from "./fixtures.ts";

const raise = zucchetti({
  month: "Dicembre 2026",
  lines: [pay("1.100,00"), irpef("200,00")],
  net: "900,00",
});
const { payslips } = read([simple("Novembre 2026"), raise], []);

test("sums up the payslips for the widgets", () => {
  expect(glance(payslips)).toEqual({
    month: "Dicembre 2026",
    net: "900,00 €",
    change: { text: "+100,00 € su novembre", up: true },
    bars: [
      { month: "2026-11", net: 800 },
      { month: "2026-12", net: 900 },
    ],
    year: { title: "Netto del 2026", net: "1.700,00 €", note: "in 2 mesi", up: null },
    next: {
      title: "Previsto: gennaio 2027",
      net: "1.134 €",
      note: "+234 € su dicembre",
      up: true,
    },
  });
  expect(glance(payslips.slice(0, 1))?.change).toBeNull();
  expect(glance([])).toBeNull();
});

test("gives the overview's figures, with what needs a look", () => {
  const all = read([simple("Dicembre 2025"), simple("Novembre 2026"), raise], ["rotto.pdf"]);
  const found = overview(all);
  expect(found.latest).toEqual({
    month: "2026-12",
    title: "Dicembre 2026",
    net: 900,
    change: 100,
    note: "+100,00 € su novembre",
  });
  // Without November 2025 there's nothing to compare the year with.
  expect(found.year).toEqual({
    year: 2026,
    months: 2,
    net: 1700,
    change: null,
    note: "in 2 mesi",
  });
  expect(found.next).toMatchObject({ month: "2027-01", title: "Gennaio 2027" });
  expect(found.history).toEqual([
    { month: "2025-12", net: 800 },
    { month: "2026-11", net: 800 },
    { month: "2026-12", net: 900 },
  ]);
  expect(found.problems).toEqual(all.problems);
  expect(found.toCheck).toBe(2);

  const year = overview(read([simple("Dicembre 2025"), raise], [])).year;
  expect(year).toMatchObject({ net: 900, change: 100, note: "+100,00 € su dicembre 2025" });
  expect(overview(read([], []))).toEqual({
    latest: null,
    year: null,
    next: null,
    history: [],
    toCheck: 0,
    problems: [],
  });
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

test("notifies without a figure while they are hidden", () => {
  // A notification is on screen for whoever is looking at it.
  const [news] = withHidden(true, () => arrived(payslips, payslips.slice(-1)));
  expect(news).toEqual({
    id: "new-Dicembre 2026",
    title: "Busta paga di dicembre 2026",
    body: "È arrivata.",
    about: { hash: "Dicembre 2026", month: "2026-12", country: "it", employer: null },
  });
  // What is worth a look is still said.
  const odd = payslips.map((slip) => ({ ...slip, reconciles: false }));
  expect(withHidden(true, () => arrived(odd, odd.slice(-1)))[0]?.body).toBe(
    "È arrivata. C'è qualcosa da controllare.",
  );
  expect(arrived(odd, odd.slice(-1))[0]?.body).toBe(
    "Netto 900,00 €. +100,00 € su novembre. C'è qualcosa da controllare.",
  );
  // The one about many never had any.
  const many = read(
    ["Marzo", "Aprile", "Maggio", "Giugno"].map((month) => simple(`${month} 2026`)),
    [],
  ).payslips;
  expect(withHidden(true, () => arrived(many, many))).toEqual(arrived(many, many));
});
