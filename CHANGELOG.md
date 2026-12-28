# buste-paga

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
