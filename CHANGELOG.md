# quadra

## 1.5.0

### Minor Changes

- 5d8f1ac: The app reads the CU of a fee too, such as occasional work or a bank's bonus: the page of its year has the fee, the tax withheld and where it is declared, and the "730 di prova" counts the occasional ones. It also reads the copies of a CU that the Agenzia delle Entrate's site gives, which have the number of the filing at the top.
- cd2ebf8: The app reads the modello 730 that the tax office gives back as a PDF: put in the folder, it is beside the "730 di prova" of its year, line by line, with the lines where the two differ in red. Its deductible expenses and its credits are the estimate's, so nothing has to be typed. `quadra 730` and the MCP server's `estimate_tax_return` have the same, and `quadra add`, Raycast and the window copy it as `730-2026.pdf`.
- 5d8f1ac: A "730 di prova" on the page of a year: what the modello 730 of that income should come to, line by line, to check the real one. It starts from the CUs, or from the payslips when one isn't there, and has two fields for your own deductible expenses and tax credits. `quadra 730` and the MCP server's `estimate_tax_return` have the same. It is an estimate and can't be filed. It has the rules of the income of 2025 and 2026.
- 969438f: The "730 di prova" takes what you spent on health and works out its credit, and it works out a year with payslips of Italy and of Spain. It asks where you were resident for tax: resident in Italy, the pay of Spain is in the return too, less the tax paid there, and you can say the tax that is final and a conventional pay; resident in Spain, it says why there is no 730. `quadra 730` has `--medical`, `--resident`, `--foreign-tax` and `--conventional`, and the MCP server's `estimate_tax_return` has the same.

### Patch Changes

- 5d8f1ac: The app knows a CU that is on the form of the year before, which an employer gives when a job ends during the year: it reads it with that form's boxes and says that it is one. The "730 di prova" doesn't take the sum of the law 207/2024 as unpaid when such a form has no box for it.
- dfe085e: What you write in the card of a "730 di prova" is there the next time the app opens: what you spent on health, the credits, the deductible expenses, where you were resident for tax, the tax paid abroad and the conventional pay. Choosing another folder of payslips forgets it.

## 1.4.1

### Patch Changes

- b957449: Fixed, in what a Certificazione Unica is compared with:

  - The "ulteriore detrazione" of the law 207/2024 lowers the IRPEF withheld, as on the certificate. It was counted among the bonuses, so the IRPEF of a certificate that has it didn't agree.
  - Olivetti's certificates find their payslips, and the pension fund has the employer's share of the fee to join it. Both are in the `tim.js` plugin: install it again with `quadra plugin add tim.js`.

  The forecast no longer repeats every month the fee to join a pension fund, when the latest payslip has it.

- fba0baf: The `quadra` command no longer sends anything when Bun, which it has inside, crashes. Until now a crash of Bun sent its authors a trace of the error, also when the daily check, an AI assistant or Raycast ran the command.
- 38710f5: On Windows, the button above the PDF that opens it in another app no longer names Preview, which is the Mac's: it says "Apri con l'app predefinita".
- fba0baf: The `quadra` command no longer reads a `.env` or a `bunfig.toml` from the folder where it is started. It took its settings from them, and a `bunfig.toml` could name a script for it to run. An AI assistant starts the command in the folder of the project that is open, so update before opening one that you don't trust.

## 1.4.0

### Minor Changes

- f83c382: Buste Paga is now called Quadra, from "i conti quadrano": the figures add up. It has a new icon, a square Q that the net completes. The command is `quadra`. The payslips, the settings and the plugins stay where they are.

  On a Mac, the app takes its new name the first time that it opens after the update. AI assistants, links to the command and the Raycast extension go on working, and so do the `BUSTE_PAGA_DIR` and `BUSTE_PAGA_PLUGINS` variables, which are now `QUADRA_DIR` and `QUADRA_PLUGINS`.

### Patch Changes

- b86147f: Quadra is open source, under the AGPL, version 3. The app has its license inside, with the ones of everything it's made with, in its `licenses` folder.

## 1.3.0

### Minor Changes

- dbe0e95: The app reads the Certificazione Unica. A CU in the payslip folder, dropped on the window or added with `buste-paga add`, is on the page of the year of its income, beside the payslips of the same employer: the income, the IRPEF withheld, INPS's contributions, the pension fund, the TFR and the tax bonuses, each with what the certificate says, what the payslips add up to, and whether they agree. `buste-paga cu` and the MCP server have the same.

  The Deel sync brings the certificates that Deel lists, with the payslips, and a notification says when one comes. The Raycast extension has a "Certificazioni Uniche" command.

  Only Italy's certificate is read for now. Nothing about the person is kept from it.

- ac99fa8: Buste Paga is on Windows too, for Windows 10 and 11 on x64. The installer is beside the disk image in each release. It reads the same payslips and plugins, with the command line, the assistants, the daily check on Deel and its notifications. The widgets and the Raycast extension stay on the Mac.

### Patch Changes

- a5fa328: A month with two payslips is written once in the sidebar, with what they add up to, and each payslip is under it by its employer. Before, the second one had only the employer's name, like a month of its own, and the first one's was cut short. "Cosa è cambiato" gives a long employer's name the room it needs.

  While the figures are hidden, a notification about a new payslip says that it came, without its net.

  Fixed:

  - "Previsione" said "Infinity%" for a salary of zero, which a low "Costo per l'azienda" gives in Italy.
  - One payslip is "1 busta paga su 1 torna al centesimo".
  - `buste-paga open --with` no longer compares a payslip with itself.
  - Over the overview's chart, the first amount is "In tutto", and it is what the amounts beside it add up to. It was "Lordo", the gross pay, which leaves out bonuses, refunds and TFR that the net has.

- ba73c6c: Fixed:

  - One hour of holiday left is "1 ora", and eight are "circa 1 giorno".
  - Going to "Panoramica", "Previsione" or "Voci" from a month far down the sidebar brings the list back to its top, with all three in sight.
  - `buste-paga add` says "il file non c'è" for a file that isn't there. It said "non è un PDF leggibile".

## 1.2.1

### Patch Changes

- 93347e1: After an update the widgets show their figures again, and new ones can be added. macOS went on using the ones of the version before.

## 1.2.0

### Minor Changes

- 14f9d1d: "Da controllare" is only in "Panoramica", and no longer on top of every page. On the other pages the sidebar says how many things there are to check, beside "Panoramica".

  The list is shorter and does more. PDFs that were left out for the same reason share one line, with their names under it. A click on a line opens its payslip, or the folder with the PDFs. "Nascondi" puts the list away until the app is closed, and what comes later shows by itself.

- f66bdbb: "Voci" has a button, "Esporta CSV…", that saves every line of every payslip for a spreadsheet, as `buste-paga export --out` does.
- 97a3b69: On "Previsione", what can be changed is a list of settings with its results beside it. "Costo per l'azienda" is one of them now, for Italy too: type what the company spends in 12 months, and the salary and the net follow.

  The arrows change the numbers: `↑` and `↓` move the salary and the company's cost by 1.000 €, the net by 100 € and the pension fund's share by 1%, and with `⌥` by a tenth of that. Each field also has two small buttons that do the same.

- b8a6345: An eye at the bottom of the sidebar hides every figure, to show the app to someone or share the screen. Amounts, percentages and hours are written as `•••` on every page, charts keep their shapes without their scales, and a payslip's PDF isn't drawn. It lasts until the app is closed, and doesn't reach the widget, the notifications or the command line.
- 49670c4: "Voci" is a new page with every line of the payslips: what each one comes to in all of them, in how many payslips, and month by month. A field looks for a line by its name, its code or its kind, without capitals or accents. A click on a month opens that payslip's PDF on the line.

  `buste-paga open --view lines` and the MCP server's `show_in_app` open it too.

- e744944: A month with two payslips, such as after a change of job, is one column in every chart: the payslips are added up, so the month is as tall as what it really paid, and a line over time no longer dips between the two. Hovering the month tells each payslip's net, and a click opens the latest one.

  In the sidebar the month is written once, with each employer on its own row under it.

- 711a3b4: The app remembers two things the next time it opens: that the figures are hidden, and which things to check were put away with "Nascondi".

  The menu has "Voci" (⌘6) and "Nascondi o mostra gli importi" (⇧⌘H), under "Vista".

  The widget hides its figures while the app does, also when a payslip arrives while the app is closed.

- 97a3b69: A new design for the whole window. Pages are on one surface beside the sidebar, without a box around each part, in cooler neutrals where the net is the one strong color. "Panoramica" starts with the latest net, and the amounts above its main chart are the chart's legend: a click on one draws it alone. A payslip has arrows on top to go to the month before and after, and its year, which opens the year's page. The app, the disk image and the Raycast extension have a new icon to match.

  The months of the main chart and the year of "Totali per anno" are chosen in a menu, with the latest year first.

- 3d87cdd: "Previsione" has Italy's income tax for 2027: the 33% bracket ends at 55.000 € instead of 50.000 €, for that year only, as in the budget law for 2027. Whoever earns more pays up to 500 € less in the year, a twelfth each month. A payslip of 2027 is no longer said to be compared with 2026's rules.

  "Cosa tenere presente" says that the thresholds of the Italian contributions are still 2026's, and that Spain's contributions for 2027 come from a draft.

- 8671004: The Raycast extension follows the app's eye: while the app hides its figures, the menu, the two widgets and the two searches write dots too, and the chart keeps its shape without its amounts.

  `buste-paga hidden` says whether the app hides its figures.

- 8c0b1c1: "Quest'anno" is a second widget: the year's net so far, against the same months of the year before, and the net that the forecast expects next.

  There is an extension for Raycast, in the `raycast` folder. It looks for payslips and lines, adds PDFs, downloads from Deel, and has an icon for the menu bar. Of its two widgets, one has the latest net, the year's and the next one, and the other draws the net of the last 12 months.

  `buste-paga overview` prints those figures and `buste-paga lines` looks for a line in all the payslips. The MCP server has them as `get_overview` and `search_lines`. `add` and `sync` take `--json`, which says which months wait for a yes before their PDF is replaced, and `list --json` has each PDF's path.

- a11b18a: "Panoramica" also starts with the year's net so far, which opens the year's page, and with the net of the payslip that should come next, which opens "Previsione".

### Patch Changes

- 0df02a0: The sidebar scrolls to the month that is on screen, when the arrows, a chart or a notification go to one that was out of sight. The lines beside a PDF scroll to the one that a payslip is opened on from "Voci".
- 97a3b69: Text that is selected in a field can be seen, and the menu bar has "Composizione", with undo, cut, copy, paste and select all. The window's own buttons are no longer too close to its corner.
- ea76647: On "Voci" the list follows the line that `↑` and `↓` choose: it scrolls just enough to keep it in sight. Before, a line below the visible part was chosen without being seen.

## 1.1.0

### Minor Changes

- 8b92b58: The settings list the installed plugins, say how many payslips each one reads, turn them on and off, and move them to the Trash. A plugin that is off stays installed. The PDFs always stay in the folder. `buste-paga plugin list` says which ones are off.
- e909e60: The main chart of "Panoramica" can show shares instead of euros: "%" makes every month as tall as the others, so the part that is left as net is easy to follow. Above the chart are the changes of job, the raises and the pension fund's changes, each over its own month, and hovering a month tells the whole story.

  A click on a year in the sidebar now opens the year's page, and the arrow beside it shows and hides its months. The year's net is on the same row, so "Tutto l'anno" is gone.

## 1.0.0

### Major Changes

- a5ba5cb: The app reads Deel's payslips, Italian and Spanish, and plugins teach it all the others. **SAP's and the TIM group's payslips now need one**: until it's installed, the app lists them as payslips that it can't read. The PDFs stay where they are, and come back with the plugin.

  Both plugins are in this repository's `plugins` folder. For Olivetti's:

  ```bash
  gh api -H "Accept: application/vnd.github.raw" repos/aldotestino/buste-paga/contents/plugins/tim.js > tim.js
  buste-paga plugin add tim.js
  ```

  `sap.js` is the one for SAP's "Libro unico del lavoro".

  A plugin is a JavaScript file that an AI assistant can write from the PDFs: point it at `skills/payslip-plugin` in this repository. `buste-paga plugin test` tries one and says what doesn't add up, and `buste-paga plugin add` installs it. An open window reads the payslips again by itself. Plugins have no access to files or to the network.

### Minor Changes

- a893384: "Previsione" goes on with the fiscal bonuses that are being taken back in installments, and stops them after the last one, or when the job ends: 8 installments for L.21/2020 and 10 for L.207/24. It also says when they should end. Before, it left them out, so the net was too high until then, and "Cosa è cambiato" showed them as a difference every month.
- cf0a2f4: `buste-paga export` prints every line of every payslip as CSV, for a spreadsheet, and `--summary` has one row for each payslip instead. A year after the command keeps only that year. The amounts and the columns are written the way a spreadsheet set to Italian or Spanish reads them, or with `--english` the way one set to English does. `--out` writes a new file, which Excel opens with its accents.
- 8bd1e02: "Cosa è cambiato" also compares a payslip with the forecast. A new card shows the net and the lines that the earlier payslips said to expect, next to the real ones, and explains the differences when it can: a raise, a refund, the tax return, a fiscal bonus to give back. A difference that was already there the month before is said not to be new. When every line is within 5 €, it only says "Come previsto".

  It works from 2026 on, for a payslip that follows another one of the same employer.

- 4b1c500: A notification says when automatic sync finds a new payslip on Deel, with its net and how it changed. A click opens it. With "Sincronizzazione automatica" on, the check now also runs once a day while the app is closed, and says so when the login to Deel has expired. macOS asks once to allow notifications, and "Notifiche" in the settings, under Deel, turns them off.

  There is also a widget for the desktop, "Ultima busta paga", in two sizes: the latest net, the difference from the month before and the last months. It needs macOS 14.

- 3bd98c5: "Previsione" works backwards too. Type the net you'd like in "Netto al mese", and the RAL becomes the one that gives it. When comparing with the other country, "A parità di" can also keep today's net, and then the app finds the salary that it takes there. A new figure says how much of 1.000 € more of RAL is left as net in 12 months, and how much goes to the pension fund.
- 5ef959d: Each year has a page of its own, "Tutto l'anno", above its months in the sidebar. It shows the year's net, gross and taxes against the same months of the year before, the "Dal lordo al netto" diagram for all its payslips, what happened (a new job, one that ended, a raise, a change in the pension fund's share) and the months side by side. `↑` and `↓` move between the years, and `buste-paga open 2026-12 --view year` shows the year of a month.

  In a Spanish payslip's "In breve", "Contributi" is now "Contributi alla Seguridad Social", so that a year with both countries tells them apart.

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
