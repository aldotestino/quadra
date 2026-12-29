---
"buste-paga": minor
---

"Quest'anno" is a second widget: the year's net so far, against the same months of the year before, and the net that the forecast expects next.

There is an extension for Raycast, in the `raycast` folder. It looks for payslips and lines, adds PDFs, downloads from Deel, and has an icon for the menu bar. Of its two widgets, one has the latest net, the year's and the next one, and the other draws the net of the last 12 months.

`buste-paga overview` prints those figures and `buste-paga lines` looks for a line in all the payslips. The MCP server has them as `get_overview` and `search_lines`. `add` and `sync` take `--json`, which says which months wait for a yes before their PDF is replaced, and `list --json` has each PDF's path.
