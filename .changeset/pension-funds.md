---
"buste-paga": minor
---

Any Italian pension fund is read now, not only Fon.Te.: the app calls it by its name, such as Cometa or Fonchim, or "Fondo pensione" when the payslip doesn't name one it knows. "Previsione" takes the employer's share from the payslip instead of always using Fon.Te.'s 1.55%, works the shares out from the amounts when they aren't printed, and goes on with what the employer or the TFR gives to a fund by itself. The deductible limit doesn't apply to Mario Negri, which has none. Surtaxes of towns called like a fund, such as Fonte Nuova, are no longer taken for it, nor is an amount of 730,00 € for the tax return.

`buste-paga fonte` is now `buste-paga fund`, and the old name still works. The MCP server's `get_fonte_status` is now `get_fund_status`. In their JSON, `fonteRate` is now `fund`, with the name and the shares, `fonteEmployer` and `fonteTfr` are `fundEmployer` and `fundTfr`, and the category `fonte` is `fund`. The `limit` and `over` of a year are null for a fund without a limit.
