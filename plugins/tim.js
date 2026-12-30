// Payslips of the TIM group, such as Olivetti's. `test/italy.test.ts` checks it
// against made-up ones.
//
// What makes this layout hard, and how it's dealt with:
// - contributions and taxes are lines without a code, so the lines are taken from between
//   two headings instead of being recognised by their code;
// - pay and deductions are two columns, told apart by where an amount ends (`x1`);
// - some amounts are for information only, and end further left than the money;
// - what the employer gives to the pension fund is in a box of its own, not in the lines;
// - the employer's name is only in the logo, but there's a code for the company.

/** Where the columns end, in PDF points. */
const INFO = 400;
const PAY = 470;
const PAID = [440, 465];
const NET = [510, 530];
const TAKEN = [540, 560];
const FUND = [340, 376];
const RAISES = 525;
const HOLIDAYS = 180;
const TAXABLE = [100, 180];

/** The contract has 13 salaries, and the fixed part of the yearly bonus on top. */
const SALARIES = 13;
const YEARLY_BONUS = 1032.91;
const HOURS_A_DAY = 8;

/** By the code on the payslip. The id is the tax number, which is what a Certificazione Unica
 * has too: the app matches the two by it. */
const COMPANIES = { A200: { id: "02298700010", name: "Olivetti" } };
const MONTHS =
  "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split(
    " ",
  );

const round = (n) => Math.round(n * 100) / 100;
const sum = (values) => round(values.reduce((a, b) => a + b, 0));
const lineOf = (row) => row.tokens.map((token) => token.text).join(" ");

/** The minus can be at the end. */
const isAmount = (text) => /^-?\d[\d.,\s]*-?$/.test(text);
/** Commas can get lost in a PDF, so this counts on there being 2 decimals. */
const toNumber = (text) => ((/^-|-$/.test(text) ? -1 : 1) * Number(text.replace(/\D/g, ""))) / 100;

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
      if (x1 > from && x1 <= to && isAmount(text)) return { page, y, amount: toNumber(text) };
    }
  }
  return undefined;
};

const employerOf = (rows) => {
  const code = rows
    .flatMap(({ tokens }) => tokens)
    .map(({ text }) => text.match(/^\d{8} ([A-Z]\d{3}) [A-Z]{4} [A-Z]\d{3}$/)?.[1])
    .find(Boolean);
  return code === undefined ? null : (COMPANIES[code] ?? { id: `TIM ${code}`, name: null });
};

/** A line's name, without its code, its figures and the month it's about: the app compares
 * lines by name, so it has to be the same every month. */
const labelOf = (tokens, code) =>
  tokens
    .map(({ text }) => text)
    .filter((text, i) => i === 0 || !(isAmount(text) || /^[\d.,\s]*%$|^\d\d\/\d\d$/.test(text)))
    .join(" ")
    .slice(code.length)
    .trim();

const linesOf = (rows) =>
  rows.flatMap((row) => {
    const last = row.tokens.at(-1);
    if (row.tokens.length < 2 || !isAmount(last.text) || last.x1 < INFO) return [];
    const code = lineOf(row).match(/^[\dA-Z/][\dA-Z]{3}(?=\s)/)?.[0] ?? "";
    const amount = (last.x1 < PAY ? 1 : -1) * toNumber(last.text);
    // No category: the app knows these words.
    return [{ code, label: labelOf(row.tokens, code), amount, page: row.page, y: row.y }];
  });

/** What the employer gives to the pension fund. It isn't part of the net. */
const fundLines = (summary) => {
  const tfr = summary.findIndex((row) => /QUOTA TFR/.test(lineOf(row)));
  const end = summary.findIndex((row) => /QUOTA DEDUCIBILE/.test(lineOf(row)));
  if (tfr < 0 || end < tfr) return [];
  const given = (category, label, rows) => {
    const found = cell(rows, FUND);
    return found === undefined || found.amount === 0
      ? []
      : [{ ...found, category, label, amount: Math.abs(found.amount) }];
  };
  return [
    ...given(
      "memoEmployer",
      "Previdenza complementare, quota dell'azienda",
      summary.slice(tfr + 1, end),
    ),
    ...given("memoTfr", "TFR alla previdenza complementare", summary.slice(tfr, tfr + 1)),
  ];
};

/** The employer's share of the fee to join the fund: only for information, among the lines. */
const joiningFee = (lines) =>
  lines.flatMap(({ page, tokens, y }) => {
    const last = tokens.at(-1);
    if (!/Iscriz c Az\b/.test(lineOf({ tokens })) || !isAmount(last.text) || last.x1 >= INFO)
      return [];
    const code = lineOf({ tokens }).match(/^[\dA-Z/][\dA-Z]{3}(?=\s)/)?.[0] ?? "";
    const amount = Math.abs(toNumber(last.text));
    return [{ code, label: labelOf(tokens, code), category: "memoEmployer", amount, page, y }];
  });

const netOf = (rows, below) => {
  const printed = cell(below, NET);
  if (printed !== undefined) return printed.amount;
  // It's left empty when nothing is paid, because the month's debt goes to the next one.
  const totals = rows.filter((row) => lineOf(row).startsWith("CONTRIBUTI PREVID")).slice(0, 1);
  const paid = cell(totals, PAID);
  return paid !== undefined && paid.amount === cell(totals, TAKEN)?.amount ? 0 : null;
};

const salaryOf = (rows) => {
  const [row] = box(rows, /^MINIMO CONTINGENZA/, /^VOCE DESCRIZIONE/);
  // The last column is how many raises there are, not money.
  const parts = (row?.tokens ?? []).filter(({ text, x1 }) => isAmount(text) && x1 < RAISES);
  if (parts.length === 0) return null;
  return round(sum(parts.map(({ text }) => toNumber(text))) * SALARIES + YEARLY_BONUS);
};

/** Holidays are in days here, and the app wants hours. */
const leaveOf = (rows) => {
  const balances = box(rows, /^DETTAGLIO DETRAZIONI/, /^FESTIV\./);
  const days = (name) =>
    balances
      .filter((row) => row.tokens[0].text === name)
      .flatMap(({ tokens }) => tokens.filter(({ text, x1 }) => isAmount(text) && x1 < HOLIDAYS))
      .map(({ text }) => toNumber(text));
  // An empty balance is zero, once there was something to take.
  return days("DIRITTO").length === 0 ? null : round(sum(days("RESIDUO")) * HOURS_A_DAY);
};

export default {
  format: 1,
  country: "it",

  matches: ({ text }) => /TIM PER NOI/.test(text),

  read({ rows, text }) {
    const period = text.match(new RegExp(`(${MONTHS.join("|")})\\s+(20\\d\\d)`, "i"));
    if (period === null) throw new Error("there's no month");
    const lines = box(rows, /^VOCE DESCRIZIONE/, /^CONTRIBUTI PREVID/);
    const summary = box(rows, /^VOCE DESCRIZIONE/, /^RITENUTE FISCALI/);
    const ended = /\bCESSAZIONE \d/.test(text);
    const progress = rows.filter((row) => lineOf(row).startsWith("PROGRESSIVI ANNO"));
    return {
      year: Number(period[2]),
      month: MONTHS.indexOf(period[1].toLowerCase()) + 1,
      employer: employerOf(rows),
      lines: [...linesOf(lines), ...joiningFee(lines), ...fundLines(summary)],
      net: netOf(rows, summary.slice(lines.length)),
      ral: salaryOf(rows),
      salaries: SALARIES,
      yearlyBonus: YEARLY_BONUS,
      // What was left has been paid.
      leave: ended ? 0 : leaveOf(rows),
      taxable: cell(progress, TAXABLE)?.amount ?? null,
      // Otherwise the app looks for a line with the TFR.
      ...(ended && { ended }),
    };
  },
};
