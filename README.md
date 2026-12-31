<p align="center">
  <img src="site/icon.png" width="128" height="128" alt="" />
</p>

<h1 align="center">Quadra</h1>

<p align="center">
  <b>Your payslips, explained to the cent.</b><br />
  A native Mac and Windows app for Italian and Spanish payslips.
</p>

<p align="center">
  <a href="https://quadra.aldotestino.dev/">Website</a> ·
  <a href="https://github.com/aldotestino/quadra/releases/latest">Download</a> ·
  <a href="CHANGELOG.md">What's new</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/overview-dark.webp" />
  <img src="site/shots/overview-light.webp" alt="“Panoramica”: the latest net, and a chart of every month split into net, contributions, pension fund and taxes" />
</picture>

Drop a payslip's PDF on the window: it's copied into `~/Documents/payslips` as `YYYY-MM.pdf`,
and every chart updates. The app reads each line, shows where the money goes, says why this
month's net isn't last month's and works out the next twelve payslips. It creates that folder
if it's missing, and the settings can choose another one. Changes made to the folder
from outside show up too. Payslips stay on this computer: [Privacy](#privacy) says
when it goes online.

The app speaks Italian, so this page calls its pages and buttons by their own names, in
quotes. The payslips in the pictures are made up.

The name is from "i conti quadrano", what Italians say when the figures add up. Up to version
1.3.0 it was called Buste Paga: [From Buste Paga](#from-buste-paga) says what kept that name.

It's written with [Effect UI](https://ui.effect.website) and drawn by GPUI through
[effect-gpui](https://github.com/utopyin/effect-gpui).

This page describes the Mac app. [Windows](#windows) has what is different there.

## Contents

- **Use it:** [Install](#install) · [Windows](#windows) · [A tour](#a-tour) ·
  [What it reads](#what-it-reads) · [Certificazione Unica](#certificazione-unica) · [730 di prova](#730-di-prova) ·
  [Deel](#deel)
- **Outside the window:** [Widgets](#widgets) · [Raycast](#raycast) ·
  [Command line](#command-line) · [AI assistants](#ai-assistants)
- **Good to know:** [Privacy](#privacy) · [Where things are](#where-things-are)
- **Work on it:** [Development](#development) · [Every year](#every-year) · [Site](#site) ·
  [Releases](#releases) · [Contributing](CONTRIBUTING.md) · [License](#license)

## Install

Download the `.dmg` from the
[latest release](https://github.com/aldotestino/quadra/releases/latest), open it
and drag Quadra to Applications. It's for Macs with Apple silicon. Apple hasn't
checked the app, so macOS stops it the first time: open it once, then choose **Open
Anyway** in System Settings → Privacy & Security.

The `quadra` command is inside the app. To use it in a terminal:

```bash
mkdir -p ~/.local/bin
ln -s "/Applications/Quadra.app/Contents/Helpers/quadra" ~/.local/bin/quadra
```

Or build it all from here:

```bash
bun install
bun run install-app   # /Applications/Quadra.app and ~/.local/bin/quadra
```

Needs [Bun](https://bun.sh), Xcode, and Rust through `rustup`, which picks the version in
`native/rust-toolchain.toml`. The app is signed for this Mac only, so macOS asks
again for access to Documents after each install.

### Windows

For Windows 10, from version 1809, or 11, on x64. Download the `-setup.exe` from the
[latest release](https://github.com/aldotestino/quadra/releases/latest) and run it: it
installs the app for one person, without an administrator, and can add the `quadra`
command to the terminal. The installer isn't signed, so SmartScreen may stop it: choose
**More info**, then **Run anyway**.

What is different from the Mac:

- Shortcuts have `Ctrl` instead of `⌘`. There's no menu bar, so "Cerca aggiornamenti" is in
  the settings.
- There are no widgets, and no Raycast extension.
- Deel's command can't sign in with the browser on Windows yet. It needs a personal access
  token, in the `DEEL_TOKEN` variable of the person's account.
- Updates need GitHub's command too: `winget install GitHub.cli`, then `gh auth login`.
- The settings and the plugins are in `%LOCALAPPDATA%\Buste Paga`.
- PDFs are read by [PDFium](https://pdfium.googlesource.com/pdfium/), Chrome's reader,
  because Windows has none that gives the text (`native/src/pdf/pdfium.rs`).
- Task Scheduler runs the daily check (`native/src/windows/daily.rs`).

To build the installer, on Windows with Rust, Bun and
[Inno Setup 6](https://jrsoftware.org/isinfo.php), in Git's shell:

```bash
bun install
scripts/installer.sh
```

`scripts/installer-test.sh` then installs it, uses it and removes it. The "Windows installer"
workflow does all of this for each release, and for a pull request that changes how the
installer is made. Before merging something else that may break it, start it by hand:

```bash
gh workflow run windows-installer.yml --ref <branch>
```

### From Buste Paga

Up to version 1.3.0 the app was called Buste Paga, and its command `buste-paga`. "Cerca
aggiornamenti…" brings it to the new name, with its payslips, settings and plugins.

- On a Mac, the first time that the new version opens it becomes `Quadra.app`
  (`native/src/renamed.rs`). The same happens to an old app when the new one is dragged in
  beside it and opened: the old one goes to the Trash.
- Where it was there is a hidden link to it, so the assistants, the links and Raycast find the
  command as before. Leave it there. Who had `buste-paga` in `~/.local/bin` gets `quadra` too.
- On Windows the program, the shortcuts and the command have the new name, in the folder where
  the app was: `Programs\Buste Paga`. In the terminal `buste-paga` still works too.
- `BUSTE_PAGA_DIR` and `BUSTE_PAGA_PLUGINS` still work, when there is no `QUADRA_DIR` or
  `QUADRA_PLUGINS`.
- What nobody sees has the first name, so that nothing is lost: the app's ID, the folder of its
  settings and the daily check.
- This repository was `aldotestino/buste-paga`. GitHub brings its old links here, and up to version
  1.3.0 the app looks for updates through them: a new repository with that name would stop both.
  The site's old address, `aldotestino.github.io/buste-paga`, doesn't lead to the new one.

### Updates

"Cerca aggiornamenti…", in the Quadra menu, looks for a newer release. "Aggiorna e
riavvia" downloads its disk image, checks it, replaces the app and opens it again
(`native/src/update.rs`). The app only looks when asked, and has to be in Applications to
replace itself.

It needs [GitHub's command](https://cli.github.com), signed in to any GitHub account. The app
never sees the login:

```bash
brew install gh
gh auth login
```

macOS may ask again for access to Documents after an update. "Novità delle versioni", in
the "Aiuto" menu, opens the releases with what each one changed, which
[CHANGELOG.md](CHANGELOG.md) has too.

## A tour

The sidebar starts with the three pages about all the payslips: "Panoramica", "Previsione"
and "Voci". Under them is every year with its months. A month opens its payslip, which has
three pages of its own: "In breve", "Cosa è cambiato" and "PDF e voci". A year opens on one
page, and the arrow beside it shows and hides its months.

In a chart, a pointer over a month shows its figures, and a click opens its payslip.

### Panoramica

"Panoramica" has the latest payslip's net at its top, against the one before it. Beside it
are its gross and what was taken from it, the year's net so far, and the net of the payslip
that should come next, as "Previsione" works it out from the payslips. The last two open the
year's page and "Previsione". There is no next payslip after a job's last one.

The main chart, "Dove vanno i soldi", is in euros or, with "%", in shares of what each
payslip is made of. The amounts above it are its legend. A click on the net, the
contributions, a tax or "Tasse in tutto" draws it alone, month by month or as a total that
grows, and the first one, "In tutto", goes back to all of them. A menu chooses
the months: all of them, the last 12, or a year. Above the columns are the changes that the
year's page tells: a new job, a raise, the pension fund. A job that ends as another one
starts is one change, "Nuovo lavoro".

Under the chart:

- **The pension fund and its limit**, by the fund's name, such as "Fon.Te. e limite
  deducibile": what went to the fund in the latest year, without the TFR, against the limit
  that can be deducted. For Italian payslips. `quadra fund` has it month by month.
- **"Retribuzione annua lorda (RAL)"**: the yearly salary over time, which is a month's
  gross for as many months as the contract pays in a year.
- **"Ore di ferie residue"**: the holiday hours left, for payslips that print them.
- **"Totali per anno"**: every year's totals. A year with more than one employer can be
  split by employer, as [Two payslips in a month](#two-payslips-in-a-month) says.

#### What to check

The header of "Panoramica", and of a year's page, says how many payslips add up to the cent.
One that doesn't has a warning beside its month in the sidebar.

Above the net, "Panoramica" lists what needs a look, under "Da controllare": a payslip
whose lines don't add up to its net, a line the app doesn't know, a missing month, a PDF
that was left out. PDFs left out for the same reason share a line. A click on a line opens
its payslip, or the folder with the PDFs. A missing month has nothing to open. The sidebar
says how many lines there are, beside "Panoramica".

"Nascondi" puts the list away, also the next time the app opens, and "Mostra" brings it
back. What comes later shows by itself, without the rest, and so does what went away and
came back. The command line and the assistants always get every sentence.

### A payslip

A month opens on "Cosa è cambiato", or stays on the page that another payslip was open on.

"In breve" adds up a payslip's lines into a few, says what each one is, and draws
where the gross salary goes, in the diagram that a [year's page](#a-year) has for all its
payslips. Advances and their recoveries cancel out. Under the diagram is what went to the
pension fund outside the net: the employer's share and the TFR.

"Cosa è cambiato" says why the net isn't the one of the month before: each kind of line
with its effect on the net, and the reason in words when there is one to give, such as a
raise, the year's settlement of IRPEF or another share to the pension fund. "Confronta con"
moves to any other payslip, and "Un anno prima" to the same month of the year before.
"Mostra" has every line of the two payslips side by side.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/changes-dark.webp" />
  <img src="site/shots/changes-light.webp" alt="“Cosa è cambiato”: from April to May the net goes up, with each kind of line's effect and the reasons in words" />
</picture>

It also compares a payslip with what the ones before it said to expect, kind of line by
kind of line, and says why when it can. It takes a payslip from 2026 on, with the same
employer's one from the month before, both adding up to their net: older ones followed
rules that the app doesn't have. Differences under 5 € share a row. One that was already
there the month before is said not to be new.

"PDF e voci" has the payslip as it was printed and, beside it, its lines by kind, with the
ones that aren't part of the net named as such. A click on a line marks where it is on the
page. The bar above the PDF zooms, fits the page or its width, opens the PDF in the Mac's
app for PDFs ("Apri in Anteprima") and shows it in Finder. While the figures are hidden, the
PDF isn't drawn.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/pdf-dark.webp" />
  <img src="site/shots/pdf-light.webp" alt="“PDF e voci”: a payslip's lines by kind, beside its PDF" />
</picture>

### A year

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/year-dark.webp" />
  <img src="site/shots/year-light.webp" alt="A year on one page: its net, gross and taxes, a diagram from the gross to the net, and the start of its “730 di prova”" />
</picture>

A click on a year in the sidebar opens the year on one page: its net, gross and taxes and
an average month's net, the same diagram for all its payslips, its
[Certificazione Unica](#certificazione-unica) when the folder has it, what happened and the
months side by side (`src/domain/Recap.ts`). A line of what happened opens its payslip.

- The figures are compared with the same months of the year before, when it has them all.
  So a year that isn't over is only compared with the part of the last one that was.
- In the diagram, what one month gives and another takes back cancels out, like an advance
  and its recovery in a payslip. A year in two countries keeps their lines apart, except
  the ones with the same name.
- What happened comes from the payslips: a new job, one that ended, a yearly salary that
  changed by 1% or more, and the pension fund's share. The first payslip of all doesn't
  say when its job began, so it's no news.

### Previsione

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/forecast-dark.webp" />
  <img src="site/shots/forecast-light.webp" alt="“Previsione”: the yearly salary, the net, the company's cost and the pension fund's share in fields, and the next 12 payslips in a chart" />
</picture>

"Previsione" works out the next 12 payslips the way payroll does, with the rules of the
latest payslip's country. Any value can be changed to compare, the country too: then it's
someone who has long worked there, with the same salary, the same net or at the same cost
for the company. "Torna ai miei dati" undoes the changes. Holidays, refunds and the tax
return aren't in it, and "Cosa tenere presente", at the bottom, says what else it takes for
granted. It is an estimate, and no replacement for a payroll consultant.

A click on a month of "I prossimi 12 mesi" shows that payslip from its gross to its net,
and `↑` and `↓` go through the months.

It works the other way too. Type the net of an average month, and the yearly salary becomes
the lowest one that gives it, to the euro. Type what the company spends in 12 months, and it
becomes the one that costs as much (`salaryGiving` and `salaryCosting` in
`src/domain/Forecast.ts`). In a field with a number `↑` and `↓` change it: the salary and the
cost by 1.000 €, the net by 100 €, the pension fund's share by 1%, and with `⌥` by a tenth of
that (`native/src/stepper.rs`). The app also says how much of 1.000 € more a year is left as
net, and how much of it goes to the pension fund.

Italian fiscal bonuses that weren't due are taken back in installments: 8 for L.21/2020 and
10 for L.207/24, from the payslip that settles the year. The forecast goes on with them until
the last one, which it counts, because payslips don't say how many are left
(`src/domain/BonusBack.ts`). The last payslip of a job takes all that is left.

The company's cost is the salary with the employer's contributions and accident insurance
for office work and, in Italy, the TFR and its share of the pension fund. The Italian rates
are those of a large company in the "terziario".

- Italy: contributions, IRPEF with the December settlement, the deductible limit of pension
  funds, and the regional and municipal surtaxes. The salary, what goes to the fund and the
  town can change. The employer's share is the one on the payslip or, without a fund,
  Fon.Te.'s 1.55%.
- Spain: contributions with their cap and the "cotización de solidaridad", and IRPF. The
  salary and the tax regime can change: the ordinary one, or the 24% of the Beckham law
  ("régimen de impatriados"), which is recognised from the rate on the payslip. Children
  aren't considered, and the Basque Country and Navarra have other rules.

The rules are in the app, and [Every year](#every-year) says what to bring up to date.

### Voci

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/lines-dark.webp" />
  <img src="site/shots/lines-light.webp" alt="“Voci”: every line of the payslips with its total on the left, and the story of the chosen one, month by month, on the right" />
</picture>

"Voci" has every line of the payslips on one page. A line of the same kind with the same
name is one line, whatever its capitals, so "CONTRIBUTI INPS" and "Contributi INPS" are
together. The list is by kind, as beside a PDF, with what each line comes to in all the
payslips, and the ones that move most money first.

The field on top looks for every word that is typed, in a line's name, at the start of its
code and in what its kind is called, without capitals or accents: "irpef", "z00",
"indennita". The line that is chosen tells its story on the right: what it comes to, in how
many payslips, the first and the last time, and its amount month by month. A click on a
month, or on a payslip under it, opens that payslip's PDF on the line.

`↑` and `↓` go through the list, which scrolls to keep the chosen line in sight
(`native/src/scroller.rs`). So does a search that leaves the line in another place. The
sidebar does the same for the month that is on screen, and the lines beside a PDF for the
one that a payslip is opened on. For "Panoramica", "Previsione" and "Voci" the sidebar goes
back to its top, where the three are. A list only moves when what is chosen changes: opening
or closing a year in the sidebar leaves it where it is.

"Esporta CSV…" saves every line of every payslip for a spreadsheet, whatever the field
leaves in the list. It's the file that `quadra export --out` writes.

### Hiding the figures

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/shots/small-overview-dark-hidden.webp" />
    <img src="site/shots/small-overview-light-hidden.webp" width="520" alt="“Panoramica” with every figure written as dots, and the chart with its shape" />
  </picture>
</p>

The eye at the bottom of the sidebar writes every figure as `•••`, to show the app to
someone: amounts, percentages and hours, on every page, in the charts' scales and in what a
pointer shows. Charts keep their shapes. A payslip's PDF isn't drawn, and the fields of
"Previsione" that hold a figure can't be typed in. The names of a payslip's lines stay,
even with a figure in them. It is in the menu too, under "Vista", and it stays that way the
next time the app opens. The widgets follow it, and so does the [Raycast](#raycast) extension.
A notification about a new payslip says that it came, without its net.

What leaves the window on request doesn't follow it: the file that "Esporta CSV…" saves,
what the command line prints and what an AI assistant is given have every figure.

Figures are hidden where they are written (`src/domain/Format.ts`), while the window is
drawn. `test/hidden.test.ts` draws every page and looks for any figure left.

### Keys

| Keys                | What they do                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------- |
| `↑` `↓`             | The month after or before, on "Previsione" too. The year on a year's page, the line on "Voci" |
| `⌘1` `⌘2` `⌘3`      | "Panoramica", "Cosa è cambiato", "PDF e voci"                                                 |
| `⌘4` `⌘5` `⌘6`      | "In breve", "Previsione", "Voci"                                                              |
| `⌘,`                | The settings                                                                                  |
| `⇧⌘H`               | Hide the figures, or show them again                                                          |
| `⌘+` `⌘−` `⌘0` `⌘9` | On the PDF: zoom in and out, the whole page, the page's width. A pinch zooms too              |
| `⌘O` `⇧⌘O`          | Add PDFs, and open the folder in Finder                                                       |

The menu bar has them too, except the arrows. They are set in `native/src/menu.rs`.

### Settings

`⌘,`, or "Impostazioni" at the bottom of the sidebar:

- **"Cartella delle buste paga"**: where the PDFs are, and "Cambia…" to choose another folder.
- **"Tema"**: "Chiaro", "Scuro", or "Sistema", which follows the Mac's.
- **"Deel"**: the steps to set the download up, then "Importa buste paga",
  "Sincronizzazione automatica" and, with that on, "Notifiche". [Deel](#deel) has the rest.
- **"Plugin"**: the [plugins](#plugins) that are installed.
- **"Assistenti AI"**: connects an [AI assistant](#ai-assistants) to the payslips.
- **"Riga di comando"**: copies `quadra --help`, to start from in a terminal.

## What it reads

The app reads the payslips that Deel gives, on its own: Italian ones, in Zucchetti's and
TeamSystem's layouts, and Spanish ones. For any other it needs a [plugin](#plugins), and it
says so. A folder can have all of them. Spanish payslips have no holiday hours, and a
yearly salary only for whole months with the "pagas extra" spread over the year.

It also reads Italy's yearly certificate, the [Certificazione Unica](#certificazione-unica).

### Plugins

A plugin teaches the app to read the payslips of another employer or payroll provider, in
Italian or Spanish. This repository has two, in `plugins`:

- `tim.js`: the TIM group, such as Olivetti.
- `sap.js`: SAP's "Libro unico del lavoro".

To install one:

```bash
curl -fsSLO https://raw.githubusercontent.com/aldotestino/quadra/main/plugins/tim.js
quadra plugin add tim.js ~/Downloads/old-job/*.pdf
```

To make another, give an AI assistant that can run commands your PDFs and the skill in
[`skills/payslip-plugin`](skills/payslip-plugin/SKILL.md). This installs it:

```bash
npx skills add aldotestino/quadra
```

Then ask:

> Make a Quadra plugin for the payslips in ~/Downloads/old-job

It reads the payslips, so they reach that assistant's provider.

```bash
quadra plugin rows cedolino.pdf      # a PDF's words, and where they are
quadra plugin test acme.js           # tries it on the payslip folder, or on some PDFs
quadra plugin add acme.js            # the same, then installs it
quadra plugin list
```

`plugin add` doesn't install a plugin that fails on a PDF, or reads none of them, and
replaces the one with the same name.

Plugins are JavaScript files in `~/Library/Application Support/Buste Paga/plugins`, and
deleting one removes it. The settings list them, say how many payslips each one reads, turn
them on and off, and move them to the Trash. `disabled.json`, in the same folder, has the
ones that are off, and `plugin add` turns on the one it installs. They go before the app's
own readers, in the order of their names: the first one that says a PDF is its own reads
it, and if it then fails the PDF is left out. Each runs in a QuickJS of its own, without
files or network, with a second and 64 MB for a PDF (`native/src/plugins.rs`), and
`src/domain/Plugin.ts` checks what it returns.

### Two payslips in a month

Whoever changes job, or has two, gets a payslip from each employer. The app keeps both,
tells them apart by the employer's tax number and shows its name beside the month. In the
commands the second one is `YYYY-MM-2`, in the order of the jobs. As a file, the one that
comes second is `YYYY-MM-2.pdf`, whichever it is. Another PDF from the same employer for
the same month counts as a new version of it, which can replace the old one.

Charts are about time, so they add a month's payslips up into one column or one point. A
pointer over a column tells each payslip's net, and over a point how many payslips it adds
up. A click opens the latest one. The yearly salary is the new job's. The sidebar writes
such a month once, with what its payslips add up to, and has a row for each of them under
it, by its employer. The month's own row opens the latest one too.

"Totali per anno" can split a year with more than one employer: a column for each, with
its country, and the total. That way Italian and Spanish taxes aren't mixed.

## Certificazione Unica

A CU in the payslip folder isn't a payslip, and isn't left out: the app reads it as what an
Italian employer certifies about a year. Drop it on the window, or add it with
`quadra add`, and it is copied as `cu-2026-01234567890.pdf`: the year of the form, as
everybody calls it, and the employer's tax number. Another PDF of the same year and employer
is a newer version, which replaces the old one after a yes.

The page of the year of the income, which is the one before the form's, has each
certificate beside the payslips of the same employer: the income, the IRPEF withheld, INPS's
contributions, what went to the pension fund, the TFR paid out or moved to the fund, and the
tax bonuses. An amount that the certificate and the payslips both have either agrees, within
five cents, or says by how much it doesn't. One that the payslips don't have is left without
a mark: TeamSystem's payslips, for one, don't print the income since January. A sentence
says how it went for the whole certificate, and "Apri il PDF" opens it. A year with two jobs
has their certificates in the order of the jobs. `quadra cu` and the MCP server have the
same.

A CU can also be about a fee, not a job: occasional work, a bank's bonus, commissions. It
is on the same page with the fee, the tax withheld, what its "causale" is for and where it is
declared, and is copied as `cu-2026-01234567890-autonomo.pdf`. The app reads it from what the
tax office's site gives, under "Cassetto fiscale": it takes the whole PDF, because its cover
alone has no amounts.

A year without payslips has no page, so its certificate is only in the folder, in
`quadra cu` and in Raycast. An Italian year that is over, without a certificate, asks
for one on its page.

What is known about the two not saying things the same way:

- A certificate that counts another employer's income too, as the second employer of a year
  does, is compared for what is its own.
- The tax on the TFR is among the IRPEF's lines on a payslip, and apart on the certificate.
  The TFR paid out is before the tax on what it earned on a payslip, and after it on the
  certificate. The card says how much each is.
- INPS's contributions are the payslips' lines with INPS, IVS, CIGS or FIS in their name,
  before any discount on them. A payslip that calls them something else has nothing to
  compare.
- The surtaxes are certified for the year and withheld the year after, or all at once when
  a job ends, so they are told and not compared.
- A bonus is compared when the employer certifies it. One that wasn't due isn't on the
  certificate, and comes back in the payslips of the year after.
- A line that no payslip has isn't a zero: the amount is left without a mark. So is the
  pension fund's when the payslips print only your share, or only the employer's, and that
  alone isn't what the certificate says.

The form is one for everybody, drawn by whoever prints it, with a number in each box
(`src/domain/Certificate.ts`). The app reads it by those numbers and by where things are on
the page. For these PDFs the native side gives a token for each word
(`native/src/pdf.rs`): PDFKit puts some of their characters in the place of the words
around them, and a figure would lose a digit. Nothing about the person is kept: no tax code,
no date of birth. Only Italy's certificate is read for now.

Every year the form changes a few numbers. `FORMS` in `src/domain/Certificate.ts` has the
boxes that moved, by the form's year: a form that isn't there is read for what never moves,
and says so.

A job that ends during the year is certified then, on the form of the year before, which is
all there is: the employer gives the year's own by March of the year after. The app knows such
a copy by the year in the form's title, reads it with that form's boxes, and says that it is
one. The one on the year's own form takes its place, in the folder or when both are added, and
never the other way round.

## 730 di prova

The page of a year has what its "modello 730" should come to, to check the real one before
or after filing it. It is an estimate: it isn't a tax return, and it can't be filed.
`quadra 730` and the MCP server have the same.

It follows the form's own "prospetto di liquidazione", the 730-3, line by line and in whole
euros (`src/domain/TaxReturn.ts`), with the numbers that the lines have in the 730/2026. It
starts from the year's certificates: the income, the days, what was withheld, the credits for
the family, the bonuses and the surtaxes. An employer without a certificate is read from its
payslips, once the year is over: then there are no surtaxes, and its bonuses are taken as
right.

What no employer knows has three fields, and as many flags in the command:

- what was spent on health in the year, as line E1 of the form has it. The app works out its
  credit, which is 19% of what is over the first 129,11 €;
- the other credits for expenses and rent, lines 28 to 33, 37 and 38 of the 730-3 together: the
  credits, not the expenses;
- the deductible expenses, line 13.

Each field says where its number is. What is written in them is kept as it was typed, with
the settings, and is there the next time the app opens. It is kept for the folder that it was
written for: choosing another one forgets it, and a window on another folder's payslips,
which may be someone else's, opens without it. The command has its flags, and doesn't read
what the window keeps. An amount is written the same in the fields and in the flags: `1250`,
`1.250` or `350,50`.

### The real 730 beside it

The tax office gives the 730 back as a PDF, filed or filled in before: put in the folder like
a payslip, it is copied as `730-2026.pdf`, by the form's year, and the card of its year has it
beside the estimate. Nothing has to be typed then:

- its deductible expenses and its credits for expenses and rent are the ones of the estimate,
  until other ones are written in the fields;
- each row has what the real one says on its lines, in red when the two differ, and the card
  says whether they agree line by line;
- a note names the lines that the real one has and the estimate doesn't, such as a house or
  an advance for the year after.
- when a part of what comes back pays other taxes with the F24, by the person's choice, the
  card says how much, and how much is paid out.

The app reads its "prospetto di liquidazione", the 730-3, by the numbers of its lines and by
where the figures are, as it reads a certificate (`src/domain/Filed.ts`), and only the column
of who declares. It keeps nothing about the person. A year has one: another PDF of it is a
newer version, and replaces the first when you say so. It is held against the estimate only
when the form's line numbers are known, which is the 730/2026 for now.

### A year with pay of two countries

A country taxes all the income of who is resident there, and of the others only what is earned
there. So a year with payslips of Italy and of Spain makes another return, or none, by where
the person was resident for tax, which the app can't know: it asks, in the card and with
`--resident`. It is usually the country where they lived for more than half of the year. The
card asks once: the answer is kept like what is written in its fields.

- **Resident in Italy**, the return has the pay of Spain too: the pay less the contributions,
  as its payslips have them. The tax withheld there comes off the Italian one, on line G4 of
  the form and 53 of the 730-3, up to the share of the gross tax that that income has in the
  whole income, and to the tax that is left. It is article 165 of the TUIR, and articles 15 and
  22 of the treaty between the two countries. The surtaxes are on all the income, and aren't
  due when that credit leaves no IRPEF.
- Two more fields are for what the payslips can't say. One is the tax paid there for good,
  when it isn't the one withheld: only a tax that is final counts. The other is the
  conventional pay, set by a decree every year, which who works abroad for more than 183 days
  in twelve months declares in the place of the real one: when it is less, the tax paid there
  counts in the same part.
- **Resident in Spain**, there is no 730: it is for residents, of that year and of the one
  after. Italy taxes only the pay of the work done in Italy, with the "modello Redditi", and
  Spain all the year's income, less the Italian tax. The app says so, and doesn't work it out.

- With one employer and no expenses it comes to about zero, because the employer settled the
  year already. With two that didn't know of each other, it says what is missing.
- A certificate that another one counts already isn't added again.
- A certificate on the form of the year before can't say every bonus: the form of 2025 has no
  box for the sum of the law 207/2024. What that employer paid of it isn't counted, and a note
  says so: when no sum is due, what the other employers paid still goes back.
- Payslips that don't name their employer are taken as a certificate's own. When it isn't clear
  whether something is counted once, a note says so.
- The days that two jobs share count once: each CU says when its job began and ended. Where that
  isn't enough to tell, a note says so.
- An occasional fee that has a certificate, line D5 of the form, is counted before the
  expenses for it. A year with another kind of fee isn't worked out.
- The town is the one of that year's surtaxes on the payslips, or the latest that they say.
- It has the rules of the income of 2025 and 2026. Houses, income without a certificate, productivity bonuses
  taxed apart, last year's credits, the IRPEF advance for the next year and the regions' discounts
  for children aren't in it.
- A year with a pension on its certificate isn't worked out.

## Deel

The settings can download payslips from Deel. This needs an employee (EOR)
contract with Deel, a company enabled for Deel's API, Node.js 22.18 or later, and:

```bash
npm install -g @deel-org/cli
deel auth login --read-only
```

"Importa buste paga" downloads all the payslips that Deel has ready and keeps those whose
exact PDF isn't in the folder. A payslip with a different PDF is only replaced after a yes.
It also brings each [Certificazione Unica](#certificazione-unica) that Deel lists among the
tax documents, in the same way. The app runs the `deel` command (`native/src/deel.rs`),
which lists them with a link for each PDF, and downloads the PDFs from those links. It never
sees the login, which that command keeps in the Keychain.

With "Sincronizzazione automatica" on, the app also looks for new payslips when it
opens and then once a day. It only downloads the ones it never saw: their IDs are in
`~/Library/Application Support/Buste Paga/deel-seen.json`. So a payslip deleted from
the folder, or a replacement turned down, only comes back with "Importa buste paga".

It also works while the app is closed or covered by other windows: every day at 10, or when
the Mac wakes up after that, macOS has the app run `quadra background`
(`native/src/daily.rs`). It adds what is new and sends a notification, which opens the
payslip. More than three new ones share a notification. A certificate that comes has one
too, and so do a payslip with a different PDF, which waits for a yes in the app, PDFs that
can't be read, and a login to Deel that has to be done again. "Notifiche", under the
automatic sync, turns them off. macOS asks once to allow notifications, and lists the check
in System Settings → General → Login Items. Before deleting the app, turn the automatic sync
off, or that check stays there.

## Outside the window

### Widgets

"Ultima busta paga" shows the latest net, how it changed and the last months: 6 in the small
size, 12 in the medium one. "Quest'anno" shows the net of the latest payslip's year so far,
against the same months of the year before, and the net that "Previsione" expects next. Both
have a small and a medium size, and need macOS 14: right-click the desktop, choose Edit
Widgets and look for Quadra. The app and the command write what they show in
`~/Library/Application Support/Buste Paga/widget.json`, so a PDF moved in Finder while the
app is closed only counts once it's opened. While the app
[hides the figures](#hiding-the-figures) both widgets have dots, and the first one still has
its columns.

### Raycast

`raycast` is an extension for [Raycast](https://www.raycast.com), which isn't in its store. It
needs the app in Applications, from the same version or later. To install it:

```bash
cd raycast
bun install
bun run dev   # once the commands are in Raycast, stop it with ⌃C: they stay there
```

- "Cerca buste paga": every payslip with its lines, its PDF and why the net changed. `⌘D`
  says why, `⌘C` copies the net and `⇧⌘F` shows the PDF in Finder.
- "Cerca voci": a line in all the payslips, found with the same words as on "Voci".
- "Certificazioni Uniche": each [certificate](#certificazione-unica) beside the payslips of
  its year, with what agrees and what doesn't.
- "Aggiungi buste paga": adds the PDFs selected in Finder, or others, certificates too. A
  payslip with a different PDF is only replaced after a yes.
- "Sincronizza con Deel": the same as `quadra sync`.
- "Quadra nella barra dei menu": the latest net, the year's, the next one and what to check.
  It starts the first time it's run. The menu bar only has an icon, because a shared screen
  shows it: the amounts are in its menu.
- Two widgets, which Raycast's "Manage Widgets" adds: "Quadra" has the same three figures,
  and "Netto degli ultimi mesi" draws the last 12 months, with a dashed line for their average.
  Their amounts are there each time Raycast opens.

What a command finds opens in the app, on its page.

While the app [hides the figures](#hiding-the-figures), every command of the extension writes
dots too, and the chart keeps its shape. Each one asks `quadra hidden` when it opens, and
writes dots until it knows. Raycast itself keeps on screen what a widget or the menu drew
last until it has drawn again, so the first time one shows after the eye has closed, the
figures of before can be there for the moment that asking takes.

All of it runs the `quadra` command, whose place can change in the extension's settings.
macOS may ask to let Raycast read Documents. Raycast keeps what it last showed on this Mac, to
show it at once the next time.

### Command line

[Install](#install) says how to have `quadra` in a terminal.

```bash
quadra overview                      # latest net, year so far, next payslip, what to check
quadra list                          # every month
quadra show 2026-12                  # every line of a payslip
quadra show 2026-12-2                # the month's second payslip
quadra text 2026-12                  # the words of its PDF, as they are
quadra compare 2026-12 --with 2025-12
quadra lines irpef                   # a line in all the payslips, searched as on "Voci"
quadra years                         # every year's totals
quadra years 2026                    # one year, by employer
quadra fund                          # pension fund against the deductible limit
quadra cu 2025                       # that year's Certificazione Unica against its payslips
quadra 730 2025                       # what that year's 730 should come to, to check the real one
quadra 730 2025 --medical 700         # with what you spent on health. --credits and --deductible too
quadra 730 2026 --resident it         # a year with pay of Spain too, resident in Italy
quadra export                        # every line of every payslip, as CSV
quadra export 2026 --summary         # one row for each payslip of a year
quadra export --out ~/buste.csv      # a new file, which Excel opens with its accents
quadra add ~/Downloads/cedolino.pdf  # --replace swaps a month's PDF. A CU is added too
quadra sync                          # download new payslips from Deel, and its CUs
quadra deel                          # check what `sync` needs
quadra open 2026-12 --view pdf       # drives the window
quadra open 2026-12 --view year      # that month's year on one page
quadra open --view lines             # every line of the payslips
quadra status                        # what the open window shows
quadra hidden                        # whether the app hides its figures
quadra plugin list                   # the plugins, which have a part above
quadra mcp                           # an MCP server over stdio, for AI assistants
```

`open --view` takes `overview`, `forecast`, `lines`, `year`, `summary`, `changes`, `pdf` and
`settings`, and `--with` the month to compare with. It opens the app when it's closed, and
`status` only answers while it's open. `fund` takes a year too. `background` is the daily
check that [Deel](#deel)'s automatic sync runs. `--help` says the rest of each command, and
`--completions zsh`, or another shell's name, prints what it needs to complete them.

`export` writes for a spreadsheet set to Italian or Spanish: semicolons between the columns
and commas in the amounts. Each row starts with its payslip's year, month, country,
employer and PDF, which tells apart two payslips of a month. `--english` has commas and
points instead. A line that isn't part of the net, such as what the employer gives to a
pension fund, says so in its last column. Text that a spreadsheet would run as a formula
gets a `'` in front. `--out` never writes over a file that is already there.

Most commands take `--json`. With it, `add` and `sync` say in `waiting` what has a different
PDF, that only `--replace` changes: a month, such as `2026-12` or `2026-12-2`, or a
certificate, such as `cu-2026-01234567890`. With `--replace`, `--only 2026-12` keeps it to
that one.

### AI assistants

`quadra mcp` is an MCP server over stdio, with most of what the command line has.
"Assistenti AI", in the settings, connects Claude Code, Codex, OpenCode and VS Code to it,
the ones that are on this Mac (`native/src/agents.rs`), and copies the configuration for the
others, such as Claude Desktop or Cursor. An assistant connected to it sees the payslips it
asks for, so they reach that assistant's provider.

| Tool                  | What it gives                                                        |
| --------------------- | -------------------------------------------------------------------- |
| `get_overview`        | The latest net, the year so far, the next payslip and what to check  |
| `list_payslips`       | Every payslip, with its employer, net, gross, yearly salary and fund |
| `get_payslip`         | Every line of one payslip                                            |
| `get_payslip_text`    | The words of its PDF, for what the lines leave out                   |
| `compare_payslips`    | Why the net changed between two months                               |
| `search_lines`        | A line in all the payslips, searched as on "Voci"                    |
| `get_year_totals`     | Every year's totals, each by employer too                            |
| `get_fund_status`     | The pension fund against the deductible limit, for Italian payslips  |
| `check_certificates`  | Each Certificazione Unica against the payslips of its year           |
| `estimate_tax_return` | What a year's 730 should come to, to check the real one              |
| `add_payslips`        | Copies PDFs into the folder                                          |
| `sync_from_deel`      | Downloads what is new on Deel. The only one that uses the network    |
| `show_in_app`         | Opens the window on a page                                           |
| `get_app_status`      | What the open window shows                                           |

## Privacy

The PDFs are in a folder of this Mac, and the app reads them there. There is no account,
and nothing is sent anywhere to read a payslip, work out a forecast or look for a town.

- **When it goes online.** For [Deel](#deel): the settings ask Deel's command whether it is
  signed in, and the payslips are downloaded when that is asked for, or by the automatic
  sync when it's on. For [updates](#updates): when asked, through GitHub's command. The
  logins are those two commands', and the app never sees them.
- **When the command crashes.** `quadra` has [Bun](https://bun.sh) inside it, which sends its
  authors a trace of the error when it crashes. The command is built without that part
  (`--trim-without=CrashReport` in `scripts/bundle.sh` and `scripts/installer.sh`), so it sends
  nothing. Up to version 1.4.0 it had it: a crash of Bun sent the trace to `bun.report`, also from
  the daily check, the assistants and Raycast. They say that it has nothing personal.
- **AI assistants.** Connecting one is a choice, in the settings. What it reads reaches its
  provider, and so do the PDFs given to one to [make a plugin](#plugins).
- **A shared screen.** [Hiding the figures](#hiding-the-figures) takes them out of the
  window, the widgets, the notifications and Raycast. Not out of what is exported, printed
  by the command line or given to an assistant.
- **A certificate.** Nothing about the person is kept from a
  [Certificazione Unica](#certificazione-unica).
- **A 730.** What is written in the fields of the [730 di prova](#730-di-prova) is kept in the
  settings' file, on this Mac like the PDFs.
- **Plugins** run without files or network.

## Where things are

| What                                | Where                                                                 |
| ----------------------------------- | --------------------------------------------------------------------- |
| The payslips                        | `~/Documents/payslips`, or the folder chosen in the settings          |
| A payslip, and a month's second one | `YYYY-MM.pdf`, `YYYY-MM-2.pdf`                                        |
| A Certificazione Unica              | `cu-2026-01234567890.pdf`: the form's year, the employer's tax number |
| The app's own files                 | `~/Library/Application Support/Buste Paga`                            |
| Plugins, and the ones off           | `plugins` in there, with its `disabled.json`                          |
| The settings, and a 730's fields    | `settings.json` in there                                              |
| Payslips already seen on Deel       | `deel-seen.json` in there                                             |
| What the widgets show               | `widget.json` in there                                                |
| Where the command finds the window  | `control.sock` in there                                               |
| The daily check, while it's on      | `~/Library/LaunchAgents/ai.aldotestino.buste-paga.daily.plist`        |
| The command                         | `/Applications/Quadra.app/Contents/Helpers/quadra`                    |

Those are the names that the app gives to what it copies. It reads every PDF in the folder,
whatever it's called.

`QUADRA_DIR` makes the app and the command use another folder of payslips, whatever the
settings say, and `QUADRA_PLUGINS` another one of plugins. They count when they are in the
environment: the command doesn't read a `.env`, nor a `bunfig.toml`, from the folder where it's
started.

## Development

```bash
bun install
bun run host        # the Rust side, once and after it changes
bun run dev         # hot reload
bun run typecheck && bun run lint && bun run fmt:check && bun run test
```

It needs [Bun](https://bun.sh), which is 1.5.0 where the checks run, Xcode, and Rust through
`rustup`. `bun run test` runs the tests of both sides, `bun test` only the TypeScript ones.
A pull request's check has the TypeScript ones, and also builds the [site](#site) and
checks the types of `raycast`, which has its own: `bun install && bun run typecheck` in
there. The Rust tests run before a release, and on Windows also
for each pull request that changes that side. `bun run cli` is the command from the sources.

- `src/domain`: the parser and every calculation. The app and the command share it.
- `src/app`: the window. `State.ts` holds the logic, the rest draws it.
- `src/cli`: the command and the MCP server.
- `src/domain/News.ts`: what the widgets, the notifications and `overview` say.
- `raycast`: the Raycast extension, with its own packages. It takes types from the app's code,
  and the few files that import nothing else, such as `src/domain/Search.ts`.
- `native/widget`: the widgets, in Swift. `scripts/bundle.sh` builds them, so they aren't there with
  `bun run dev`, like the notifications.
- `plugins`: readers for other payslips, tested in `test/italy.test.ts`.
- `skills`: what an AI assistant needs to make a plugin.
- `native`: the Rust host. It watches the folder, reads and draws PDFs with
  PDFKit, or PDFium on Windows, takes dropped files, and listens on a local socket for the command.
- `site`: the app's [page](#site).

A line the parser doesn't know counts as "Altro" and shows up under "Da
controllare". Teach it with a rule in its country's file, `src/domain/Italy.ts` or
`src/domain/Spain.ts`: plugins that leave out a line's category get it from there too.

Any Italian pension fund is read, from the lines that name one or say "fondo pensione" or
"previdenza complementare". `src/domain/Funds.ts` has the names the app knows, and which one
has no deductible limit; the others show as "Fondo pensione".

Another country starts as one more `Country` in `src/domain/Payslip.ts`. It needs a file
that reads its payslips, a line in `src/domain/Parse.ts`, its words in
`src/domain/Countries.ts` and its rules in `src/domain/Forecast.ts`. The type check points
out the last two.

To try the app without touching the payslips, give it a folder and a socket of its own.
`bun site/demo.ts <folder>` writes the made-up payslips of the site as PDFs.
`QUADRA_DIR` is the folder, and `QUADRA_SOCKET` where the command finds the window:
the settings and the app's other files are beside it, and so are the plugins without
`QUADRA_PLUGINS`. `QUADRA_HOST` is the Rust side that the command from the sources
runs, `native/target/release/quadra-host` without it. `site/shots.sh` does it this way.

### Every year

What to bring up to date:

- `FEES` in `src/domain/Certificate.ts`, with the kinds of fee and their lines of the 730.
- `FORMS` in `src/domain/Certificate.ts`, with the boxes of the new Certificazione Unica
  that changed number. The tax office publishes the form in January.
- `RULES` in `src/domain/Forecast.ts`, with the years that each country's rules cover, and
  which ones are final.
- `src/domain/ForecastItaly.ts`, which has 2026's and 2027's rules. In 2027 alone the 33%
  bracket ends at 55.000 €, for article 1, comma 29, of the budget law for 2027. The
  thresholds of the contributions are still 2026's: INPS gives a year's own in a circular
  at its start.
- `deductibleLimit` in `src/domain/Analysis.ts`, when the limit of what goes to a pension
  fund changes.
- `RETURN_YEARS` and `NUMBERED` in `src/domain/TaxReturn.ts`, with the new 730's rules and the
  numbers of its lines, from its
  [instructions](https://www.agenziaentrate.gov.it/portale/730-2026/modello-e-istruzioni). A
  return is about the year that is over, so that year's surtaxes have to stay: before bringing
  the lists up to date, `REGIONS_2025` and `towns-2025.json` say what was different, and the
  second comes from `bun scripts/towns.ts 2025 --before`.
- `src/domain/Places.ts`, with the regions' surtaxes by hand, and the towns', which are in
  `src/domain/towns.json`, with `bun scripts/towns.ts 2027`. They come from the
  [Finance Department](https://www.finanze.gov.it) and are in the app, so looking for a
  town sends nothing.
- `src/domain/ForecastSpain.ts`, which has 2026's and 2027's rules, from the "Orden de
  cotización" and the tax agency's
  [withholding algorithm](https://sede.agenciatributaria.gob.es/static_files/Sede/Programas_ayuda/Retenciones/2027/ALGORITMO_2027.pdf).
  2027's contributions come from the ministry's draft: check them once it's published.
- `NOTES` in `src/app/Forecast.ts`, which is what "Cosa tenere presente" says, with the
  years written out.

### Site

`site` is the app's page, at <https://quadra.aldotestino.dev/>: GitHub Pages, with the domain in
the repository's settings and a `CNAME` record on Cloudflare. `bun run site` builds it into
`dist/site`. `.github/workflows/site.yml` does the same after each push to `main`,
once the release that may come with it is out, so that the page names it.

The page is written with Effect UI too (`site/page`). The build draws it as HTML, and the
browser goes on from there.

The app in it is the app: `src/app/App.ts`, with its messages, its parser and its forecast.
`site/live` is what stands in for the native side:

- `Host.ts` draws the app's elements with the browser's.
- `Natives.ts` draws the ones that come from `native/src`. A new one has to be written there too.
- `Live.ts` answers what the app asks, and gives it the payslips.
- `Shell.ts` answers `quadra` in the page's terminal: which function each command calls is
  written there again, and the rest is the command's own. A new command has to be added.
- `Play.ts` says to the app what each of the page's scenes shows.

It's a script of its own, asked for once the page is there. Until then the page shows a
picture of it, `site/shots/start-*.webp`, which `site/shots.sh` doesn't take: it's a screenshot of
the app in the page.

Its payslips are made up (`site/payslips.ts`): their amounts come from the app's own forecast,
and so does what "E se la RAL fosse un'altra?" says. `site/paper.ts` prints them: as PDFs for
`site/demo.ts`, as a drawing for the page, and as the text that the app reads. Its colors are
the ones of `src/app/Theme.ts`. The eye hides its figures too: they are written with `words`.

`changelog.html` is the page about the versions, which the link at the end of the first one
opens. What it says of each is in `site/news.ts`, by hand: shorter than `CHANGELOG.md`, and in
Italian. A version that isn't there yet has the first words of its changelog, in English, and
the build says so.

`legal.html` has the privacy notice, the terms and the licenses, from `site/page/Legal.ts`. A
change to what the app or the site sends or keeps has to be written there too, with its date.

`bun run site:dev` serves the site at <http://localhost:4321>, and builds it again when its code
changes.

The pictures of the app in this file are in `site/shots`. After a change to how the app looks,
`site/shots.sh` takes them again, with those payslips and in a folder of its own, and the page's
card with them. It builds the app first, and needs [uv](https://docs.astral.sh/uv/) and Chrome
besides what the app needs.

### Releases

A pull request that changes the app comes with a changeset, made by
`bun run changeset`. Once on `main`, it goes into a "chore: version packages" pull
request. Merging that one builds the disk image and the Windows installer, and
releases both on GitHub. That pull request is a good place to write the version's notes in
`site/news.ts` too.

`bun run dmg` builds the same disk image here. It needs
[uv](https://docs.astral.sh/uv/). Its window is in `assets/dmg`.

`scripts/licenses.sh` puts in the app the licenses of what is inside it, from what cargo and npm
say. `assets/licenses/bun.txt` has those of Bun, which is inside the command:
`scripts/bun-licenses.sh` writes it again when the version of Bun changes.

## License

Copyright © 2026 Aldo Testino, Davide Abbattista and the Quadra contributors.

Quadra is free software, under the
[GNU Affero General Public License, version 3](LICENSE) (`AGPL-3.0-only`). Anyone can use it,
change it and share it, also for money. Whoever shares it, changed or not, or lets others use a
changed one over a network, has to give them its source under the same license. It comes without
any warranty.

These have a license of their own:

- `raycast`, which is under the [MIT license](raycast/LICENSE), the only one that Raycast takes.
  The two files of the app that it runs, `src/domain/Format.ts` and `src/domain/Search.ts`, are
  under either license, so that the extension is under the MIT one once built too.
- The libraries that the app is made with, whose texts are in the app's `licenses` folder.
- The icons in `assets/icons`, which are [Lucide's](assets/icons/LICENSE).

Plugins aren't covered: one that you write is yours, under the license you choose, also when it
starts from the example in `skills/payslip-plugin`.

Quadra is an independent project. It isn't affiliated with Deel, Zucchetti, TeamSystem, SAP, TIM
or the others it names, whose trademarks are their own. What it works out is an estimate, and no
tax or legal advice.

To help, read [CONTRIBUTING.md](CONTRIBUTING.md) first: above all, never put a real payslip in an
issue or a pull request. A security problem goes [in private](SECURITY.md).
