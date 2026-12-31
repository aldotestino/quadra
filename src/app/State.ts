import { before, netOf, read, rowsOf, total, yearsOf } from "../domain/Analysis.ts";
import type { Request, Status } from "../domain/Control.ts";
import { type DeelStatus, summary } from "../domain/Deel.ts";
import {
  costTotal,
  forecast,
  MOST_SALARY,
  netTotal,
  type Profile,
  profileOf,
  salaryCosting,
  salaryGiving,
  sameProfile,
} from "../domain/Forecast.ts";
import { certificateTitle, whereabouts } from "../domain/Certificate.ts";
import { filedTitle } from "../domain/Filed.ts";
import { csvFile, lineRows } from "../domain/Export.ts";
import { euro, monthName, monthTitle, number, typedAmount, withHidden } from "../domain/Format.ts";
import { plan } from "../domain/Import.ts";
import { find } from "../domain/Lines.ts";
import {
  arrived,
  certificatesArrived,
  differs,
  findSubject,
  glance,
  type Subject,
  unreadable,
} from "../domain/News.ts";
import type { Regime } from "../domain/ForecastSpain.ts";
import { Country, type Payslip, round, sameEmployer, sum } from "../domain/Payslip.ts";
import type { Extraction } from "../domain/Pdf.ts";
import { placeById } from "../domain/Places.ts";
import { useOf } from "../domain/Plugin.ts";
import { taxReturn } from "../domain/TaxReturn.ts";
import {
  type Action,
  type AgentId,
  type DeclaredAmount,
  type DeelImport,
  type Model,
  NO_DECLARATION,
  NO_LINES,
  type Notice,
  type Settings,
  type Typed,
  type UpdateCheck,
} from "./Model.ts";

// How the model changes. Pure functions, so tests need no window.

export const indexOf = (model: Model, key: string | null) =>
  model.payslips.findIndex((slip) => slip.key === key);

export const selected = (model: Model): Payslip | undefined =>
  model.payslips[indexOf(model, model.month)];

export const compared = (model: Model): Payslip | undefined =>
  model.payslips[indexOf(model, model.compareWith)];

export const toggleYear = (model: Model, year: number): Model => ({
  ...model,
  openYears: model.openYears.includes(year)
    ? model.openYears.filter((open) => open !== year)
    : [...model.openYears, year],
});

/** The year whose recap is shown: the chosen one, or the latest when it has no payslips. */
export const shownYear = (model: Model): number | undefined => {
  const years = yearsOf(model.payslips);
  return years.find((year) => year === model.year) ?? years.at(-1);
};

/** Shows a year's recap, with its months in the sidebar. */
export const showYear = (model: Model, year: number): Model => ({
  ...(model.openYears.includes(year) ? model : toggleYear(model, year)),
  view: "year",
  year,
});

const stepYear = (model: Model, by: number): Model => {
  const years = yearsOf(model.payslips);
  const next = years[years.findIndex((year) => year === shownYear(model)) + by];
  return next === undefined ? model : showYear(model, next);
};

/** Whether a view is about one month. */
export const isMonthly = (view: Model["view"]) =>
  view === "summary" || view === "changes" || view === "pdf";

/** Selects a payslip and compares it with the one before it. */
export const select = (model: Model, key: string): Model => {
  const slip = model.payslips[indexOf(model, key)];
  if (slip === undefined) return model;
  return {
    ...(model.openYears.includes(slip.year) ? model : toggleYear(model, slip.year)),
    month: key,
    compareWith: before(model.payslips, slip)?.key ?? null,
    item: null,
    page: model.month === key ? model.page : 0,
    view: isMonthly(model.view) ? model.view : "changes",
  };
};

/** The page of the lines: all of them, the ones that the search leaves, by kind as the
 * list has them, and the one whose story is told. That is the chosen one while the search
 * leaves it, else the first. */
export const shownLines = (model: Model) => {
  const { all, kinds, listed } = find(model.payslips, model.lines.search);
  const chosen = listed.find((line) => line.key === model.lines.chosen) ?? listed[0];
  // The list as it is drawn, each kind's name before its lines, and where the chosen
  // line is in it: what the list needs to bring it into sight.
  const rows = kinds.flatMap(([category, name]) => {
    const lines = listed.filter((line) => line.category === category);
    return lines.length === 0 ? [] : [{ kind: category, name }, ...lines];
  });
  const at = chosen === undefined ? -1 : rows.indexOf(chosen);
  return { kinds, all, listed, chosen, rows, at };
};

/** Moves to the line below the one shown, or above it. */
export const stepLine = (model: Model, by: number): Model => {
  const { chosen, listed } = shownLines(model);
  const next = chosen === undefined ? undefined : listed[listed.indexOf(chosen) + by];
  return next === undefined ? model : { ...model, lines: { ...model.lines, chosen: next.key } };
};

/** Opens a payslip on its PDF, at one of its lines. */
export const openEntry = (model: Model, key: string, index: number): Model =>
  indexOf(model, key) < 0 ? model : { ...select(model, key), view: "pdf", item: index };

export const stepMonth = (model: Model, by: number): Model => {
  if (model.view === "forecast") return stepAhead(model, by);
  if (model.view === "year") return stepYear(model, by);
  // The list goes down, and the months in the sidebar go up.
  if (model.view === "lines") return stepLine(model, -by);
  const next = model.payslips[Math.max(0, indexOf(model, model.month)) + by];
  return next === undefined ? model : select(model, next.key);
};

const typed = (text: string | null, most: number, decimals: boolean) => {
  if (text === null) return undefined;
  const plain = decimals ? text.replace(",", ".") : text.replace(/[.\s€]/g, "");
  const value = Number(plain);
  return plain.trim() !== "" && value >= 0 && value <= most ? value : undefined;
};

/** An amount as people write one, as the command reads it too. */
const amountOf = (text: string | null) => {
  const value = text === null ? undefined : typedAmount(text);
  return value !== undefined && value <= MOST_SALARY ? value : undefined;
};

/** What was typed for a year's 730. */
export const declarationOf = (model: Model, year: number) =>
  model.declared[String(year)] ?? NO_DECLARATION;

/** What was typed for the 730s, as the native side keeps it. */
const typedOf = (declared: Model["declared"]): Typed =>
  Object.fromEntries(
    Object.entries(declared).flatMap(([year, fields]) => {
      const filled = Object.entries(fields).filter(
        (field): field is [string, string] => field[1] !== null,
      );
      return filled.length === 0 ? [] : [[year, Object.fromEntries(filled)]];
    }),
  );

/** What the native side kept of it: the fields of today, and a country that is one. */
const declaredOf = (typed: Typed): Model["declared"] =>
  Object.fromEntries(
    Object.entries(typed)
      .filter(([year]) => /^\d{4}$/.test(year))
      .map(([year, fields]): [string, typeof NO_DECLARATION] => [
        year,
        {
          medical: fields.medical ?? null,
          credits: fields.credits ?? null,
          deductible: fields.deductible ?? null,
          resident: Country.literals.find((country) => country === fields.resident) ?? null,
          foreignTax: fields.foreignTax ?? null,
          conventional: fields.conventional ?? null,
        },
      ]),
  );

/** Keeps what was typed for the 730s, also for the next time the app opens: for this folder,
 * whose payslips it is about. */
const remember = (model: Model, declared: Model["declared"]): Model =>
  act({ ...model, declared }, { type: "declared", years: typedOf(declared), path: model.folder });

export const declare = (
  model: Model,
  year: number,
  field: typeof DeclaredAmount.Type,
  text: string,
): Model => {
  // An empty field is one that nobody filled in.
  const written = text === "" ? null : text;
  const before = declarationOf(model, year);
  return before[field] === written
    ? model
    : remember(model, { ...model.declared, [String(year)]: { ...before, [field]: written } });
};

/** Says where the person was resident for tax in a year. */
export const reside = (model: Model, year: number, country: Country): Model => {
  const before = declarationOf(model, year);
  return before.resident === country
    ? model
    : remember(model, { ...model.declared, [String(year)]: { ...before, resident: country } });
};

/** A year's 730 with what was typed for it. Text that isn't an amount counts as nothing. */
export const declaredReturn = (model: Model, year: number) => {
  const typed = declarationOf(model, year);
  const read = (field: typeof DeclaredAmount.Type) => amountOf(typed[field]);
  const wrong = (field: typeof DeclaredAmount.Type) =>
    typed[field] !== null && read(field) === undefined;
  return {
    result: taxReturn(
      model.payslips,
      model.certificates,
      year,
      {
        medical: read("medical"),
        credits: read("credits"),
        deductible: read("deductible"),
        resident: typed.resident ?? undefined,
        foreignTax: read("foreignTax"),
        conventional: read("conventional"),
      },
      model.filed.find((one) => one.year === year),
    ),
    wrong: {
      medical: wrong("medical"),
      credits: wrong("credits"),
      deductible: wrong("deductible"),
      foreignTax: wrong("foreignTax"),
      conventional: wrong("conventional"),
    },
  };
};

/** How much more salary, in a year, shows what is left of a raise. */
const RAISE = 1000;

/** What the payslips say, and what the person changed. Text that isn't a sensible
 * number counts as no change. */
export const planned = (model: Model) => {
  const { payslips } = model;
  const { cost, country, fundRate, keeps, net, ral, regime, town } = model.plan;
  const own = profileOf(payslips);
  /** What the payslips say, in the chosen country. */
  const start = profileOf(payslips, country ?? own?.country);
  if (own === undefined || start === undefined) return undefined;
  const salary = typed(ral, MOST_SALARY, false);
  const wanted = typed(net, MOST_SALARY, false);
  const spent = typed(cost, MOST_SALARY, false);
  const rate = typed(fundRate, 50, true);
  const chosen: Profile =
    start.country === "it"
      ? {
          ...start,
          ral: salary ?? start.ral,
          fund: { ...start.fund, rate: rate ?? start.fund.rate },
          place: (town === null ? undefined : placeById(town)) ?? start.place,
        }
      : { ...start, ral: salary ?? start.ral, regime: regime ?? start.regime };
  const unchanged = forecast(payslips, own);
  const elsewhere = chosen.country !== own.country;
  // The net that the salary has to give in those months: the one typed, or today's.
  const target =
    wanted !== undefined
      ? wanted * unchanged.length
      : keeps === "net" && elsewhere
        ? netTotal(unchanged)
        : undefined;
  const giving = target === undefined ? undefined : salaryGiving(target, payslips, chosen);
  // And the cost, in the same way.
  const costing = spent ?? (keeps === "cost" && elsewhere ? costTotal(unchanged) : undefined);
  const profile =
    giving !== undefined
      ? { ...chosen, ral: giving }
      : costing !== undefined
        ? { ...chosen, ral: salaryCosting(costing, payslips, chosen) }
        : chosen;
  const months = forecast(payslips, profile);
  const more = forecast(payslips, { ...profile, ral: profile.ral + RAISE });
  const saved = (slips: typeof months) => 0 - sum(slips.map((slip) => total(slip, "fund")));
  return {
    own,
    profile,
    changed: !sameProfile(profile, own),
    wrong: {
      ral: ral !== null && salary === undefined,
      net: net !== null && wanted === undefined,
      cost: cost !== null && spent === undefined,
      /** No salary gives the net asked for. */
      reach: target !== undefined && giving === undefined,
      fundRate: profile.country === "it" && fundRate !== null && rate === undefined,
    },
    months,
    unchanged,
    /** What a higher salary adds in the same months: to the net, and to the pension fund
     * from the employee's own share, which isn't lost. */
    raise: {
      by: RAISE,
      net: round(netTotal(more) - netTotal(months)),
      fund: round(saved(more) - saved(months)),
    },
  };
};
export type Planned = NonNullable<ReturnType<typeof planned>>;

/** The salary comes from one thing at a time: what is typed, the net that it should give, or
 * what the job in the other country has in common with today's. */
export const salaryFrom = (
  model: Model,
  from: Partial<Pick<Model["plan"], "ral" | "net" | "cost" | "keeps">>,
): Model => ({
  ...model,
  plan: { ...model.plan, ral: null, net: null, cost: null, keeps: null, ...from },
});

/** The most a number of the plan can be. */
export const MOST = {
  ral: MOST_SALARY,
  net: MOST_SALARY,
  cost: MOST_SALARY,
  fundRate: 50,
} as const;

/** Adds to a number of the plan, from what its field shows. */
export const stepPlan = (model: Model, field: keyof typeof MOST, by: number): Model => {
  const plan = planned(model);
  if (plan === undefined) return model;
  const { months, profile } = plan;
  const shown = {
    ral: profile.ral,
    net: typed(model.plan.net, MOST.net, false) ?? netTotal(months) / months.length,
    cost: typed(model.plan.cost, MOST.cost, false) ?? costTotal(months),
    fundRate: profile.country === "it" ? profile.fund.rate : 0,
  }[field];
  const decimals = field === "fundRate" ? 2 : 0;
  // From the number as it's written: the average net has cents that its field leaves out.
  const from = Number(shown.toFixed(decimals));
  const text = number(Math.min(MOST[field], Math.max(0, from + by)), decimals);
  return field === "fundRate"
    ? { ...model, plan: { ...model.plan, fundRate: text } }
    : salaryFrom(model, { [field]: text });
};

/** Changes the plan's country. Going back to the payslips' own follows them again. */
export const chooseCountry = (model: Model, country: Country): Model => ({
  ...model,
  plan: {
    ...model.plan,
    country: country === profileOf(model.payslips)?.country ? null : country,
    search: null,
  },
});

/** Changes how Spain taxes the plan, in the same way. */
export const chooseRegime = (model: Model, regime: Regime): Model => {
  const own = profileOf(model.payslips, "es");
  const known = own?.country === "es" ? own.regime : undefined;
  return { ...model, plan: { ...model.plan, regime: regime === known ? null : regime } };
};

/** Moves to the next or previous month of the forecast. */
const stepAhead = (model: Model, by: number): Model => {
  const months = planned(model)?.months ?? [];
  const at = months.findIndex((slip) => slip.key === model.ahead);
  const next = months[Math.max(0, at) + by];
  return next === undefined ? model : { ...model, ahead: next.key };
};

export const stepComparison = (model: Model, by: number): Model => {
  const at = indexOf(model, model.month);
  let next = indexOf(model, model.compareWith) + by;
  // Comparing a month with itself says nothing.
  if (next === at) next += by;
  const slip = model.payslips[next];
  return slip === undefined ? model : { ...model, compareWith: slip.key };
};

export const yearAgo = (model: Model) => {
  const slip = selected(model);
  const then = model.payslips.filter(
    (other) => slip && other.year === slip.year - 1 && other.month === slip.month,
  );
  return then.find((other) => slip && sameEmployer(other, slip)) ?? then[0];
};

export const act = (model: Model, ...actions: ReadonlyArray<Omit<Action, "id">>): Model => ({
  ...model,
  actions: [
    ...model.actions,
    ...actions.map((action, i) => ({ ...action, id: model.nextAction + i })),
  ],
  nextAction: model.nextAction + actions.length,
});

/** Asks where to save every line of every payslip, whatever the search leaves. One dialog at
 * a time. */
export const exportLines = (model: Model): Model =>
  model.actions.some((action) => action.type === "export")
    ? model
    : act(model, {
        type: "export",
        name: "buste-paga.csv",
        text: csvFile(lineRows(model.payslips)),
      });

const describe = (slip: Payslip): Notice =>
  slip.reconciles && slip.unknown.length === 0
    ? {
        tone: "good",
        text: `${monthTitle(slip)} aggiunta: netto ${euro(netOf(slip))}, le voci tornano al centesimo.`,
      }
    : { tone: "bad", text: `${monthTitle(slip)} aggiunta, ma c'è qualcosa da controllare.` };

const announce = (added: ReadonlyArray<Payslip>): ReadonlyArray<Notice> => {
  const [first, last] = [added[0], added.at(-1)];
  if (first === undefined || last === undefined || added.length <= 3) return added.map(describe);
  const odd = added.filter((slip) => !slip.reconciles || slip.unknown.length > 0).length;
  return [
    {
      tone: odd === 0 ? "good" : "bad",
      text: `${added.length} buste paga aggiunte, da ${monthName(first)} a ${monthName(last)}: ${odd === 0 ? "le voci tornano al centesimo" : `${odd} da controllare`}.`,
    },
  ];
};

type Folder = Extraction & { readonly folder: string; readonly error: string | null };

/** Forgets the payslips of the old folder when another one is chosen, and what was typed
 * for their 730s: next time too, whether or not the new folder can be read. */
const moved = (model: Model, folder: string): Model => {
  if (model.folder === folder) return model;
  const next: Model = {
    ...model,
    loaded: false,
    payslips: [],
    problems: [],
    checks: [],
    // The first folder comes after the settings, which have what was put away.
    dismissed: model.loaded ? [] : model.dismissed,
    ignored: [],
    certificates: [],
    lines: NO_LINES,
    year: null,
    month: null,
    compareWith: null,
    openYears: [],
    span: "all",
    splitYear: null,
    replacements: [],
  };
  // They have what was typed too, and only when it was typed for the first folder.
  return model.loaded && Object.keys(model.declared).length > 0 ? remember(next, {}) : next;
};

/** Keeps the list of what was put away, also for the next time the app opens. */
const putAway = (model: Model, dismissed: ReadonlyArray<string>): Model =>
  act({ ...model, dismissed }, { type: "dismissed", texts: dismissed });

const refreshed = (before: Model, library: Folder): Model => {
  const { documents } = library;
  const model: Model = {
    ...moved(before, library.folder),
    plugins: {
      ...before.plugins,
      uses: before.plugins.installed.map(({ file }) => useOf(file, documents)),
      reading: false,
    },
  };
  if (library.error !== null) {
    return { ...model, loaded: true, folder: library.folder, folderError: library.error };
  }
  const found = read(documents, library.unreadable);
  // One that went away and is back shows again, next time too.
  const dismissed = model.dismissed.filter((text) => found.problems.includes(text));
  const kept = dismissed.length === before.dismissed.length ? model : putAway(model, dismissed);
  const known = new Set(model.seen);
  // A certificate that comes isn't on the page that is open, so it says where it is.
  const certified = model.loaded
    ? found.certificates.filter((certificate) => !known.has(certificate.hash))
    : [];
  // So does a tax return: it is beside the estimate of its year.
  const returned = model.loaded ? found.filed.filter((one) => !known.has(one.hash)) : [];
  const next: Model = {
    ...kept,
    ...found,
    notices: [
      ...kept.notices,
      ...certified.map((certificate) => ({
        tone: "good" as const,
        text: `La ${certificateTitle(certificate)} ${whereabouts(certificate, found.payslips)}.`,
      })),
      ...returned.map((one) => ({
        tone: "good" as const,
        text: found.payslips.some((slip) => slip.year === one.year)
          ? `Il ${filedTitle(one)} è nella pagina del ${one.year}, accanto alla stima.`
          : `Il ${filedTitle(one)} è nella cartella. Il ${one.year} non ha buste paga, quindi non ha una pagina.`,
      })),
    ],
    dismissed,
    seen: documents.map((document) => document.hash),
    loaded: true,
    folder: library.folder,
    folderError: null,
  };
  // The first load isn't news, nor is a PDF that was there and a plugin now reads.
  const added = model.loaded ? next.payslips.filter((slip) => !known.has(slip.hash)) : [];
  const newest = added.at(-1);
  const { arriving } = next.deel;
  // What automatic sync brought is told by a notification too: nobody was asking for it.
  const sent = certified.filter((certificate) => arriving.includes(certificate.file));
  const news = [
    // A notification has no figures while the window hides its own.
    ...withHidden(next.hideAmounts, () =>
      arrived(
        next.payslips,
        added.filter((slip) => arriving.includes(slip.file)),
      ),
    ),
    ...certificatesArrived(sent, next.payslips),
  ];
  const placed = (model: Model): Model => {
    const here = [...added, ...sent].map(({ file }) => file);
    const told: Model = {
      ...model,
      deel: { ...model.deel, arriving: arriving.filter((file) => !here.includes(file)) },
    };
    return news.length === 0 ? told : act(told, { type: "notify", news });
  };
  if (newest !== undefined) {
    return placed({
      ...select(next, newest.key),
      notices: [...next.notices, ...announce(added)],
    });
  }
  if (selected(next) !== undefined && (compared(next) !== undefined || next.compareWith === null)) {
    return placed(next);
  }
  const last = next.payslips.at(-1);
  return placed(
    last === undefined
      ? {
          ...next,
          month: null,
          compareWith: null,
          view: next.view === "settings" ? "settings" : "overview",
        }
      : { ...select(next, last.key), view: next.view },
  );
};

/** Takes in the folder's contents, then answers a request that waited for them. */
/** What the widget shows: the latest payslip, without its figures while the app hides them. */
const glanceOf = (model: Model) => withHidden(model.hideAmounts, () => glance(model.payslips));

/** Hides every figure or shows them again: in the window, in the widget, and next time. */
export const hideAmounts = (model: Model, on: boolean): Model => {
  const hidden = act({ ...model, hideAmounts: on }, { type: "hide-amounts", on });
  // A folder that wasn't read says nothing to the widget.
  return model.loaded && model.folderError === null
    ? act(hidden, { type: "widget", glance: glanceOf(hidden) })
    : hidden;
};

export const loaded = (model: Model, library: Folder): Model => {
  const { waiting, ...next } = refreshed(model, library);
  const read = { ...next, waiting: null };
  // A folder that can't be read says nothing about the latest payslip.
  const ready =
    library.error === null ? act(read, { type: "widget", glance: glanceOf(read) }) : read;
  const answered = waiting === null ? ready : controlled(ready, waiting.seq, waiting.request);
  return next.clicked === null
    ? autoSync(answered)
    : openNews({ ...answered, clicked: null }, next.clicked);
};

/** Copies PDFs dropped on the window or chosen in the dialog into the folder. */
export const offered = (model: Model, files: Extraction): Model => {
  const { copies, notes, replacements } = plan(
    model.payslips,
    files,
    model.ignored,
    model.certificates,
    model.filed,
  );
  return act(
    {
      ...model,
      replacements,
      notices: notes.map(({ ok, text }) => ({ tone: ok ? "good" : "bad", text })),
    },
    ...copies.map((copy) => ({ type: "import" as const, from: copy.from, name: copy.name })),
  );
};

export const deelReady = (model: Model) => (model.deel.status?.account ?? null) !== null;

/** Looks for Deel's command and login. */
export const checkDeel = (model: Model): Model =>
  model.deel.checking
    ? model
    : act(
        { ...model, copied: null, deel: { ...model.deel, checking: true, notice: null } },
        { type: "deel-check" },
      );

export const deelChecked = (model: Model, status: DeelStatus): Model => ({
  ...model,
  deel: { ...model.deel, status, checking: false },
});

export const importFromDeel = (model: Model): Model =>
  model.deel.importing || !deelReady(model)
    ? model
    : act(
        { ...model, deel: { ...model.deel, importing: true, notice: null } },
        { type: "deel-import" },
      );

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Looks for new payslips on Deel, when it's on and due. */
const autoSync = (model: Model): Model => {
  const { auto, importing, next, now } = model.deel;
  // Without the folder's contents every payslip would look new. A check also
  // clears the downloads, which a question on screen may still need.
  const able = model.loaded && model.folderError === null && model.replacements.length === 0;
  return auto && !importing && able && now !== null && now >= next
    ? act(
        { ...model, deel: { ...model.deel, importing: true } },
        { type: "deel-import", auto: true },
      )
    : model;
};

export const told = (model: Model, now: number): Model =>
  autoSync({ ...model, deel: { ...model.deel, now } });

export const restored = (model: Model, settings: Settings): Model =>
  autoSync({
    ...model,
    system: settings.system ?? model.system,
    theme: settings.theme,
    hideAmounts: settings.hideAmounts ?? false,
    dismissed: settings.dismissed ?? [],
    declared: declaredOf(settings.declared ?? {}),
    deel: { ...model.deel, auto: settings.autoSync, notifications: settings.notifications },
  });

/** Turning it on also checks right away. */
export const setAutoSync = (model: Model, on: boolean): Model =>
  autoSync(
    act({ ...model, deel: { ...model.deel, auto: on, next: 0 } }, { type: "auto-sync", on }),
  );

export const setNotifications = (model: Model, on: boolean): Model =>
  act({ ...model, deel: { ...model.deel, notifications: on } }, { type: "notifications", on });

/** The native side reads the folder again after this, with the plugins that are on. */
export const switchPlugin = (model: Model, file: string, on: boolean): Model =>
  act(
    {
      ...model,
      plugins: {
        ...model.plugins,
        installed: model.plugins.installed.map((plugin) =>
          plugin.file === file ? { file, on } : plugin,
        ),
        reading: true,
      },
    },
    { type: "plugin", name: file, on },
  );

/** Moves a plugin to the Trash. If that fails, the native side lists it again. */
export const removePlugin = (model: Model, file: string): Model =>
  act(
    {
      ...model,
      plugins: {
        ...model.plugins,
        installed: model.plugins.installed.filter((plugin) => plugin.file !== file),
        reading: true,
      },
    },
    { type: "plugin-remove", name: file },
  );

/** Adds a notice, unless it's already on screen. */
const notify = (model: Model, notice: Notice): Model => ({
  ...model,
  notices: [...model.notices.filter((known) => known.text !== notice.text), notice],
});

const importFailed = (model: Model, { at, auto, error, lasting }: DeelImport): Model => {
  const text = error ?? "L'importazione da Deel non è riuscita.";
  const deel = {
    ...model.deel,
    importing: false,
    now: at,
    next: at + (lasting ? DAY : HOUR),
  };
  if (!auto) return { ...model, deel: { ...deel, notice: { tone: "bad", text } } };
  // Being offline is no news. It tries again in an hour.
  if (!lasting) return { ...model, deel };
  const notice: Notice = { tone: "bad", text: `Sincronizzazione automatica: ${text}` };
  // Forgets the login, so that the settings check it and show what to do.
  const next = notify({ ...model, deel: { ...deel, status: null } }, notice);
  return model.view === "settings" ? checkDeel(next) : next;
};

export const deelImported = (model: Model, result: DeelImport): Model => {
  const { at, auto, fetched } = result;
  if (fetched === null) return importFailed(model, result);
  const complete = fetched.failed.length === 0;
  const planned = plan(model.payslips, fetched, model.ignored, model.certificates);
  const next: Model = {
    ...model,
    deel: {
      ...model.deel,
      importing: false,
      notice: auto ? null : { tone: complete ? "good" : "bad", text: summary(fetched, planned) },
      now: at,
      checkedAt: complete ? at : model.deel.checkedAt,
      next: at + (complete ? DAY : HOUR),
    },
  };
  if (auto && fetched.documents.length + fetched.unreadable.length === 0) return next;

  const used = new Set([...planned.copies, ...planned.replacements].map((copy) => copy.from));
  const useless = fetched.documents.filter((document) => !used.has(document.path));
  const taken = act(
    offered(next, fetched),
    ...useless.map((document) => ({ type: "decline" as const, from: document.path })),
  );
  if (!auto) return taken;
  // What was on screen stays there when nobody asked for this.
  const kept: Model = {
    ...taken,
    deel: { ...taken.deel, arriving: planned.copies.map((copy) => copy.name) },
    replacements: [...model.replacements, ...taken.replacements],
    notices: [...model.notices, ...taken.notices],
  };
  const news = [
    ...differs(
      model.payslips.filter((slip) => planned.replacements.some(({ key }) => key === slip.key)),
    ),
    ...unreadable(fetched.unreadable.length),
  ];
  return news.length === 0 ? kept : act(kept, { type: "notify", news });
};

export const connectAgent = (model: Model, id: AgentId): Model =>
  model.connecting === null
    ? act({ ...model, connecting: id }, { type: "agent-connect", name: id })
    : model;

export const checkUpdate = (model: Model): Model =>
  model.update.busy === null
    ? act({ ...model, update: { busy: "checking", found: null } }, { type: "update-check" })
    : model;

/** An update that worked never gets here: the app has restarted. */
export const updateFinished = (model: Model, { current, error, found }: UpdateCheck): Model => {
  if (error !== null) {
    // The version on offer stays, to try again.
    const next = { ...model, update: { ...model.update, busy: null } };
    return notify(next, { tone: "bad", text: error });
  }
  const next = { ...model, update: { busy: null, found } };
  return found === null
    ? notify(next, { tone: "good", text: `Hai già l'ultima versione, la ${current}.` })
    : next;
};

/** Restarting would cut an import short. */
export const canUpdate = (model: Model) =>
  model.update.found !== null && model.update.busy === null && !model.deel.importing;

export const installUpdate = (model: Model): Model =>
  canUpdate(model)
    ? act({ ...model, update: { ...model.update, busy: "installing" } }, { type: "update-install" })
    : model;

export const dismissUpdate = (model: Model): Model =>
  model.update.busy === null ? { ...model, update: { busy: null, found: null } } : model;

/** Opens a view. The settings look for assistants, and check Deel unless it's
 * known to work. */
export const visit = (model: Model, view: Model["view"]): Model => {
  if (view === "year") {
    const year = shownYear(model);
    return year === undefined ? model : showYear(model, year);
  }
  const next = { ...model, view };
  if (view !== "settings") return next;
  const found = act(next, { type: "agents-check" });
  return deelReady(model) ? found : checkDeel(found);
};

export const replace = (model: Model): Model =>
  act(
    { ...model, replacements: [] },
    ...model.replacements.map((copy) => ({
      type: "import" as const,
      from: copy.from,
      name: copy.name,
      replace: true,
    })),
  );

/** Keeps the PDFs already there. Deel's aren't offered again by themselves. */
export const decline = (model: Model): Model =>
  act(
    { ...model, replacements: [] },
    ...model.replacements.map((copy) => ({ type: "decline" as const, from: copy.from })),
  );

export const finished = (model: Model, id: number, error: string | null): Model => ({
  ...model,
  actions: model.actions.filter((action) => action.id !== id),
  notices:
    error === null ? model.notices : [...model.notices, { tone: "bad", text: `Errore: ${error}` }],
});

export const controlled = (model: Model, seq: number, request: Request): Model => {
  const answered = { ...model, answered: seq, controlError: null };
  if (request.type === "status") return answered;
  if (!model.loaded) return { ...model, waiting: { seq, request } };
  const missing = [request.month, request.compareWith].find(
    (key) => key !== undefined && indexOf(model, key) < 0,
  );
  if (missing !== undefined) {
    return { ...answered, controlError: `Nessuna busta paga per ${missing}` };
  }
  const shown = request.month === undefined ? answered : select(answered, request.month);
  // The arrows of the page skip it too: it would say that nothing changed.
  if (request.compareWith !== undefined && request.compareWith === shown.month) {
    return {
      ...answered,
      controlError: `Una busta paga non si confronta con se stessa: ${request.compareWith}`,
    };
  }
  // A recap is of the year that the month is in.
  const year = request.month === undefined ? undefined : selected(shown)?.year;
  const placed = request.view === "year" && year !== undefined ? { ...shown, year } : shown;
  return {
    ...visit(placed, request.view ?? shown.view),
    compareWith: request.compareWith ?? shown.compareWith,
  };
};

/** Shows the payslip that a notification is about, once the payslips are read. The daily
 * check keeps no PDFs that need an answer, so this also looks for them on Deel again. */
export const openNews = (before: Model, about: Subject | null): Model => {
  const model = { ...before, deel: { ...before.deel, next: 0 } };
  if (!model.loaded) return { ...model, clicked: about };
  const slip = about === null ? undefined : findSubject(model.payslips, about);
  return autoSync(slip === undefined ? model : select(model, slip.key));
};

/** What there is to check that wasn't hidden, and how many lines were. */
export const toCheck = ({ checks, dismissed }: Model) => {
  const hidden = checks.filter(({ text }) => dismissed.includes(text));
  return {
    rows: rowsOf(checks.filter((check) => !hidden.includes(check))),
    hidden: rowsOf(hidden).length,
  };
};

/** Hides what there is to check now. What comes later shows by itself. */
export const dismissChecks = (model: Model): Model =>
  putAway(
    model,
    model.checks.map(({ text }) => text),
  );

/** Shows again everything there is to check. */
export const restoreChecks = (model: Model): Model => putAway(model, []);

export const statusOf = (model: Model): Status => ({
  answered: model.answered,
  error: model.controlError,
  loaded: model.loaded,
  folder: model.folder,
  view: model.view,
  month: model.month,
  compareWith: model.compareWith,
  payslips: model.payslips.length,
  problems: model.problems,
});

/** Scrolls to the next or previous page. */
export const turn = (model: Model, by: number): Model => {
  const pages = selected(model)?.pages.length ?? 1;
  const page = Math.min(pages - 1, Math.max(0, model.page + by));
  return page === model.page ? model : { ...model, page, jump: { id: model.jump.id + 1, page } };
};

const SCALES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

export const scaleTo = (model: Model, scale: number): Model => ({
  ...model,
  fit: "custom",
  scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)),
});

/** The next step up or down from the scale on screen, fitted or not. */
export const zoom = (model: Model, by: number): Model => {
  const next =
    by > 0
      ? SCALES.find((scale) => scale > model.scale + 0.01)
      : SCALES.findLast((scale) => scale < model.scale - 0.01);
  return next === undefined ? model : scaleTo(model, next);
};
