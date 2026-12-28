import { fonte, fonteLimit, netOf } from "../domain/Analysis.ts";
import { brief } from "../domain/Brief.ts";
import { netTotal, paydays } from "../domain/Forecast.ts";
import { euroRounded, monthName, monthTitle, number } from "../domain/Format.ts";
import { type Place, searchPlaces } from "../domain/Places.ts";
import { monthly } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import { planned } from "./State.ts";
import { flowCard } from "./Summary.ts";
import type { Color, Theme } from "./Theme.ts";
import { button, card, type H, heading, small, space, toneOf } from "./Widgets.ts";

const field = (
  h: H,
  theme: Theme,
  options: {
    readonly name: string;
    readonly value: string;
    readonly unit?: string;
    readonly placeholder?: string;
    readonly note: string;
    readonly wrong?: boolean;
    readonly change: (text: string) => Message;
  },
) => {
  const { change, name, note, placeholder, unit, value, wrong } = options;
  return h.column
    .key(name)
    .style({ flex_1: true, min_w: 180, gap: 6 })
    .children(
      h.div.style({ text_size: 13, font_medium: true }).children(name),
      h.row
        .style({
          h: 34,
          px: 10,
          gap: 6,
          rounded: 8,
          border: 1,
          border_color: wrong ? theme.down : theme.line,
          bg: theme.background,
        })
        .children(
          h.input
            .label(name)
            .value(value)
            .placeholder(placeholder ?? "")
            .on("change", change)
            .style({ flex_1: true, min_w: 0, text_size: 14, text_color: theme.ink }),
          unit !== undefined &&
            h.div.style({ text_size: 13, text_color: theme.muted }).children(unit),
        ),
      h.div.style({ ...small, text_color: wrong ? theme.down : theme.muted }).children(note),
    );
};

const signed = (value: number) => (Math.round(value) > 0 ? "+" : "") + euroRounded(value);

const placeName = (place: Place) => `${place.town} (${place.province})`;

const NOTES = [
  "Festività, straordinari, rimborsi e 730 non si possono sapere prima, quindi non ci sono.",
  "Le aliquote sono quelle del 2026. Una nuova legge di bilancio può cambiarle.",
  "Le addizionali si pagano l'anno dopo, dove abitavi il 1° gennaio. Scegliendo un altro Comune vedi quanto pagheresti se ci abitassi già.",
  "Detrazioni per figli e familiari a carico non sono considerate.",
];

export const forecastView = (h: H, theme: Theme, model: Model) => {
  const plan = planned(model);
  const [first, last] = [plan?.months[0], plan?.months.at(-1)];
  if (plan === undefined || first === undefined || last === undefined) {
    return card(h, theme).children(
      heading(
        h,
        theme,
        "Previsione",
        model.payslips.at(-1)?.country === "es"
          ? "Per ora conosce solo le regole italiane, e la tua ultima busta paga è spagnola."
          : "Serve una busta paga in cui si legga lo stipendio.",
      ),
    );
  }
  const { changed, months, own, profile, unchanged, wrong } = plan;
  const { place } = profile;
  const { search } = model.plan;
  const usual = paydays(profile);
  const net = netTotal(months);
  const chosen = months.find((slip) => slip.key === model.ahead) ?? first;

  const past = model.payslips.slice(-12);
  const reference = changed
    ? { net: netTotal(unchanged), text: "rispetto a oggi" }
    : { net: netTotal(past), text: "rispetto agli ultimi 12 mesi" };
  const gain = net - reference.net;
  const comparable = changed || past.length === 12;

  // The next year in full, unless the forecast has only part of it.
  const year = last.month === 12 ? last.year : last.year - 1;
  const paid = fonte([...model.payslips, ...months], year);
  const over = paid.months.find((month) => month.paidSoFar > paid.limit);
  const overSlip = months.find((slip) => slip.key === over?.key);
  const income =
    [...model.payslips, ...months].findLast((slip) => slip.month === 12)?.taxable ?? null;

  const tile = (name: string, value: string, note: string, color: Color = theme.muted) =>
    h.column
      .key(name)
      .style({ flex_1: true, min_w: 170, gap: 4, whitespace_nowrap: true })
      .children(
        h.div.style({ ...small, text_color: theme.muted }).children(name),
        h.div.style({ text_size: 21, line_height: "28px", font_semibold: true }).children(value),
        h.div.style({ ...small, text_color: color }).children(note),
      );

  const found = search === null ? [] : searchPlaces(search);
  return h.column.style({ gap: space.cards, flex_none: true }).children(
    card(h, theme).children(
      h.div
        .style({ flex: true, items_start: true, justify_between: true, gap: 16 })
        .children(
          heading(
            h,
            theme,
            "E se cambiasse qualcosa?",
            "Parte dalle tue buste paga. Cambia un valore per vedere l'effetto sul netto.",
          ),
          (changed || wrong.ral || wrong.fonte || search !== null) &&
            button(h, theme, "Torna ai miei dati", Message.ClearedPlan()).children(
              "Torna ai miei dati",
            ),
        ),
      h.div.style({ flex: true, flex_wrap: true, gap: space.card }).children(
        field(h, theme, {
          name: "RAL",
          value: model.plan.ral ?? number(own.ral, 0),
          unit: "€",
          note: wrong.ral
            ? "Scrivi un importo, come 45.000."
            : `${euroRounded(usual.month)} lordi al mese${usual.december > 0 ? ", più la 13ª a dicembre" : ""}`,
          wrong: wrong.ral,
          change: (text) => Message.EditedSalary({ text }),
        }),
        field(h, theme, {
          name: "La tua quota Fon.Te.",
          value: model.plan.fonte ?? number(own.fonteRate),
          unit: "%",
          note: wrong.fonte
            ? "Scrivi una percentuale da 0 a 50."
            : profile.fonteRate === 0
              ? "Nessun versamento, nemmeno dall'azienda"
              : overSlip === undefined
                ? `Sotto il limite deducibile di ${euroRounded(fonteLimit(year))}`
                : `Oltre il limite deducibile da ${monthName(overSlip)}`,
          wrong: wrong.fonte,
          change: (text) => Message.EditedFonte({ text }),
        }),
        field(h, theme, {
          name: "Dove abiti",
          value: search ?? (place === null ? "" : placeName(place)),
          placeholder: "Cerca un Comune",
          note:
            search !== null && search !== "" && found.length === 0
              ? "Nessun Comune con questo nome."
              : place === null
                ? "Senza un Comune mancano le addizionali."
                : income === null
                  ? place.region
                  : `${place.region}. Sui redditi del ${year}: ${euroRounded(place.regional(income))} alla Regione, ${euroRounded(place.municipal(income))} al Comune.`,
          change: (text) => Message.SearchedTown({ text }),
        }),
      ),
      found.length > 0 &&
        h.div.style({ flex: true, flex_wrap: true, gap: space.controls }).children(
          found.map((town) =>
            button(
              h,
              theme,
              `${placeName(town)}, ${town.region}`,
              Message.ChoseTown({ id: town.id }),
            )
              .key(town.id)
              .children(`${placeName(town)}, ${town.region}`),
          ),
        ),
      h.div
        .style({
          flex: true,
          flex_wrap: true,
          gap: space.card,
          pt: space.parts,
          border_t: 1,
          border_color: theme.line,
        })
        .children(
          tile(
            "Netto medio al mese",
            euroRounded(net / months.length),
            changed
              ? `${signed(gain / months.length)} ${reference.text}`
              : `da ${euroRounded(Math.min(...months.map(netOf)))} a ${euroRounded(Math.max(...months.map(netOf)))}`,
            changed ? toneOf(theme, gain) : theme.muted,
          ),
          tile(
            "Netto in 12 mesi",
            euroRounded(net),
            comparable ? `${signed(gain)} ${reference.text}` : "",
            toneOf(theme, gain),
          ),
        ),
    ),
    card(h, theme).children(
      heading(
        h,
        theme,
        "I prossimi 12 mesi",
        `Da ${monthName(first)} a ${monthName(last)}. Clicca un mese per vederlo qui sotto.`,
      ),
      monthly(h, theme, months, chosen.key, (key) => Message.ChoseAhead({ key })),
    ),
    flowCard(
      h,
      theme,
      `${monthTitle(chosen)}, dal lordo al netto`,
      "Una stima: la busta paga vera può avere altre voci. Passa su una voce per sapere cos'è.",
      brief(chosen),
    ),
    card(h, theme).children(
      heading(h, theme, "Cosa tenere presente", ""),
      h.column
        .style({ gap: 6, text_size: 13, text_color: theme.muted })
        .children(NOTES.map((note) => h.div.key(note).children(note))),
    ),
  );
};
