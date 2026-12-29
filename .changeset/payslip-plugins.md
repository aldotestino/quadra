---
"buste-paga": major
---

The app reads Deel's payslips, Italian and Spanish, and plugins teach it all the others. **SAP's and the TIM group's payslips now need one**: until it's installed, the app lists them as payslips that it can't read. The PDFs stay where they are, and come back with the plugin.

Both plugins are in this repository's `plugins` folder. For Olivetti's:

```bash
gh api -H "Accept: application/vnd.github.raw" repos/aldotestino/buste-paga/contents/plugins/tim.js > tim.js
buste-paga plugin add tim.js
```

`sap.js` is the one for SAP's "Libro unico del lavoro".

A plugin is a JavaScript file that an AI assistant can write from the PDFs: point it at `skills/payslip-plugin` in this repository. `buste-paga plugin test` tries one and says what doesn't add up, and `buste-paga plugin add` installs it. An open window reads the payslips again by itself. Plugins have no access to files or to the network.
