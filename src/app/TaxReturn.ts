// A year's "modello 730" as it should come out, on the year's page: only to check the real one.

import { euroRounded, euroRoundedSigned } from "../domain/Format.ts";
import { RETURN_YEARS, type TaxReturn } from "../domain/TaxReturn.ts";
import { field } from "./Forecast.ts";
import { Message, type Model } from "./Model.ts";
import { declarationOf, declaredReturn } from "./State.ts";
import type { Color, Theme } from "./Theme.ts";
import { card, cell, type H, heading, small, toneOf } from "./Widgets.ts";

// Wide enough for the longest, `28–33, 37–38`.
const LINE = 104;
const AMOUNT = 130;

const table = (h: H, theme: Theme, { results, steps, total }: TaxReturn) => {
  const row = (line: string | null, name: string, amount: string, color?: Color) =>
    h.row
      .key(name)
      .style({ py: 7, border_t: 1, border_color: theme.line })
      .children(
        h.div.style({ w: LINE, flex_none: true, text_color: theme.muted }).children(line ?? ""),
        cell(h, name),
        cell(h, amount, AMOUNT).style(color === undefined ? {} : { text_color: color }),
      );
  return h.column.style({ text_size: 13 }).children(
    row("Rigo", "Nel prospetto di liquidazione, il 730-3", "").style({
      border_t: 0,
      pt: 0,
      font_medium: true,
      text_color: theme.muted,
    }),
    ...steps.map(({ amount, line, name }) => row(line, name, euroRounded(amount))),
    ...results.map(({ amount, ignored, line, name }) =>
      row(
        line,
        amount === 0 ? `${name}: in pari` : `${name}: ${amount < 0 ? "da pagare" : "a rimborso"}`,
        euroRoundedSigned(amount),
        ignored ? theme.muted : toneOf(theme, amount),
      ),
    ),
    row(null, "Totale", euroRoundedSigned(total), toneOf(theme, total)).style({
      font_semibold: true,
    }),
  );
};

/** Nothing for a year without Italian income, or whose rules the app doesn't have. */
export const taxReturnCard = (h: H, theme: Theme, model: Model, year: number) => {
  if (!RETURN_YEARS.includes(year)) return false;
  const { result, wrong } = declaredReturn(model, year);
  if (result === undefined) return false;
  const title = `730/${year + 1} di prova`;
  if ("why" in result) {
    return card(h)
      .key("tax-return")
      .children(heading(h, theme, title, result.why));
  }
  const { found } = result;
  const typed = declarationOf(model, year);
  const amount = (name: "deductible" | "credits", label: string, note: string) =>
    field(h, theme, {
      name: label,
      value: typed[name] ?? "",
      placeholder: "0",
      unit: "€",
      note: wrong[name] ? "Scrivi un importo, come 1.250 o 350,50." : note,
      wrong: wrong[name],
      change: (text) => Message.EditedDeclaration({ year, field: name, text }),
    });
  return card(h)
    .key("tax-return")
    .children(
      heading(h, theme, title, `${found.verdict} Serve a controllare quello vero.`),
      h.column
        .style({ rounded: 10, border: 1, border_color: theme.line })
        .children(
          amount("deductible", "Oneri deducibili", "Il rigo 13 del tuo 730-3"),
          h.div.key("line").style({ h: 1, flex_none: true, bg: theme.line }),
          amount(
            "credits",
            "Detrazioni per spese e affitto",
            "La somma dei righi da 28 a 33, 37 e 38: le detrazioni, non le spese",
          ),
        ),
      table(h, theme, found),
      h.column
        .style({ gap: 4, ...small, text_color: theme.muted })
        .children(found.notes.map((note) => h.div.key(note).children(note))),
    );
};
