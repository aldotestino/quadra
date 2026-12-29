---
"buste-paga": patch
---

A month with two payslips is written once in the sidebar, with what they add up to, and each payslip is under it by its employer. Before, the second one had only the employer's name, like a month of its own, and the first one's was cut short. "Cosa è cambiato" gives a long employer's name the room it needs.

While the figures are hidden, a notification about a new payslip says that it came, without its net.

Fixed:

- "Previsione" said "Infinity%" for a salary of zero, which a low "Costo per l'azienda" gives in Italy.
- One payslip is "1 busta paga su 1 torna al centesimo".
- `buste-paga open --with` no longer compares a payslip with itself.
- Over the overview's chart, the first amount is "Netto e trattenute", and it is what the amounts beside it add up to. It was "Lordo", the gross pay, which leaves out bonuses, refunds and TFR that the net has.
