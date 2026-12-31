// The "Certificazione Unica" of a year, on the year's page: what each employer certified,
// beside what its payslips add up to.

import {
  asides,
  type Certificate,
  type Certified,
  certified,
  onlyFees,
  verdict,
} from "../domain/Certificate.ts";
import { euro, euroSigned } from "../domain/Format.ts";
import { round } from "../domain/Payslip.ts";
import { Message, type Model } from "./Model.ts";
import type { Color, Theme } from "./Theme.ts";
import { button, card, cell, type H, heading, icon, small } from "./Widgets.ts";

const COLUMN = 130;

const one = (h: H, theme: Theme, model: Model, certificate: Certificate) => {
  const found = certified(certificate, model.payslips);
  const { good, text } = verdict(certificate, found);
  // Payslips have the name as it is said. The form has the one of the registry.
  const name =
    found.slips.find((slip) => slip.employer?.name)?.employer?.name ??
    certificate.employer.name ??
    certificate.employer.id;
  const beside = (cells: readonly [string, string, string, string], color?: Color) => [
    cell(h, cells[2], COLUMN),
    cell(h, cells[3], COLUMN).style(color === undefined ? {} : { text_color: color }),
  ];
  // A fee has no payslips, so it has no columns for them.
  const alone = onlyFees(certificate);
  const line = (cells: readonly [string, string, string, string], color?: Color) =>
    h.row
      .style({ py: 8, border_t: 1, border_color: theme.line })
      .children(
        cell(h, cells[0]),
        cell(h, cells[1], COLUMN),
        ...(alone ? [] : beside(cells, color)),
      );
  const result = ({ agrees, certified: amount, payslips }: Certified) =>
    agrees === null || payslips === null
      ? (["–", theme.muted] as const)
      : agrees
        ? (["torna", theme.up] as const)
        : ([euroSigned(round(payslips - amount)), theme.down] as const);
  const notes = [...new Set(found.rows.flatMap(({ note }) => (note === "" ? [] : note)))];
  return h.column
    .key(certificate.hash)
    .style({ gap: 10 })
    .children(
      h.row.style({ justify_between: true, items_start: true, gap: 16 }).children(
        h.column.style({ gap: 2, min_w: 0 }).children(
          h.div.style({ text_size: 13, font_medium: true }).children(name),
          h.row
            .style({
              gap: 5,
              ...small,
              text_color: good === false ? theme.down : theme.muted,
            })
            .children(
              good !== null &&
                icon(h, good ? "check" : "triangle-alert", good ? theme.up : theme.down),
              text,
            ),
        ),
        button(
          h,
          theme,
          `Apri la CU di ${name}`,
          Message.OpenedCertificate({ file: certificate.file }),
        )
          .tooltip(certificate.file)
          .children("Apri il PDF"),
      ),
      h.column.style({ text_size: 13 }).children(
        line(["", "Nella CU", "Nelle buste paga", ""]).style({
          border_t: 0,
          pt: 0,
          font_medium: true,
          text_color: theme.muted,
        }),
        ...found.rows.map((row) => {
          const [mark, color] = result(row);
          return line(
            [row.name, euro(row.certified), row.payslips === null ? "–" : euro(row.payslips), mark],
            color,
          ).key(row.name);
        }),
      ),
      [...notes, ...asides(certificate)].length > 0 &&
        h.column
          .style({ gap: 4, ...small, text_color: theme.muted })
          .children(
            [...notes, ...asides(certificate)].map((note) => h.div.key(note).children(note)),
          ),
    );
};

/** The year's certificates, one after the other. Nothing when the folder has none. */
export const certificates = (h: H, theme: Theme, model: Model, year: number) => {
  const found = model.certificates.filter((certificate) => certificate.year === year);
  if (found.length === 0) {
    // A year of Italian payslips that is over has a certificate somewhere: the form comes
    // in March. Nothing says that the app reads it but this.
    const italian = model.payslips.some((slip) => slip.year === year && slip.country === "it");
    const over = model.payslips.some((slip) => slip.year > year);
    return (
      italian &&
      over &&
      card(h)
        .key("certificates")
        .children(
          heading(
            h,
            theme,
            `Certificazione Unica ${year + 1}`,
            `Aggiungi il PDF della CU del ${year} come fai con una busta paga: l'app la mette accanto alle buste paga, importo per importo.`,
          ),
        )
    );
  }
  return card(h)
    .key("certificates")
    .children(
      heading(
        h,
        theme,
        `Certificazione Unica ${year + 1}`,
        found.every(onlyFees)
          ? `I compensi certificati per il ${year}.`
          : `Quello che ${found.length === 1 ? "il datore di lavoro ha" : found.some(onlyFees) ? "chi ti ha pagato ha" : "i datori di lavoro hanno"} certificato per il ${year}, accanto a quello che dicono le buste paga.`,
      ),
      h.column
        .style({ gap: 28 })
        .children(found.map((certificate) => one(h, theme, model, certificate))),
    );
};
