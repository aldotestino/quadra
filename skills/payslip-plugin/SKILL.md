---
name: payslip-plugin
description: Builds a plugin that teaches the Quadra app to read an employer's or payroll provider's payslips. Use when the app refuses a payslip ("non è una busta paga che l'app sa leggere senza un plugin"), or an installed plugin stops reading one.
---

# Payslip plugin

A plugin is one JavaScript file that turns a PDF's words and their positions into a payslip. Everything else in the app (charts, comparisons, forecast) works from what it returns, so a figure that is wrong here is wrong everywhere.

The person needs the Quadra app. It was called Buste Paga up to version 1.3.0, with a `buste-paga` command. Its command is `quadra`. When that isn't on the `PATH`, on a Mac it is `"/Applications/Quadra.app/Contents/Helpers/quadra"`. On Windows it is `quadra.exe` in `Programs\Quadra\bin` of the person's local app data folder, or in `Programs\Buste Paga\bin` for an app that was first installed with that name: in PowerShell, `& "$env:LOCALAPPDATA\Programs\Quadra\bin\quadra.exe"`. If `quadra plugin --help` fails, the app has to be updated first.

The plugin that comes out of this is the person's own, under the license they choose: Quadra's license doesn't cover it.

## Steps

### 1. Gather the payslips

Tell the person that you'll read their payslips, so what is in them reaches your provider, and ask where the PDFs are. Ask for every one they have in this layout: the unusual months are the ones that break a plugin. The first and last of a job, December, one with a 13th or 14th salary, one with a tax settlement or a 730.

The app's repository may already have a plugin for it, in [`plugins`](https://github.com/aldotestino/quadra/tree/main/plugins): try those first, with `quadra plugin test`. If you aren't in that repository, download them:

```bash
for name in tim sap; do
  curl -fsSLO "https://raw.githubusercontent.com/aldotestino/quadra/main/plugins/$name.js"
done
```

Done when you have the paths and the person's go-ahead, and know the country. Only Italian and Spanish payslips work: for another country, stop and say so.

### 2. Learn the layout

```bash
quadra plugin rows payslip.pdf
```

prints every row as `p<page> y<height>`, then `[x0–x1] text` for each token. Look at the PDF itself too, if you can. Compare at least two months, to tell what is fixed from what changes.

Done when you can point at the row or column of each of these, or say that the payslip doesn't have it: a text that only this layout has, the month, the employer's tax number, the lines, the column for pay and the one for deductions, the net, the monthly or yearly gross salary, the holidays left.

### 3. Write the plugin

Write `<layout>.js` in a folder of your own, following [the format](#the-format). [`tim.js`](https://github.com/aldotestino/quadra/blob/main/plugins/tim.js) is a complete one: start from its helpers. When contributions and taxes are in boxes instead of lines, look at [`sap.js`](https://github.com/aldotestino/quadra/blob/main/plugins/sap.js) too.

Keep the person out of it: no names, tax numbers or amounts of theirs, so that a colleague can use the same file.

### 4. Try it until it's right

```bash
quadra plugin test layout.js payslip1.pdf payslip2.pdf   # a table, then what is wrong
quadra plugin test layout.js payslip1.pdf --json         # every line
quadra plugin test layout.js                             # the person's whole folder
```

The first two are for this layout's PDFs. The last one shows whether the plugin takes payslips that aren't its own.

Done when all of these are true:

- Every PDF of this layout is `✓ letta`: its lines add up to the printed net to the cent, and each has a category.
- No other PDF is taken. `la legge già l'app, senza plugin` means that `matches` is too broad.
- In `--json`, for the plainest month and the oddest one, each line has the amount and the sign that the PDF shows.

Fix a difference by finding the line that explains it. An invented line that makes up for it, or a net worked out from the lines, turns off the only check there is.

### 5. Have the person check what adding up can't

The net can be right while these are wrong. Show, for the latest payslip, and ask whether each matches what they know:

- the yearly gross salary (RAL), and how many salaries it's made of
- the holidays left, in hours
- the employer's name
- the lines whose category you chose yourself

Done when the person has confirmed them, or you return `null` for the ones that nobody can confirm. A missing figure is shown as missing. A wrong one goes into the forecast.

### 6. Install it

```bash
quadra plugin add layout.js payslip1.pdf payslip2.pdf    # tries it on these, then installs it
quadra add payslip1.pdf payslip2.pdf                     # copies the payslips into the app
quadra list
```

An open window updates by itself. Done when `quadra list` has every month and no `⚠︎` about them. Tell the person where the plugin is, and that the app's settings can turn it off or remove it.

## The format

```ts
export default {
  format: 1,
  country: "it" | "es",
  matches(document): boolean, // whether it's this layout
  read(document): Reading,    // throw an Error that says what is missing
};

interface Document {
  text: string; // the whole PDF, with line breaks
  pages: { width: number; height: number }[];
  // From the top of the first page to the bottom of the last.
  rows: { page: number; y: number; tokens: { text: string; x0: number; x1: number }[] }[];
}

interface Reading {
  year: number;
  month: number; // 1 to 12
  employer: { id: string; name: string | null } | null;
  lines: Line[];
  net: number | null; // as printed
  // The rest can be left out, or null when the payslip doesn't say it.
  ral?: number | null; // yearly gross salary
  salaries?: number | null; // how many it's made of, in Italy: 12, 13, 14
  yearlyBonus?: number | null; // part of `ral` paid once a year, on top of the salaries
  leave?: number | null; // holidays left, in hours: 8 for each day
  taxable?: number | null; // income subject to IRPEF since January
  taxRate?: number | null; // Spain: the IRPF percentage, when there's a single one
  ended?: boolean; // the job ended with this payslip
  fund?: Fund | null; // the pension fund, and the percentages that go to it
}

interface Line {
  code?: string;
  label: string;
  amount: number; // euros, negative when it lowers the net
  category?: Category;
  page: number; // `page` and `y` of its row: the app highlights it in the PDF
  y: number;
}

interface Fund {
  name: string | null;
  rate: number | null; // what the employee pays
  employerRate: number | null;
  tfrRate: number | null;
}
```

It runs alone: standard JavaScript, with no imports, files, network or timers, and a second for each PDF. Anything thrown shows up in `plugin test`.

### Reading rows

- `y` and `x` are PDF points, from the bottom left. A token is a run of close characters, so it can be several words.
- Amounts line up on the right: tell columns apart by `x1`.
- Commas can get lost, and `1.234,56` becomes `1234 56`. Drop everything that isn't a digit and divide by 100. The minus can be at the end.
- Leave out amounts that are for information only, such as a taxable base, a quantity or a rate.
- `matches` runs on every PDF that the person has. Use a text that the layout always has and others don't: not the person's name, nor a word like "cedolino".

### Lines

- `label` is how the app compares a line between months. Take out what changes, such as dates, hours and rates.
- Keep the payslip's own words in the rest of `label`. The forecast tells some lines apart by them, whatever their category: a tax on the TFR has to say `TFR`, the extra 1% to INPS has to say `IVS agg`, the advance on the municipal surtax starts with `Acconto addiz`, and a 13th or 14th salary says `13ma` or `14ma`. Change a label to that when the payslip words it differently.
- `employer.id` tells employers apart, so it has to be the same every month: the company's tax number, not the person's.

### Categories

Leave `category` out first: the app knows the usual Italian and Spanish words, and `plugin test` lists the lines that it doesn't, as `voce senza categoria`. Set it for those, and where the app gets one wrong.

| Category       | What it is                                                                    |
| -------------- | ----------------------------------------------------------------------------- |
| `pay`          | Salary, extra salaries, absences, advances and their recoveries               |
| `holiday`      | Public holidays paid apart                                                    |
| `expenses`     | Refunds and meal vouchers, which aren't taxed                                 |
| `tfr`          | The TFR paid to the person                                                    |
| `bonus`        | Fiscal bonuses, such as L.207/24                                              |
| `social`       | INPS and other contributions, or Seguridad Social                             |
| `fund`         | What the person pays to a pension fund                                        |
| `irpef`        | The month's income tax, IRPF included                                         |
| `yearEnd`      | The settlement of the year's income tax                                       |
| `local`        | Regional and municipal surtaxes                                               |
| `tax730`       | What comes from the tax return                                                |
| `recovery`     | Penalties, what the company takes back, debts moved between months            |
| `memoEmployer` | What the employer pays to the pension fund. Positive, and not part of the net |
| `memoTfr`      | The TFR that goes to the pension fund. Positive, and not part of the net      |
| `other`        | None of these                                                                 |
