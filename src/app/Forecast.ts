import { Schema } from "effect";
import { fundYear, lastMonths, netOf } from "../domain/Analysis.ts";
import { bonusBackEnds } from "../domain/BonusBack.ts";
import { brief } from "../domain/Brief.ts";
import { COUNTRIES } from "../domain/Countries.ts";
import type { After } from "../domain/Expected.ts";
import { costTotal, MOST_SALARY, netTotal, type Profile } from "../domain/Forecast.ts";
import { type ItalianProfile, paydays, type PlannedFund, tfrOn } from "../domain/ForecastItaly.ts";
import type { Regime, SpanishProfile } from "../domain/ForecastSpain.ts";
import {
  euroRounded,
  euroRoundedSigned,
  hidden,
  HIDDEN,
  hide,
  inMonth,
  monthName,
  monthTitle,
  number,
  percent,
} from "../domain/Format.ts";
import { toFund } from "../domain/Funds.ts";
import { Country, monthsIn, type Payslip } from "../domain/Payslip.ts";
import { type Place, searchPlaces } from "../domain/Places.ts";
import { monthly } from "./Charts.ts";
import { Message, type Model } from "./Model.ts";
import { receive } from "./Receive.ts";
import { planner, setting } from "./Planner.ts";
import { MOST, type Planned, planned } from "./State.ts";
import { flowCard } from "./Summary.ts";
import type { Theme } from "./Theme.ts";
import { button, card, controlStyle, type H, heading, picker, space, toneOf } from "./Widgets.ts";

export const field = (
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
    /** For a number: how far the arrows take it, and from where. */
    readonly step?: {
      readonly field: keyof typeof MOST;
      readonly value: number;
      readonly by: number;
    };
  },
) => {
  const { change, name, note, placeholder, step, unit, value, wrong } = options;
  // A figure isn't shown while figures are hidden, nor changed.
  const steps = hidden() ? undefined : step;
  const go = (field: keyof typeof MOST, by: number) => Message.SteppedPlan({ field, by });
  const around =
    steps === undefined
      ? h.el("div")
      : h
          .el("stepper")
          .prop("label", name)
          .prop("value", steps.value)
          .prop("step", steps.by)
          .prop("min", 0)
          .prop("max", MOST[steps.field])
          .on(
            "step",
            receive(Schema.Number, (times) => go(steps.field, times * steps.by)),
          );
  const arrow = (
    { by, field }: NonNullable<typeof steps>,
    verb: string,
    glyph: string,
    sign: number,
  ) =>
    h.button
      .key(glyph)
      .label(`${verb} ${name} di ${number(by)}${unit ?? ""}`)
      // The arrows on the keyboard do the same.
      .tabStop(false)
      .on("click", go(field, sign * by))
      .hover({ bg: theme.selected })
      .style({
        flex: true,
        items_center: true,
        justify_center: true,
        w: 18,
        h: 12,
        rounded: 3,
      })
      .children(
        h.svg
          .path(`icons/${glyph}.svg`)
          .style({ size: 11, flex_none: true, text_color: theme.muted }),
      );
  return setting(
    h,
    theme,
    name,
    note,
    around
      .prop("style", {
        flex: true,
        items_center: true,
        ...controlStyle(theme),
        ...(wrong && { border_color: theme.down }),
      })
      .children(
        // A figure isn't shown while figures are hidden, nor typed.
        unit !== undefined && hidden()
          ? h.div
              .style({
                flex_1: true,
                min_w: 0,
                text_size: 13,
                text_color: theme.muted,
              })
              .children(HIDDEN)
          : h.input
              .label(name)
              .value(value)
              .placeholder(placeholder ?? "")
              .on("change", change)
              .style({
                flex_1: true,
                min_w: 0,
                text_size: 13,
                text_color: theme.ink,
              }),
        unit !== undefined &&
          h.div.style({ text_size: 13, text_color: theme.muted }).children(unit),
        steps !== undefined &&
          h.column
            .style({ flex_none: true, mr: -5 })
            .children(
              arrow(steps, "Aumenta", "chevron-up", 1),
              arrow(steps, "Riduci", "chevron-down", -1),
            ),
      ),
    wrong,
  );
};

const choice = (
  h: H,
  theme: Theme,
  name: string,
  note: string,
  choices: Parameters<typeof picker>[3],
  otherwise?: string,
) => setting(h, theme, name, note, picker(h, theme, name, choices, otherwise));

/** The lowest and highest, or that they are the same as far as anyone can see. */
export const rangeOf = (amounts: ReadonlyArray<number>) => {
  const [lowest, highest] = [Math.min(...amounts), Math.max(...amounts)];
  if (lowest === highest) return "uguale ogni mese";
  // By the amounts, not as they are written: hidden, they are all written the same.
  return Math.round(lowest) === Math.round(highest)
    ? "quasi uguale ogni mese"
    : `da ${euroRounded(lowest)} a ${euroRounded(highest)}`;
};

const placeName = (place: Place) => `${place.town} (${place.province})`;

const NOTES: Record<Country, ReadonlyArray<string>> = {
  it: [
    "Festività, straordinari, rimborsi e 730 non si possono sapere prima, quindi non ci sono.",
    "Le aliquote sono quelle del 2026 e del 2027. Solo nel 2027 lo scaglione del 33% arriva a 55.000 €: dal 2028 torna a 50.000 €, se una nuova legge non lo cambia.",
    "Le soglie dei contributi sono ancora quelle del 2026: l'INPS dà quelle del 2027 a inizio anno. Contano solo sopra i 56.000 € di stipendio, e per pochi euro.",
    "Le addizionali si pagano l'anno dopo, dove abitavi il 1° gennaio. Scegliendo un altro Comune vedi quanto pagheresti se ci abitassi già.",
    "Detrazioni per figli e familiari a carico non sono considerate.",
  ],
  es: [
    "Straordinari, bonus e rimborsi non si possono sapere prima, quindi non ci sono.",
    "Le aliquote sono quelle del 2026 e del 2027. Quelle degli anni dopo non si sanno ancora.",
    "I contributi del 2027 vengono dalla bozza dell'ordinanza del ministero: quelli definitivi possono cambiare di poco.",
    "La legge Beckham, o regime impatriati spagnolo, è per chi si trasferisce in Spagna per lavoro. Va chiesta con il modello 149, entro sei mesi dall'inizio del lavoro. Oltre 600.000 € l'anno l'aliquota è del 47%.",
    "La legge Beckham vale dal primo anno solare con più di 183 giorni in Spagna, e per i cinque dopo. Chi arriva nella seconda metà dell'anno di solito parte quindi dall'anno successivo.",
    "Nel regime ordinario figli e familiari a carico non sono considerati. Paesi Baschi e Navarra hanno regole loro, che qui non ci sono.",
  ],
};
const ELSEWHERE = "Per l'altro Paese i conti sono quelli di chi ci lavora già da qualche anno.";
const COST =
  "Il costo per l'azienda è una stima: stipendio, contributi, assicurazione per un lavoro d'ufficio e, in Italia, TFR e quota dell'azienda al fondo pensione.";
const SAVED =
  "La tua quota al fondo pensione abbassa il netto, ma non è persa: per confrontare solo le tasse, mettila a zero.";

/** What only the Italian side of a comparison has. */
const tfrNote = (own: Profile, profile: Profile) => {
  const { ral } = profile.country === "it" ? profile : own;
  return `In Italia il costo comprende il TFR, circa ${euroRounded(tfrOn(ral))} l'anno. È tuo, ma lo ricevi a fine lavoro o nel fondo pensione, quindi non è nel netto. In Spagna non c'è.`;
};

/** Payslips don't say when the installments end, so it's worth telling what's assumed. */
const backNote = (ends: After) =>
  `Stai restituendo a rate dei bonus fiscali che non ti spettavano. Per legge le rate sono 8 o 10, a seconda del bonus: l'ultima dovrebbe essere ${inMonth(ends)}.`;

/** What the salary comes to in a month. */
const payNote = (profile: Profile) => {
  if (profile.country === "es") {
    const telework =
      profile.telework > 0 ? `, più ${euroRounded(profile.telework)} di telelavoro` : "";
    return `${euroRounded(profile.ral / 12)} lordi al mese${telework}`;
  }
  const { december, month } = paydays(profile);
  return `${euroRounded(month)} lordi al mese${december > 0 ? ", più la 13ª a dicembre" : ""}`;
};

/** Where the job is. The rest of the plan depends on it. */
const countryChoice = (h: H, theme: Theme, { own, profile }: Planned) =>
  choice(
    h,
    theme,
    "Dove lavori",
    profile.country === own.country
      ? "Come nella tua ultima busta paga"
      : "Come se ci lavorassi da tempo",
    Country.literals.map((country) => ({
      name: COUNTRIES[country].name,
      selected: country === profile.country,
      message: Message.ChoseCountry({ country }),
    })),
  );

/** Where the salary of the job in the other country comes from. A salary found for a net
 * gives at least that, and what is typed only counts when it makes sense. */
export const salaryNote = ({ cost, keeps, net, ral }: Model["plan"], wrong: Planned["wrong"]) => {
  if (keeps === "cost") return "L'azienda spende come oggi, la RAL cambia";
  if (keeps === "net") {
    return wrong.reach
      ? "Nessuna RAL dà il netto di oggi"
      : "La RAL cambia, per dare almeno il netto di oggi";
  }
  if (net !== null && !wrong.net && !wrong.reach) {
    return "La RAL è quella che dà almeno il netto che hai scritto";
  }
  if (cost !== null && !wrong.cost) return "La RAL è quella che costa quanto hai scritto";
  return ral !== null && !wrong.ral
    ? "La RAL è quella che hai scritto"
    : "La RAL resta quella di oggi";
};

/** What makes the job in the other country comparable with today's. */
const keepsChoice = (h: H, theme: Theme, plan: Model["plan"], wrong: Planned["wrong"]) => {
  const { cost, keeps, net, ral } = plan;
  return choice(
    h,
    theme,
    "A parità di",
    salaryNote(plan, wrong),
    [
      {
        name: "RAL",
        selected: keeps === null && ral === null && net === null && cost === null,
        message: Message.ChoseKeeps({ keeps: null }),
      },
      {
        name: "Netto",
        selected: keeps === "net",
        message: Message.ChoseKeeps({ keeps: "net" }),
      },
      {
        name: "Costo per l'azienda",
        selected: keeps === "cost",
        message: Message.ChoseKeeps({ keeps: "cost" }),
      },
    ],
    "Importo scritto da te",
  );
};

/** What a share comes to: who else pays, or how close it is to the deductible limit. */
const fundNote = (
  { alone, rate }: PlannedFund,
  limit: number | null,
  over: Payslip | undefined,
  elsewhere: boolean,
) => {
  if (rate === 0) {
    if (alone.employerRate > 0) return "Versa solo l'azienda";
    return alone.tfrRate > 0
      ? "Solo il TFR, senza la quota dell'azienda"
      : "Nessun versamento, nemmeno dall'azienda";
  }
  if (limit === null) return "Questo fondo non ha un limite deducibile";
  if (over === undefined) return `Sotto il limite deducibile di ${euroRounded(limit)}`;
  return elsewhere
    ? `Oltre il limite deducibile di ${euroRounded(limit)}`
    : `Oltre il limite deducibile da ${monthName(over)}`;
};

const italianFields = (
  h: H,
  theme: Theme,
  model: Model,
  { months, own, wrong }: Planned,
  { fund, place }: ItalianProfile,
) => {
  const { search } = model.plan;
  const found = search === null ? [] : searchPlaces(search);
  const elsewhere = own.country !== "it";
  const last = months.at(-1);
  // The next year in full, unless the forecast has only part of it. In another country
  // every year is the same, so any 12 months make one.
  const year = last === undefined || last.month === 12 ? (last?.year ?? 0) : last.year - 1;
  const paid = fundYear(
    elsewhere ? months.map((slip) => ({ ...slip, year })) : [...model.payslips, ...months],
    year,
  );
  const { limit } = paid;
  const over = paid.months.find((month) => limit !== null && month.countedSoFar > limit);
  const overSlip = months.find((slip) => slip.key === over?.key);
  const income = months.findLast((slip) => slip.month === 12)?.taxable ?? null;
  return {
    fields: [
      field(h, theme, {
        name:
          fund.name === null
            ? "La tua quota al fondo pensione"
            : `La tua quota ${toFund(fund.name)}`,
        value: model.plan.fundRate ?? number(fund.rate),
        unit: "%",
        note: wrong.fundRate
          ? "Scrivi una percentuale da 0 a 50."
          : fundNote(fund, limit, overSlip, elsewhere),
        wrong: wrong.fundRate,
        change: (text) => Message.EditedFundRate({ text }),
        step: { field: "fundRate", value: fund.rate, by: 1 },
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
    ],
    towns: found,
  };
};

const REGIMES: ReadonlyArray<readonly [Regime, string]> = [
  ["ordinary", "Ordinario"],
  ["special", "Legge Beckham"],
];

const regimeChoice = (h: H, theme: Theme, { months }: Planned, { regime }: SpanishProfile) => {
  const rate = months.at(-1)?.taxRate ?? null;
  return choice(
    h,
    theme,
    "Regime fiscale",
    regime === "special"
      ? hide("Per chi si trasferisce: IRPF fissa al 24%")
      : `Aliquota IRPF secondo il reddito${rate === null ? "" : `: ${percent(rate)}`}`,
    REGIMES.map(([value, name]) => ({
      name,
      selected: value === regime,
      message: Message.ChoseRegime({ regime: value }),
    })),
  );
};

export const forecastView = (h: H, theme: Theme, model: Model) => {
  const plan = planned(model);
  const [first, last] = [plan?.months[0], plan?.months.at(-1)];
  if (plan === undefined || first === undefined || last === undefined) {
    return card(h).children(
      heading(h, theme, "Previsione", "Serve una busta paga in cui si legga lo stipendio."),
    );
  }
  const { changed, months, own, profile, raise, unchanged, wrong } = plan;
  const net = netTotal(months);
  const cost = costTotal(months);
  const extraCost = cost - costTotal(unchanged);
  const chosen = months.find((slip) => slip.key === model.ahead) ?? first;

  const nets = months.map(netOf);

  const past = lastMonths(model.payslips, 12);
  const reference = changed
    ? { net: netTotal(unchanged), text: "rispetto a oggi" }
    : { net: netTotal(past), text: "rispetto agli ultimi 12 mesi" };
  const gain = net - reference.net;
  const comparable = changed || monthsIn(past) === 12;
  // A salary found for a net gives it to the euro, not to the cent.
  const same = changed && Math.abs(gain) < 1;

  const { fields, towns } =
    profile.country === "it"
      ? italianFields(h, theme, model, plan, profile)
      : { fields: [regimeChoice(h, theme, plan, profile)], towns: [] };
  const elsewhere = profile.country !== own.country;
  const ends = bonusBackEnds(model.payslips);
  const notes = [
    ...(elsewhere ? [ELSEWHERE] : []),
    ...(elsewhere && profile.country === "it" && profile.fund.rate > 0 ? [SAVED] : []),
    ...(elsewhere ? [tfrNote(own, profile)] : []),
    ...(ends && profile.country === "it" ? [backNote(ends)] : []),
    ...NOTES[profile.country],
    COST,
  ];
  // Each of them follows the others, until it's typed.
  const asked = model.plan.net !== null;
  const salary = [
    field(h, theme, {
      name: "RAL",
      value: model.plan.ral ?? number(profile.ral, 0),
      unit: "€",
      note: wrong.ral ? "Scrivi un importo, come 45.000." : payNote(profile),
      wrong: wrong.ral,
      change: (text) => Message.EditedSalary({ text }),
      step: { field: "ral", value: profile.ral, by: 1000 },
    }),
    field(h, theme, {
      name: "Netto al mese",
      value: model.plan.net ?? number(net / months.length, 0),
      unit: "€",
      note: wrong.net
        ? "Scrivi un importo, come 3.000."
        : asked && wrong.reach
          ? `Nessuna RAL fino a ${euroRounded(MOST_SALARY)} lo dà.`
          : asked
            ? `Serve una RAL di ${euroRounded(profile.ral)}`
            : "In media. Scrivilo per trovare la RAL.",
      wrong: wrong.net || (asked && wrong.reach),
      change: (text) => Message.EditedNet({ text }),
      step: { field: "net", value: Math.round(net / months.length), by: 100 },
    }),
    field(h, theme, {
      name: "Costo per l'azienda",
      value: model.plan.cost ?? number(cost, 0),
      unit: "€",
      note: wrong.cost
        ? "Scrivi un importo, come 60.000."
        : model.plan.cost !== null
          ? `Dà una RAL di ${euroRounded(profile.ral)}`
          : profile.country === "it"
            ? "In 12 mesi, con contributi e TFR."
            : "In 12 mesi, con i contributi.",
      wrong: wrong.cost,
      change: (text) => Message.EditedCost({ text }),
      step: { field: "cost", value: Math.round(cost), by: 1000 },
    }),
  ];
  // Even a value that makes no difference stays when new payslips come.
  const reset =
    Object.values(model.plan).some((value) => value !== null) &&
    button(h, theme, "Torna ai miei dati", Message.ClearedPlan()).children("Torna ai miei dati");
  const outcomes = {
    average: {
      name: "Netto medio al mese",
      value: euroRounded(net / months.length),
      note: same
        ? "come oggi"
        : changed
          ? `${euroRoundedSigned(gain / months.length)} ${reference.text}`
          : rangeOf(nets),
      color: changed && !same ? toneOf(theme, gain) : theme.muted,
    },
    year: {
      name: "Netto in 12 mesi",
      value: euroRounded(net),
      note: same ? "come oggi" : comparable ? `${euroRoundedSigned(gain)} ${reference.text}` : "",
      color: same ? theme.muted : toneOf(theme, gain),
    },
    cost: {
      name: "Costo per l'azienda in 12 mesi",
      value: euroRounded(cost),
      note: !changed
        ? `Il ${percent(Math.round((net / cost) * 100))} è il tuo netto`
        : Math.abs(extraCost) < 1
          ? "come oggi"
          : `${euroRoundedSigned(extraCost)} rispetto a oggi`,
      color: theme.muted,
    },
    raise: {
      name: `Di ${euroRounded(raise.by)} di RAL in più`,
      value: euroRounded(raise.net),
      note:
        raise.fund >= 1 ? `netti, più ${euroRounded(raise.fund)} al tuo fondo` : "netti in 12 mesi",
      color: theme.muted,
    },
  };
  return h.column.style({ gap: space.cards, flex_none: true }).children(
    planner(h, theme, {
      settings: [
        countryChoice(h, theme, plan),
        ...(elsewhere ? [keepsChoice(h, theme, model.plan, wrong)] : []),
        ...salary,
        ...fields,
      ],
      towns,
      reset,
      outcomes: [outcomes.average, outcomes.year, outcomes.cost, outcomes.raise],
    }),
    card(h).children(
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
    card(h).children(
      heading(h, theme, "Cosa tenere presente", ""),
      h.column
        .style({ gap: 6, text_size: 13, text_color: theme.muted })
        // Some are about the law, with its figures written in them.
        .children(notes.map((note, i) => h.div.key(String(i)).children(hide(note)))),
    ),
  );
};
