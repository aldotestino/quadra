// A year's "modello 730" as it should come out, on the year's page: only to check the real one.

import { COUNTRIES } from "../domain/Countries.ts";
import { euroRounded, euroRoundedSigned, number } from "../domain/Format.ts";
import type { Country } from "../domain/Payslip.ts";
import {
  abroadIn,
  DEDUCTIBLE,
  EXPENSES,
  RETURN_YEARS,
  type TaxReturn,
} from "../domain/TaxReturn.ts";
import { field } from "./Forecast.ts";
import { type DeclaredAmount, Message, type Model } from "./Model.ts";
import { setting } from "./Planner.ts";
import { declarationOf, declaredReturn } from "./State.ts";
import type { Color, Theme } from "./Theme.ts";
import { card, cell, type H, heading, picker, small, toneOf } from "./Widgets.ts";

// Wide enough for the longest, `28–33, 37–38`.
const LINE = 104;
const AMOUNT = 130;

const table = (h: H, theme: Theme, { real, results, steps, total }: TaxReturn) => {
  /** With the real return in the folder, what it says is beside each row: in red when the
   * two differ. */
  const beside = (amount: number, filed: number | null, format: (value: number) => string) =>
    real === null
      ? []
      : [
          cell(h, filed === null ? "" : format(filed), AMOUNT).style({
            text_color: filed !== null && filed !== amount ? theme.down : theme.muted,
          }),
        ];
  const row = (
    line: string | null,
    name: string,
    amount: string,
    more: ReturnType<typeof beside>,
    color?: Color,
  ) =>
    h.row
      .key(name)
      .style({ py: 7, border_t: 1, border_color: theme.line })
      .children(
        h.div.style({ w: LINE, flex_none: true, text_color: theme.muted }).children(line ?? ""),
        cell(h, name),
        cell(h, amount, AMOUNT).style(color === undefined ? {} : { text_color: color }),
        ...more,
      );
  return h.column.style({ text_size: 13 }).children(
    row(
      "Rigo",
      "Nel prospetto di liquidazione, il 730-3",
      real === null ? "" : "Stima",
      real === null ? [] : [cell(h, "Nel tuo 730", AMOUNT)],
    ).style({
      border_t: 0,
      pt: 0,
      font_medium: true,
      text_color: theme.muted,
    }),
    ...steps.map(({ amount, filed, line, name }) =>
      row(line, name, euroRounded(amount), beside(amount, filed, euroRounded)),
    ),
    ...results.map(({ amount, filed, ignored, line, name }) =>
      row(
        line,
        amount === 0 ? `${name}: in pari` : `${name}: ${amount < 0 ? "da pagare" : "a rimborso"}`,
        euroRoundedSigned(amount),
        beside(amount, filed, euroRoundedSigned),
        ignored ? theme.muted : toneOf(theme, amount),
      ),
    ),
    row(
      null,
      "Totale",
      euroRoundedSigned(total),
      beside(total, real?.total ?? null, euroRoundedSigned),
      toneOf(theme, total),
    ).style({
      font_semibold: true,
    }),
  );
};

/** Where the person was resident for tax, which a year with pay of two countries asks. */
const residence = (h: H, theme: Theme, model: Model, year: number, other: Country) =>
  setting(
    h,
    theme,
    `Residenza fiscale nel ${year}`,
    "Di solito è il Paese in cui hai vissuto per più di metà dell'anno",
    picker(
      h,
      theme,
      `Residenza fiscale nel ${year}`,
      (["it", other] as const).map((country) => ({
        name: COUNTRIES[country].name,
        selected: declarationOf(model, year).resident === country,
        message: Message.ChoseResidence({ year, country }),
      })),
      "Scegli",
    ),
  );

/** Nothing for a year without Italian income, or whose rules the app doesn't have. */
export const taxReturnCard = (h: H, theme: Theme, model: Model, year: number) => {
  if (!RETURN_YEARS.includes(year)) return false;
  const { result, wrong } = declaredReturn(model, year);
  if (result === undefined) return false;
  const title = `730/${year + 1} di prova`;
  const other = abroadIn(model.payslips, year);
  const box = (...rows: ReadonlyArray<ReturnType<typeof setting>>) =>
    h.column
      .style({ rounded: 10, border: 1, border_color: theme.line })
      .children(
        rows.flatMap((row, i) =>
          i === 0
            ? [row]
            : [h.div.key(`line ${i}`).style({ h: 1, flex_none: true, bg: theme.line }), row],
        ),
      );
  if ("why" in result) {
    return card(h)
      .key("tax-return")
      .children(
        heading(h, theme, title, result.why),
        // The year can't be worked out until the person says where they lived.
        other !== null && box(residence(h, theme, model, year, other)),
      );
  }
  const { found } = result;
  const typed = declarationOf(model, year);
  const amount = (
    name: typeof DeclaredAmount.Type,
    label: string,
    note: string,
    placeholder = "0",
  ) =>
    field(h, theme, {
      name: label,
      value: typed[name] ?? "",
      placeholder,
      unit: "€",
      note: wrong[name] ? "Scrivi un importo, come 1.250 o 350,50." : note,
      wrong: wrong[name],
      change: (text) => Message.EditedDeclaration({ year, field: name, text }),
    });
  const { abroad } = found;
  /** What the real return gives a field that is empty: it is in the count, so it shows. */
  const lent = (line: string, empty: boolean) => {
    const amount = found.steps.find((step) => step.line === line)?.amount ?? 0;
    return found.real === null || !empty || amount === 0 ? "0" : number(amount, 0);
  };
  const there = abroad === null ? "" : COUNTRIES[abroad.country].name;
  return card(h)
    .key("tax-return")
    .children(
      heading(
        h,
        theme,
        title,
        // With the real one in the folder, it says how the two compare.
        found.real === null
          ? `${found.verdict} Serve a controllare quello vero.`
          : found.real.verdict,
      ),
      box(
        ...(other === null ? [] : [residence(h, theme, model, year, other)]),
        amount(
          "medical",
          "Spese sanitarie",
          `Quanto hai speso nel ${year}, come nel rigo E1 del 730: la detrazione la calcola l'app`,
        ),
        amount(
          "credits",
          "Altre detrazioni per spese e affitto",
          "La somma dei righi da 28 a 33, 37 e 38 del 730-3, senza le spese sanitarie scritte qui sopra: le detrazioni, non le spese",
          lent(EXPENSES, typed.credits === null && typed.medical === null),
        ),
        amount(
          "deductible",
          "Oneri deducibili",
          "Il rigo 13 del tuo 730-3",
          lent(DEDUCTIBLE, typed.deductible === null),
        ),
        ...(abroad === null
          ? []
          : [
              amount(
                "foreignTax",
                `Imposta pagata in ${there}`,
                "Dalle buste paga, quella trattenuta. Cambiala se quella definitiva è un'altra",
                number(abroad.withheld, 2, true),
              ),
              amount(
                "conventional",
                "Retribuzione convenzionale",
                `Solo se stai all'estero più di 183 giorni in dodici mesi: quella del decreto, per i mesi di lavoro in ${there}`,
                "",
              ),
            ]),
      ),
      table(h, theme, found),
      h.column
        .style({ gap: 4, ...small, text_color: theme.muted })
        .children(found.notes.map((note) => h.div.key(note).children(note))),
    );
};
