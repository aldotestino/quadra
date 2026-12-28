# buste-paga

## 0.7.1

### Patch Changes

- c17db7b: "In breve" names the debt of a payslip below zero. When a month ends below zero without a penalty big enough to explain it, what is missing shows as "Debito rimandato", with the amount printed on the payslip, instead of as "Penali e recuperi".

## 0.7.0

### Minor Changes

- 40b6c41: "Previsione" shows what the company spends in the 12 months, with its own contributions and, in Italy, the TFR. When comparing with the other country, "A parità di" chooses what stays the same: the salary, as before, or the company's cost, and then the app works out the salary.
- 78d15fc: Any Italian pension fund is read now, not only Fon.Te.: the app calls it by its name, such as Cometa or Fonchim, or "Fondo pensione" when the payslip doesn't name one it knows. "Previsione" takes the employer's share from the payslip instead of always using Fon.Te.'s 1.55%, works the shares out from the amounts when they aren't printed, and goes on with what the employer or the TFR gives to a fund by itself. The deductible limit doesn't apply to Mario Negri, which has none. Surtaxes of towns called like a fund, such as Fonte Nuova, are no longer taken for it, nor is an amount of 730,00 € for the tax return.

  `buste-paga fonte` is now `buste-paga fund`, and the old name still works. The MCP server's `get_fonte_status` is now `get_fund_status`. In their JSON, `fonteRate` is now `fund`, with the name and the shares, `fonteEmployer` and `fonteTfr` are `fundEmployer` and `fundTfr`, and the category `fonte` is `fund`. The `limit` and `over` of a year are null for a fund without a limit.

- ba1c84e: "Totali per anno" can split a year between its employers, such as after a change of job or a move from Italy to Spain: a column for each, with its country and months, and the total. `buste-paga years 2026` prints the same, and the MCP server's yearly totals have it too.
- 1de77cb: Payslips of the TIM group, such as Olivetti's, are read too. They only have a code for the company, which tells them apart from another employer's of the same month.

  Penalties, what the company takes back in installments and the debts that move from a payslip below zero to the next one are in a group of their own, "Penali e recuperi", so they don't change the salary or the taxes.

  A payslip in a layout that the app can't read is now refused, instead of counting as a month without pay.

  When only some payslips of an employer name the pension fund, the others take that name too. A new PDF no longer gets the name of a file in the folder that the app can't read, which stopped it from being added.

### Patch Changes

- 7cb7c10: The note about the Beckham law says when it starts: the first calendar year with more than 183 days in Spain, which can be the one after the move. It also says that there are six months to apply for it.

## 0.6.0

### Minor Changes

- 1467baf: "Previsione" works for Spanish payslips too: contributions, and IRPF in the ordinary regime or with the Beckham law, which the app recognises from the payslip.

  It follows the country of the latest payslip. Choosing the other country shows what the same salary would give there.

- e39cea2: A month can have a payslip from each employer, after a change of job or with two of them. Italian payslips in SAP's layout ("Libro unico del lavoro") work too.

  The last payslip of a job adds up: the TFR has a group of its own, and unused leave, the surtaxes settled at the end and the holiday balance are read. So are Fon.Te. in Teamsystem's payslips and the bonuses taken back in installments.

  The app says that it reads Italian and Spanish payslips when the folder is empty, and when it refuses a PDF.

## 0.5.0

### Minor Changes

- d92f1d8: Spanish payslips from Deel work too, on their own or in the same folder as Italian ones. Each kind keeps its own names, and what only Italian payslips have, such as Fon.Te., stays out of the Spanish ones. "Previsione" still follows only the Italian rules, so it's off when the latest payslip is Spanish.

## 0.4.0

### Minor Changes

- bc327ad: "In breve" sums a payslip up in a few lines, without the advances and recoveries that cancel out, and a diagram shows where the gross salary goes. "Previsione" estimates the next 12 payslips from the salary, the Fon.Te. rate and the town's surtaxes, and shows what changing them would do.
- 45cb444: Each figure has one place. The overview has a single main chart, with everything stacked or one amount as a line, and the Fon.Te. rate and holiday hours are beside their own charts. The comparison only explains what its chart can't show, and lists every line when asked.

## 0.3.0

### Minor Changes

- c1bfc6a: The menu bar has the app's commands with their shortcuts, and a panel about the app. "Cerca aggiornamenti…" looks for a newer version, installs it and restarts the app. It downloads with GitHub's command, `gh`, signed in to an account that can see this repository.

### Patch Changes

- bb43f83: The `buste-paga` command no longer makes the app's icon appear in the Dock.

## 0.2.0

### Minor Changes

- f798de0: The payslip folder is created when it's missing, and the settings can choose another one.
- f798de0: The overview follows the net and each tax over time, by month, by year or added up, with the total of the whole period. Pointing at a line marks the month with a dot. A month's groups have the overview's colors, and so does the line highlighted in the PDF.

## 0.1.0

### Minor Changes

- The first release: a native Mac app that reads your Italian payslips and explains why the net changes, with a command line, an MCP server for AI assistants, and import from Deel.
