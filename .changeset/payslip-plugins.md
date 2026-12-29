---
"buste-paga": minor
---

Plugins teach the app to read other payslips, such as those of an old employer. A plugin is a JavaScript file that an AI assistant can write from the PDFs: point it at `skills/payslip-plugin` in this repository. `buste-paga plugin test` tries one and says what doesn't add up, and `buste-paga plugin add` installs it. An open window reads the payslips again by itself. Plugins have no access to files or to the network.
