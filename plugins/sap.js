// SAP's "Libro unico del lavoro", which some companies use for their own payroll.
// `test/italy.test.ts` checks it against made-up ones.
//
// What makes this layout hard, and how it's dealt with:
// - the lines leave out contributions and taxes: they are in boxes below, with a row for the
//   month (M), one for the year (A) and one for the settlement (C);
// - the settlement's sign isn't printed, so it's worked out from the box's total;
// - an amount that doesn't fit what is known goes in without a category, so that someone
//   checks it;
// - a long amount touches the name of its row, and has to be taken apart.

/** Where the columns end, in PDF points. */
const INFO = 425;
const PAY = 490;
const SUBTOTAL = [440, 485];
const NET_TAX = [290, 340];
const TFR_TAX = [380, 425];
const TAXABLE = [0, 80];
const ROUNDING_BEFORE = [440, 485];
const ROUNDING = [485, 545];
const HOLIDAYS = 95;
/** What goes to a pension fund. No example had any of these: the edges are the names'. */
const FUND = { employee: [30, 100], employer: [100, 172], tfr: [172, 245] };
const SURTAXES = [
  ["Regionale, anno prima", [40, 80]],
  ["Regionale, anno in corso", [80, 132]],
  ["Comunale, anno prima", [132, 185]],
  ["Comunale, anno in corso", [185, 238]],
];

/** How many salaries a year has. Other contracts have 12 or 14: add them here. */
const SALARIES = [[/C\.C\.N\.L\.\s+Metalmeccanico/i, 13]];

const round = (n) => Math.round(n * 100) / 100;
const sum = (values) => round(values.reduce((a, b) => a + b, 0));
const lineOf = (row) => row.tokens.map((token) => token.text).join(" ");

/** The minus can be at the end. */
const isAmount = (text) => /^-?\d[\d.,\s]*-?$/.test(text);
/** Commas can get lost in a PDF, so this counts on there being 2 decimals. */
const toNumber = (text) => ((/^-|-$/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ""))) / 100;

const find = (text, pattern) => {
  const found = text.match(pattern)?.[1];
  return found === undefined ? null : toNumber(found);
};

/** The rows after the one that matches `name`, up to the one that matches `next`. */
const box = (rows, name, next) => {
  const start = rows.findIndex((row) => name.test(lineOf(row)));
  if (start < 0) return [];
  const below = rows.slice(start + 1);
  const end = below.findIndex((row) => next.test(lineOf(row)));
  return end < 0 ? below : below.slice(0, end);
};

/** The first amount that ends in a column. */
const cell = (rows, [from, to]) => {
  for (const { page, tokens, y } of rows) {
    for (const { text, x1 } of tokens) {
      // A long amount touches the name of its row.
      const printed = text.replace(/^[A-Z ]+(?=\d)/, "");
      if (x1 > from && x1 <= to && isAmount(printed)) return { page, y, amount: toNumber(printed) };
    }
  }
  return undefined;
};

/** The month's row, the year's or the settlement's. The box's name runs down beside them. */
const only = (rows, kind) =>
  rows.filter((row) => row.tokens[0]?.text.match(/^(?:[A-Z] )?([MAC])(?=\s|$)/)?.[1] === kind);

const capitalized = (name) =>
  name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (start) => start.toUpperCase())
    : name;

/** A person's tax number has letters, and a company's doesn't. */
const employerOf = (text) => {
  const id = text.match(/\b\d{11}\b/)?.[0];
  if (id === undefined) return null;
  const name = text.match(
    /^(?:\d+\s+)?(.+?)[\s.,]+(?:S\.?\s?[Pp]\.?\s?A|S\.?\s?[Rr]\.?\s?[Ll]|S\.?[Aa]\.?[Ss]|S\.?[Nn]\.?[Cc])\b/m,
  )?.[1];
  return { id, name: name === undefined ? null : capitalized(name) };
};

/** A line's name, without its code, its figures and the month it's about: the app compares
 * lines by name, so it has to be the same every month. */
const labelOf = (tokens, code) =>
  tokens
    .map(({ text }) => text)
    .filter(
      (text, i) =>
        i === 0 || !(isAmount(text) || /^[\d.,\s]*%$|ORE$|GG$|^\d\d\/\d\d$|^X( X)?$/.test(text)),
    )
    .join(" ")
    .slice(code.length)
    .replace(/\s+Residuo$/, "")
    .trim();

const linesOf = (rows) =>
  rows.flatMap((row) => {
    const code = lineOf(row).match(/^(\d[\dA-Z]{3})\s+/)?.[1];
    const last = row.tokens.at(-1);
    if (code === undefined || !isAmount(last.text) || last.x1 < INFO) return [];
    const amount = (last.x1 > PAY ? 1 : -1) * toNumber(last.text);
    // No category: the app knows these words.
    return [{ code, label: labelOf(row.tokens, code), amount, page: row.page, y: row.y }];
  });

/** Contributions, taxes and rounding. */
const boxLines = (rows) => {
  const contributions = box(rows, /Ctr IVS 1%/, /Prev\.Comp\.C\/Dip/);
  const funds = box(rows, /Prev\.Comp\.C\/Dip/, /Imp\. IRPEF/);
  const incomeTax = box(rows, /Imp\. IRPEF/, /Add\.Reg\.AP/);
  const surtaxes = box(rows, /Add\.Reg\.AP/, /^IBAN|ARR\.MESE PREC/);
  const rounding = box(rows, /ARR\.MESE PREC/, /^SPETT\./);

  const given = (category, label, found) =>
    found === undefined || found.amount === 0
      ? []
      : [{ ...found, label, ...(category !== undefined && { category }) }];
  const taken = (category, label, found) =>
    given(category, label, found && { ...found, amount: -found.amount });

  const taxes = [
    ...taken("irpef", "IRPEF netta", cell(only(incomeTax, "M"), NET_TAX)),
    ...taken("irpef", "IRPEF sul TFR", cell(only(funds, "M"), TFR_TAX)),
    ...SURTAXES.flatMap(([label, column]) =>
      taken("local", label, cell(only(surtaxes, "M"), column)),
    ),
  ];
  // The settlement's sign isn't clear, so it's what the box's total has on top of the rest.
  const total = cell(incomeTax, SUBTOTAL);
  const rest = total && {
    ...total,
    amount: round(total.amount + sum(taxes.map(({ amount }) => amount))),
  };
  const settled = cell(only(incomeTax, "C"), NET_TAX);
  const isSettlement =
    rest !== undefined &&
    settled !== undefined &&
    Math.abs(rest.amount) === Math.abs(settled.amount);

  // The month's share is the whole deduction, or something else is in there too.
  const paid = (column) => cell(only(funds, "M"), column);
  const held = cell(funds, SUBTOTAL);
  const isFund = held !== undefined && held.amount === paid(FUND.employee)?.amount;

  return [
    ...taken("social", "Contributi INPS", cell(contributions, SUBTOTAL)),
    ...(isFund
      ? taken("fund", "Previdenza complementare", held)
      : taken(undefined, "Trattenute fondi", held)),
    ...taxes,
    ...(isSettlement
      ? taken("yearEnd", "Conguaglio IRPEF", { ...rest, page: settled.page, y: settled.y })
      : taken(undefined, "Altre trattenute fiscali", rest)),
    ...given("memoEmployer", "Previdenza complementare, quota dell'azienda", paid(FUND.employer)),
    ...given("memoTfr", "TFR alla previdenza complementare", paid(FUND.tfr)),
    ...given("other", "Arrotondamento del mese prima", cell(rounding, ROUNDING_BEFORE)),
    ...given("other", "Arrotondamento del mese", cell(rounding, ROUNDING)),
  ];
};

const leaveOf = (rows) => {
  // Holidays are the first column after the names, in hours.
  const hours = box(rows, /^SPETT\./, /^M = Mensile/).flatMap(({ tokens }) => {
    const [name = "", merged] = tokens[0]?.text.split(/\s+(?=-?\d+,\d\d-?$)/) ?? [];
    const text = merged ?? tokens.slice(1).find(({ x1 }) => x1 < HOLIDAYS)?.text;
    return text !== undefined && isAmount(text) ? [{ name, value: toNumber(text) }] : [];
  });
  // An empty balance is zero, once there is something else in the column.
  return hours.length === 0 ? null : (hours.find(({ name }) => name === "Residuo")?.value ?? 0);
};

export default {
  format: 1,
  country: "it",

  matches: ({ text }) => /ARR\.MESE PREC/.test(text),

  read({ rows, text }) {
    const period = text.match(/PERIODO\s+(\d\d)\/(20\d\d)\b/);
    if (period === null) throw new Error("there's no month after PERIODO");
    const monthly = find(text, /RETRIBUZIONE MENSILE\s+([\d.]+,\d\d)/);
    const salaries = SALARIES.find(([contract]) => contract.test(text))?.[1] ?? null;
    return {
      year: Number(period[2]),
      month: Number(period[1]),
      employer: employerOf(text),
      lines: [...linesOf(rows), ...boxLines(rows)],
      net: find(text, /NETTO A PAGARE\s+([\d.]+,\d\d)/),
      ral: monthly === null || salaries === null ? null : round(monthly * salaries),
      salaries,
      leave: leaveOf(rows),
      taxable: cell(only(box(rows, /Imp\. IRPEF/, /Add\.Reg\.AP/), "A"), TAXABLE)?.amount ?? null,
    };
  },
};
