import { fundYear, type Month, monthsOf, split, years } from "../domain/Analysis.ts";
import { COUNTRIES, wordsOf } from "../domain/Countries.ts";
import { euro, euroRounded, hours, months, number, percent } from "../domain/Format.ts";
import { fundOf, fundTitle, toFund } from "../domain/Funds.ts";
import { monthKey, type Payslip, sum } from "../domain/Payslip.ts";
import { columns } from "./Charts.ts";
import { checks } from "./Checks.ts";
import { hero, money } from "./Money.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import { card, cell, type H, heading, picker, small, space } from "./Widgets.ts";

/** A chart's heading, with its latest value beside it. */
const latestOf = (h: H, theme: Theme, title: string, note: string, value: string, detail: string) =>
  h.div
    .style({ flex: true, items_start: true, justify_between: true, gap: 16 })
    .children(
      heading(h, theme, title, note),
      h.column
        .style({ flex_none: true, items_end: true, gap: 3, whitespace_nowrap: true })
        .children(
          h.div.style({ text_size: 17, line_height: "20px", font_semibold: true }).children(value),
          h.div.style({ ...small, text_color: theme.muted }).children(detail),
        ),
    );

const fundCard = (h: H, theme: Theme, slips: ReadonlyArray<Payslip>, year: number) => {
  const { counted, fund, limit, months, over, paid } = fundYear(slips, year);
  const against =
    over === null
      ? ""
      : over > 0
        ? `, ${euro(over)} oltre il limite`
        : `, ${euro(-over)} sotto il limite`;
  const part = limit === null || counted === paid ? "" : `, ${euro(counted)} contano per il limite`;
  const note = `Nel ${year} versati ${euro(paid)} senza TFR${part}${against}.`;
  const rate = slips.at(-1)?.fund?.rate ?? null;
  return card(h)
    .style({ flex_1: true, min_w: 0 })
    .children(
      latestOf(
        h,
        theme,
        `${fundTitle(fund)}${limit === null ? ", senza limite deducibile" : " e limite deducibile"}`,
        note,
        rate === null ? "–" : percent(rate),
        "la tua quota",
      ),
      columns(
        h,
        theme,
        monthsOf(slips).flatMap((month) => {
          // A month's payslips add up, and the last one tells the year so far.
          const own = months.filter(({ key }) => month.payslips.some((slip) => slip.key === key));
          const last = own.at(-1);
          if (last === undefined) return [];
          const paid = (part: "employee" | "employer" | "tfr") =>
            sum(own.map((entry) => entry[part]));
          // Without a limit, everything is within it.
          const shown = limit === null ? last.paidSoFar : last.countedSoFar;
          const within = Math.min(shown, limit ?? Infinity);
          return {
            month,
            parts: [
              { value: within, color: theme.fund },
              { value: shown - within, color: theme.down },
            ],
            details: [
              ...(limit === null
                ? []
                : [{ name: "Entro il limite", value: euro(within), color: theme.fund }]),
              ...(shown > within
                ? [
                    {
                      name: "Oltre il limite",
                      value: euro(shown - within),
                      color: theme.down,
                    },
                  ]
                : []),
              { name: "Da inizio anno, senza TFR", value: euro(last.paidSoFar), strong: true },
              { name: "Nel mese, da te", value: euro(paid("employee")) },
              { name: "Nel mese, dall'azienda", value: euro(paid("employer")) },
              { name: "Nel mese, TFR", value: euro(paid("tfr")) },
            ],
          };
        }),
        {
          height: 170,
          format: euroRounded,
          ...(limit !== null && {
            limit: { value: limit, text: `Limite ${euroRounded(limit)}` },
          }),
        },
      ),
    );
};

/** One value per month: columns, or a line labelled where it changes. */
const history = (
  h: H,
  theme: Theme,
  payslips: ReadonlyArray<Payslip>,
  name: string,
  valueOf: (month: Month) => number | null,
  color: Color,
  format: (value: number) => string,
  options: { readonly line?: boolean; readonly names?: number } = {},
) => {
  const known = monthsOf(payslips).flatMap((month) => {
    const value = valueOf(month);
    return value === null ? [] : { month, value };
  });
  const highest = Math.max(...known.map(({ value }) => value));
  return columns(
    h,
    theme,
    known.map(({ month, value }, i) => {
      const previous = known[i - 1]?.value;
      const changed = previous === undefined || Math.abs(value - previous) > highest * 0.02;
      return {
        month,
        parts: [{ value: Math.max(0, value), color }],
        details: [{ name, value: format(value), color }],
        ...(options.line && changed && { label: format(value) }),
      };
    }),
    { height: 170, format, names: options.names ?? 24, ...(options.line && { line: color }) },
  );
};

/** The years side by side, or one year with what each employer paid. */
const totals = (h: H, theme: Theme, { payslips, splitYear }: Model) => {
  const all = years(payslips);
  const shared = all.filter(({ employers }) => employers.length > 1);
  const chosen = shared.find(({ year }) => year === splitYear);
  const columns =
    chosen === undefined
      ? all.map((year) => ({ ...year, name: `${year.year}`, note: months(year.months) }))
      : [
          ...chosen.employers.map((job) => ({
            ...job,
            name: job.employer ?? "Datore di lavoro",
            note: `${COUNTRIES[job.country].name}, ${months(job.months)}`,
          })),
          { ...chosen, name: `Totale ${chosen.year}`, note: months(chosen.months) },
        ];
  // Every year has the same categories.
  const rows =
    chosen === undefined
      ? (all[0]?.categories ?? []).map(({ label }, i) => ({
          label,
          amounts: all.map((year) => year.categories[i]?.amount ?? 0),
        }))
      : split(chosen);
  const withFund =
    chosen === undefined
      ? payslips.some((slip) => COUNTRIES[slip.country].fund)
      : chosen.employers.some((job) => job.fundEmployer !== null || job.fundTfr !== null);
  const to = toFund(chosen === undefined ? fundOf(payslips) : chosen.fund);
  const width = chosen === undefined ? 130 : Math.min(190, 680 / columns.length);
  const line = (name: string, amounts: ReadonlyArray<number | null>) =>
    h.row
      .style({ py: 8, border_b: 1, border_color: theme.line })
      .children(
        cell(h, name),
        ...amounts.map((amount) => cell(h, amount === null ? "–" : euro(amount), width)),
      );
  const last = { border_b: 0, pb: 0 } as const;
  const choices = [
    { name: "Tutti", selected: !chosen, message: Message.SplitYear({ year: null }) },
    ...shared.toReversed().map((year) => ({
      name: `${year.year}`,
      selected: year === chosen,
      message: Message.SplitYear({ year: year.year }),
    })),
  ];

  return card(h).children(
    h.div
      .style({ flex: true, items_start: true, justify_between: true, gap: 16 })
      .children(
        heading(
          h,
          theme,
          "Totali per anno",
          shared.length > 0
            ? "Scegli un anno per vedere quanto viene da ogni datore di lavoro."
            : "",
        ),
        shared.length > 0 && picker(h, theme, "Anno", choices, "", { w: 144, h: 28 }),
      ),
    h.column.style({ text_size: 13 }).children(
      h.row.style({ pb: 8, border_b: 1, border_color: theme.line }).children(
        cell(h, ""),
        ...columns.map(({ name, note }, i) =>
          h.column
            .key(`${i}`)
            .style({ w: width, flex_none: true, items_end: true, pl: 12 })
            .children(
              h.div.style({ max_w: "100%", truncate: true, font_semibold: true }).children(name),
              h.div.style({ ...small, text_color: theme.muted }).children(note),
            ),
        ),
      ),
      ...rows.map(({ amounts, label }) => line(label, amounts)),
      line(
        "Netto",
        columns.map(({ net }) => net),
      ).style({ font_semibold: true, ...(!withFund && last) }),
      ...(withFund
        ? [
            line(
              `Versato in più ${to} dall'azienda`,
              columns.map(({ fundEmployer }) => fundEmployer),
            ).style({ text_color: theme.muted }),
            line(
              `TFR versato ${to}`,
              columns.map(({ fundTfr }) => fundTfr),
            ).style({ text_color: theme.muted, ...last }),
          ]
        : []),
    ),
  );
};

/** The yearly salary of a month: the new job's, when two of them overlap. */
const salaryOf = ({ payslips }: Month) =>
  payslips.findLast((slip) => slip.ral !== null)?.ral ?? null;

/** The hours of holiday left with every employer of a month. Null when no payslip says. */
const leaveOf = ({ payslips }: Month) => {
  const known = payslips.flatMap(({ leave }) => (leave === null ? [] : [leave]));
  return known.length === 0 ? null : sum(known);
};

export const overview = (h: H, theme: Theme, model: Model) => {
  const { payslips } = model;
  const latest = payslips.at(-1);
  if (latest === undefined) return h.div;
  const { leave } = latest;
  const salary = wordsOf(payslips)?.salary ?? "Lordo mensile × le mensilità del contratto.";
  // The last payslips of the old job overlap with the new one's, whose salary counts.
  const salaried = payslips.filter(
    (slip, i) =>
      slip.ral !== null &&
      !payslips.slice(i + 1).some((next) => next.ral !== null && monthKey(next) === monthKey(slip)),
  );
  const thisYear = payslips.filter(
    (slip) => slip.year === latest.year && COUNTRIES[slip.country].fund,
  );

  return h.column.style({ gap: space.cards, flex_none: true }).children(
    checks(h, theme, model),
    hero(h, theme, payslips, latest),
    money(h, theme, model),
    h.div.style({ flex: true, gap: 48, flex_none: true }).children(
      thisYear.length > 0 && fundCard(h, theme, thisYear, latest.year),
      card(h)
        .style({ flex_1: true, min_w: 0 })
        .children(
          heading(h, theme, "Retribuzione annua lorda (RAL)", salary),
          history(h, theme, salaried, "RAL", salaryOf, theme.net, euroRounded, {
            line: true,
            names: 12,
          }),
        ),
    ),
    // Spanish payslips don't say.
    payslips.some((slip) => slip.leave !== null) &&
      card(h).children(
        latestOf(
          h,
          theme,
          "Ore di ferie residue",
          "8 ore sono 1 giorno.",
          leave === null ? "–" : hours(leave),
          leave === null ? "" : `circa ${number(leave / 8, 1)} giorni`,
        ),
        history(h, theme, payslips, "Ferie residue", leaveOf, theme.social, hours),
      ),
    totals(h, theme, model),
  );
};
