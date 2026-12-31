import { describe, expect, test } from "bun:test";
import { messageOf } from "../src/app/Menu.ts";
import { type DeelImport, initial, Message, type Model } from "../src/app/Model.ts";
import { nodeWorks } from "../src/domain/Deel.ts";
import * as State from "../src/app/State.ts";
import { arrived } from "../src/domain/News.ts";
import type { Document } from "../src/domain/Pdf.ts";
import { plug, simple } from "./fixtures.ts";

/** Reads the folder, and leaves out what that asks of the widget. */
const load = (model: Model, documents: ReadonlyArray<Document>): Model => {
  const next = State.loaded(model, { documents, unreadable: [], folder: "/tmp", error: null });
  return { ...next, actions: next.actions.filter((action) => action.type !== "widget") };
};

const autumn = [simple("Ottobre 2026"), simple("Novembre 2026"), simple("Dicembre 2026")];

test("starts on the overview, with the latest month ready", () => {
  const model = load(initial, autumn);
  expect(model).toMatchObject({ view: "overview", month: "2026-12", compareWith: "2026-11" });
  expect(model.notices).toEqual([]);
});

test("shows a payslip that appears in the folder", () => {
  const model = load(load(initial, autumn), [...autumn, simple("Gennaio 2027")]);
  expect(model).toMatchObject({ view: "changes", month: "2027-01", compareWith: "2026-12" });
  expect(model.notices[0]?.text).toContain("Gennaio 2027 aggiunta");
});

test("keeps the month on screen when nothing new appears", () => {
  const model = load(State.select(load(initial, autumn), "2026-11"), autumn);
  expect(model).toMatchObject({ month: "2026-11", compareWith: "2026-10" });
});

test("moves to the latest month when the one on screen is gone", () => {
  const model = load(State.select(load(initial, autumn), "2026-12"), autumn.slice(0, 2));
  expect(model).toMatchObject({ month: "2026-11", compareWith: "2026-10" });
});

test("copies a dropped payslip, and asks before replacing one", () => {
  const model = State.offered(load(initial, autumn), {
    documents: [simple("Gennaio 2027"), simple("Dicembre 2026", "corrected")],
    unreadable: [],
  });
  expect(model.actions).toEqual([
    { id: 2, type: "import", from: "/tmp/cedolino.pdf", name: "2027-01.pdf" },
  ]);
  expect(model.replacements.map((copy) => copy.key)).toEqual(["2026-12"]);

  const confirmed = State.replace(model);
  expect(confirmed.replacements).toEqual([]);
  expect(confirmed.actions.at(-1)).toMatchObject({ id: 3, replace: true });
  expect(State.finished(confirmed, 2, null).actions).toHaveLength(1);
});

test("exports every line, whatever the search leaves, one dialog at a time", () => {
  const model = load(initial, autumn);
  const asked = State.exportLines({ ...model, lines: { search: "irpef", chosen: null } });
  expect(asked.actions).toHaveLength(1);
  const { id = 0, name, text, type } = asked.actions[0] ?? {};
  expect({ name, type }).toEqual({ name: "buste-paga.csv", type: "export" });
  // The names of the columns, then two lines for each payslip.
  expect(text?.trim().split("\n")).toHaveLength(7);
  expect(text).toStartWith("\uFEFFAnno;Mese;");
  expect(text).toContain("Retribuzione Ordinaria");

  expect(State.exportLines(asked)).toBe(asked);
  // Saved or not, it can ask again.
  expect(State.exportLines(State.finished(asked, id, null)).actions).toHaveLength(1);
});

test("hides what there is to check, until something else needs a look", () => {
  const bill = (file: string): Document => ({
    ...simple("Marzo 2027", file, file),
    text: "Bolletta della luce",
  });
  const gap = [simple("Ottobre 2026"), simple("Dicembre 2026")];
  const missing = "Mancano buste paga tra ottobre 2026 e dicembre 2026.";
  const rows = (model: Model) => State.toCheck(model).rows.map(({ text }) => text);

  const model = load(initial, [...gap, bill("luce.pdf")]);
  expect(rows(model)).toEqual([missing, expect.stringContaining("luce.pdf: non è una busta")]);
  expect(State.toCheck(model).hidden).toBe(0);

  const hidden = State.dismissChecks(model);
  expect(State.toCheck(hidden)).toEqual({ rows: [], hidden: 2 });
  // The command line still gets them all.
  expect(State.statusOf(hidden).problems).toHaveLength(2);
  // Reading the folder again doesn't bring them back.
  expect(State.toCheck(load(hidden, [...gap, bill("luce.pdf")]))).toEqual({ rows: [], hidden: 2 });

  // Another PDF is new, even with the reason of a hidden one, and shows alone.
  const more = load(hidden, [...gap, bill("luce.pdf"), bill("gas.pdf")]);
  expect(rows(more)).toEqual([expect.stringContaining("gas.pdf: non è una busta")]);
  expect(State.toCheck(more).hidden).toBe(2);
  // Hidden, the two PDFs with one reason are one line, as they were on screen.
  expect(State.toCheck(State.dismissChecks(more))).toEqual({ rows: [], hidden: 2 });

  // What went away and is back shows again.
  const back = load(load(hidden, [...gap, simple("Novembre 2026")]), [...gap, bill("luce.pdf")]);
  expect(rows(back)).toEqual([missing, expect.stringContaining("luce.pdf")]);
  // So does everything in another folder.
  const moved = State.loaded(hidden, {
    documents: [...gap, bill("luce.pdf")],
    unreadable: [],
    folder: "/other",
    error: null,
  });
  expect(State.toCheck(moved)).toMatchObject({ hidden: 0 });
  expect(rows(moved)).toHaveLength(2);
});

test("never compares a month with itself", () => {
  const model = State.select(load(initial, autumn), "2026-11");
  expect(State.stepComparison(model, 1).compareWith).toBe("2026-12");
  expect(State.stepComparison(State.stepComparison(model, 1), 1).compareWith).toBe("2026-12");
});

test("answers the command line", () => {
  const model = load(initial, autumn);
  expect(State.controlled(model, 1, { type: "show", month: "2026-11", view: "pdf" })).toMatchObject(
    { answered: 1, month: "2026-11", view: "pdf", controlError: null },
  );
  const missing = State.controlled(model, 2, { type: "show", month: "2020-01" });
  expect(missing).toMatchObject({ answered: 2, month: "2026-12" });
  expect(State.statusOf(missing).error).toContain("2020-01");
});

test("doesn't compare a payslip with itself for the command line", () => {
  const model = State.select(load(initial, autumn), "2026-11");
  const same = State.controlled(model, 1, {
    type: "show",
    month: "2026-12",
    view: "changes",
    compareWith: "2026-12",
  });
  // Nothing moves, as when the month isn't there.
  expect(same).toMatchObject({ answered: 1, month: "2026-11", compareWith: "2026-10" });
  expect(same.view).toBe(model.view);
  expect(State.statusOf(same).error).toBe("Una busta paga non si confronta con se stessa: 2026-12");
  // Nor with the one on screen, when no month is asked for.
  const shown = State.controlled(model, 2, { type: "show", compareWith: "2026-11" });
  expect(shown).toMatchObject({ month: "2026-11", compareWith: "2026-10" });
  expect(State.statusOf(shown).error).toContain("2026-11");
  // Any other one is fine, and so is the same month again after it.
  const other = State.controlled(model, 3, { type: "show", compareWith: "2026-12" });
  expect(other).toMatchObject({ month: "2026-11", compareWith: "2026-12", controlError: null });
  expect(
    State.controlled(other, 4, { type: "show", month: "2026-12", compareWith: "2026-10" }),
  ).toMatchObject({ month: "2026-12", compareWith: "2026-10", controlError: null });
});

test("answers a request once the payslips are read", () => {
  const early = State.controlled(initial, 1, { type: "show", month: "2026-11", view: "pdf" });
  expect(State.statusOf(early)).toMatchObject({ answered: 0, loaded: false });
  const model = load(early, autumn);
  expect(model).toMatchObject({ answered: 1, month: "2026-11", view: "pdf", waiting: null });
});

test("leaves the settings for a month, and survives an empty folder there", () => {
  const model: Model = { ...load(initial, autumn), view: "settings" };
  expect(load(model, autumn).view).toBe("settings");
  expect(State.select(model, "2026-11").view).toBe("changes");
  expect(load(model, []).view).toBe("settings");
});

test("starts over when another folder is chosen", () => {
  const before: Model = {
    ...load(initial, autumn),
    view: "settings",
    span: "2026",
    splitYear: 2026,
  };
  const move = (documents: ReadonlyArray<Document>, error: string | null) =>
    State.loaded(before, { documents, unreadable: [], folder: "/other", error });
  // Its payslips were already there, so they aren't news.
  expect(move([simple("Marzo 2025")], null)).toMatchObject({
    folder: "/other",
    view: "settings",
    month: "2025-03",
    openYears: [2025],
    span: "all",
    splitYear: null,
    notices: [],
  });
  expect(move([], "denied")).toMatchObject({ payslips: [], month: null, folderError: "denied" });
});

test("turns a plugin off and on, and removes it, without leaving the settings", () => {
  const others = [simple("Gennaio 2027"), simple("Febbraio 2027")].map((slip) => ({
    ...slip,
    text: "",
    rows: [],
  }));
  const line = { label: "Paga", amount: 1000, page: 0, y: 0, category: "pay" };
  const plugged = others.map((document, i) =>
    plug(document, {
      format: 1,
      country: "it",
      matches: () => true,
      read: () => ({ year: 2027, month: i + 1, employer: null, net: 1000, lines: [line] }),
    }),
  );
  const installed = [{ file: "mine.js", on: true }];
  const start: Model = { ...initial, plugins: { ...initial.plugins, installed } };
  const on: Model = { ...load(start, [...autumn, ...plugged]), view: "settings" };
  expect(on.payslips).toHaveLength(5);
  expect(on.plugins.uses).toEqual([{ file: "mine.js", read: 2, failed: 0, error: null }]);

  const switched = State.switchPlugin(on, "mine.js", false);
  expect(switched.plugins).toMatchObject({
    installed: [{ file: "mine.js", on: false }],
    reading: true,
  });
  expect(switched.actions.at(-1)).toMatchObject({ type: "plugin", name: "mine.js", on: false });
  const off = load(switched, [...autumn, ...others]);
  expect(off).toMatchObject({ view: "settings", month: "2026-12", plugins: { reading: false } });
  expect(off.payslips).toHaveLength(3);

  // Its PDFs were there all along, so they aren't news.
  const again = load(State.switchPlugin(off, "mine.js", true), [...autumn, ...plugged]);
  expect(again).toMatchObject({ view: "settings", month: "2026-12", notices: [] });
  expect(again.payslips).toHaveLength(5);

  const removed = State.removePlugin(again, "mine.js");
  expect(removed.plugins).toMatchObject({ installed: [], reading: true });
  expect(removed.actions.at(-1)).toMatchObject({ type: "plugin-remove", name: "mine.js" });
});

test("zooms in steps from a fitted page", () => {
  const fitted: Model = { ...initial, fit: "page", scale: 0.89 };
  expect(State.zoom(fitted, 1)).toMatchObject({ fit: "custom", scale: 1 });
  expect(State.zoom(fitted, -1)).toMatchObject({ fit: "custom", scale: 0.75 });
  expect(State.zoom({ ...fitted, scale: 3 }, 1).scale).toBe(3);
  expect(State.scaleTo(fitted, 9).scale).toBe(3);
});

test("jumps between the pages, starting from the one scrolled to", () => {
  const slips = autumn.map((slip) => ({ ...slip, pages: [slip.pages[0]!, slip.pages[0]!] }));
  const model = load(initial, slips);
  const next = State.turn(model, 1);
  expect(next).toMatchObject({ page: 1, jump: { id: 1, page: 1 } });
  expect(State.turn(next, 1)).toBe(next);
  // Scrolled back up by hand.
  expect(State.turn({ ...next, page: 0 }, 1).jump).toEqual({ id: 2, page: 1 });
});

const signedIn = {
  node: "26.9.0",
  version: "0.4.0",
  error: null,
  account: { name: "Ada", organization: "Acme" },
};

const types = (model: Model) => model.actions.map((action) => action.type);
const nothing = { documents: [], unreadable: [], total: 2, same: 2, failed: [] };
const result = (part: Partial<DeelImport>): DeelImport => ({
  fetched: null,
  error: null,
  lasting: false,
  auto: false,
  at: 0,
  ...part,
});

test("checks Deel when the settings open, until it works", () => {
  const opened = State.visit(load(initial, autumn), "settings");
  expect(opened.actions.map((action) => action.type)).toEqual(["agents-check", "deel-check"]);
  expect(State.importFromDeel(opened).deel.importing).toBe(false);
  const ready = State.deelChecked({ ...opened, actions: [] }, signedIn);
  expect(types(State.visit(ready, "settings"))).toEqual(["agents-check"]);
  expect(State.importFromDeel(ready).actions.map((action) => action.type)).toEqual(["deel-import"]);
});

test("says what an import from Deel found", () => {
  const model = State.deelChecked(load(initial, autumn), signedIn);
  expect(State.deelImported(model, result({ fetched: nothing })).deel.notice).toEqual({
    tone: "good",
    text: "Su Deel ci sono 2 buste paga: le hai già tutte.",
  });
  const fetched = { ...nothing, same: 1, failed: ["2026-12"] };
  const partly = State.deelImported(model, result({ fetched }));
  expect(partly.deel.notice?.tone).toBe("bad");
  expect(partly.deel.notice?.text).toContain("1 non scaricate (2026-12)");
  const failed = State.deelImported(model, result({ error: "Deel non risponde." }));
  expect(failed.deel.notice?.tone).toBe("bad");
});

const HOUR = 3_600_000;

/** Automatic sync on, and its first check running since time 0. */
const checking = () =>
  State.told(
    State.restored(load(initial, autumn), { theme: "system", autoSync: true, notifications: true }),
    0,
  );

test("syncs by itself when the app opens, then once a day", () => {
  // Whatever comes first, it waits for the folder, the settings and the time.
  const early = State.told(
    State.restored(initial, { theme: "dark", autoSync: true, notifications: true }),
    0,
  );
  expect(early.actions).toEqual([]);
  expect(types(load(early, autumn))).toEqual(["deel-import"]);
  expect(State.told(load(initial, autumn), 0).actions).toEqual([]);

  const first = checking();
  expect(first.actions).toMatchObject([{ type: "deel-import", auto: true }]);
  expect(State.told(first, HOUR).actions).toHaveLength(1);

  const done = State.deelImported(first, result({ auto: true, fetched: nothing, at: 5 }));
  expect(done).toMatchObject({ notices: [], deel: { notice: null, checkedAt: 5 } });
  expect(State.told(done, 23 * HOUR).actions).toHaveLength(1);
  expect(State.told(done, 24 * HOUR + 5).actions).toHaveLength(2);
});

test("adds what automatic sync finds, and asks before replacing", () => {
  const january = { ...simple("Gennaio 2027"), path: "/deel/new.pdf" };
  const december = { ...simple("Dicembre 2026"), path: "/deel/other.pdf", hash: "other" };
  const fetched = { ...nothing, total: 5, documents: [january, december] };
  const found = State.deelImported(checking(), result({ auto: true, fetched }));
  expect(found.actions.slice(-2)).toMatchObject([
    { type: "import", from: january.path },
    { type: "notify", news: [{ id: "other-Dicembre 2026", about: { hash: "Dicembre 2026" } }] },
  ]);
  expect(found.replacements).toMatchObject([{ key: "2026-12", from: december.path }]);
  // The next check would delete the file the question is about.
  expect(State.told(found, 48 * HOUR).actions).toHaveLength(found.actions.length);

  const declined = State.decline(found);
  expect(declined.replacements).toEqual([]);
  expect(declined.actions.at(-1)).toMatchObject({ type: "decline", from: december.path });
});

test("notifies about what automatic sync adds, once, and about nothing else", () => {
  const january = { ...simple("Gennaio 2027"), path: "/deel/new.pdf" };
  const fetched = { ...nothing, total: 4, documents: [january] };
  const found = State.deelImported(checking(), result({ auto: true, fetched }));
  const slips = [...autumn, simple("Gennaio 2027", "january", "2027-01.pdf")];
  const added = load(found, slips);
  expect(added.actions.at(-1)).toMatchObject({
    type: "notify",
    news: [
      { id: "new-january", body: "Netto 800,00 €. Come a dicembre.", about: { hash: "january" } },
    ],
  });
  const later = load({ ...added, actions: [] }, [...slips, simple("Febbraio 2027")]);
  expect(later.month).toBe("2027-02");
  expect(later.actions).toEqual([]);

  // Someone who asked for an import is looking at the window.
  const asked = State.deelImported(checking(), result({ fetched }));
  expect(types(load(asked, slips))).not.toContain("notify");
});

test("notifies without figures while the window hides its own", () => {
  const january = { ...simple("Gennaio 2027"), path: "/deel/new.pdf" };
  const fetched = { ...nothing, total: 4, documents: [january] };
  const hidden = State.hideAmounts(checking(), true);
  const found = State.deelImported(hidden, result({ auto: true, fetched }));
  const added = load(found, [...autumn, simple("Gennaio 2027", "january", "2027-01.pdf")]);
  expect(added.actions.at(-1)).toMatchObject({
    type: "notify",
    news: [{ id: "new-january", title: "Busta paga di gennaio 2027", body: "È arrivata." }],
  });
  // The window's own note keeps its amount, and is drawn without it.
  expect(added.notices.at(-1)?.text).toContain("800,00 €");
});

describe("the payslip of a notification", () => {
  const OLD = "01234567890 \nVecchia S.R.L.";
  const NEW = "09876543210 \nNUOVA ITALIA S.P.A.";
  const slip = (hash: string, employer: string, file = `${hash}.pdf`) =>
    simple("Dicembre 2026", hash, file, employer);
  const sent = load(initial, [slip("new", NEW)]);
  const about = arrived(sent.payslips, sent.payslips)[0]?.about ?? null;
  /** The PDF that a click shows, given the folder's payslips by then. */
  const opened = (...slips: ReadonlyArray<Document>) => {
    const model: Model = { ...load(initial, slips), view: "overview", month: null };
    return State.selected(State.openNews(model, about))?.hash;
  };

  test("is still found when another employer's takes its key", () => {
    // Without other months to tell who came first, the file's name decides.
    const slips = [slip("old", OLD, "a.pdf"), slip("new", NEW)];
    const both = load(initial, slips);
    expect(sent.payslips[0]?.key).toBe("2026-12");
    expect(both.payslips.map(({ hash, key }) => [key, hash])).toEqual([
      ["2026-12", "old"],
      ["2026-12-2", "new"],
    ]);
    expect(opened(...slips)).toBe("new");
    const ids = arrived(both.payslips, both.payslips).map(({ id }) => id);
    expect(ids).toEqual(["new-old", "new-new"]);
  });

  test("is still found when its PDF is renamed or corrected", () => {
    expect(opened(slip("new", NEW, "renamed.pdf"))).toBe("new");
    expect(opened(slip("corrected", NEW), slip("old", OLD))).toBe("corrected");
  });

  test("isn't another employer's in another folder, even with its file's name", () => {
    expect(opened(slip("old", OLD, "new.pdf"))).toBeUndefined();
    expect(opened(simple("Dicembre 2026", "unknown", "new.pdf"))).toBeUndefined();
  });
});

test("notifies about PDFs from Deel that can't be read", () => {
  const fetched = { ...nothing, unreadable: ["2027-01-abc.pdf"] };
  const found = State.deelImported(checking(), result({ auto: true, fetched }));
  expect(found.notices).toHaveLength(1);
  expect(found.actions.at(-1)).toMatchObject({ type: "notify", news: [{ id: "unreadable" }] });
  const asked = State.deelImported(checking(), result({ fetched }));
  expect(types(asked)).not.toContain("notify");
});

test("remembers whether to send notifications", () => {
  const saved = { theme: "system", autoSync: false, notifications: false } as const;
  const model = State.restored(load(initial, autumn), saved);
  expect(model.deel.notifications).toBe(false);
  const on = State.setNotifications(model, true);
  expect(on.deel.notifications).toBe(true);
  expect(on.actions).toMatchObject([{ type: "notifications", on: true }]);
});

test("opens the payslip of a notification, before or after reading the folder", () => {
  const about = { hash: "Novembre 2026", month: "2026-11", country: "it", employer: null } as const;
  const model = State.openNews(load(initial, autumn), about);
  expect(model).toMatchObject({ view: "changes", month: "2026-11" });
  const early = load(State.openNews(initial, about), autumn);
  expect(early).toMatchObject({ view: "changes", month: "2026-11", clicked: null });
  expect(State.openNews(model, { ...about, hash: "deleted" })).toEqual(model);
  expect(State.openNews(model, null)).toEqual(model);
});

test("asks about a PDF that the daily check found, when its notification is clicked", () => {
  const checked = State.deelImported(checking(), result({ auto: true, fetched: nothing, at: 5 }));
  // Its next check isn't due for a day.
  const idle: Model = { ...State.told(checked, HOUR), actions: [] };
  expect(idle.actions).toEqual([]);
  const clicked = State.openNews(idle, null);
  expect(clicked.actions).toMatchObject([{ type: "deel-import", auto: true }]);

  const december = { ...simple("Dicembre 2026"), path: "/deel/other.pdf", hash: "other" };
  const fetched = { ...nothing, documents: [december] };
  const asking = State.deelImported(clicked, result({ auto: true, fetched, at: HOUR }));
  expect(asking.replacements).toMatchObject([{ from: december.path }]);
  // Another click leaves the question, and its download, alone.
  const again = State.openNews(asking, null);
  expect(again.replacements).toEqual(asking.replacements);
  expect(again.actions).toEqual(asking.actions);
});

test("reads the folder again without looking on Deel before it's due", () => {
  const checked = State.deelImported(checking(), result({ auto: true, fetched: nothing, at: 5 }));
  expect(load({ ...checked, actions: [] }, autumn).actions).toEqual([]);
});

test("keeps the widget up to date, unless the folder can't be read", () => {
  const read = (documents: ReadonlyArray<Document>, error: string | null) =>
    State.loaded(initial, { documents, unreadable: [], folder: "/tmp", error }).actions;
  expect(read(autumn, null)).toMatchObject([
    { type: "widget", glance: { month: "Dicembre 2026" } },
  ]);
  expect(read([], null)).toMatchObject([{ type: "widget", glance: null }]);
  expect(read([], "denied")).toEqual([]);
});

describe("what is kept for the next time the app opens", () => {
  const bill = (file: string): Document => ({
    ...simple("Marzo 2027", file, file),
    text: "Bolletta della luce",
  });
  const gap = [simple("Ottobre 2026"), simple("Dicembre 2026")];
  const missing = "Mancano buste paga tra ottobre 2026 e dicembre 2026.";
  const luce =
    "luce.pdf: non è una busta paga che l'app sa leggere senza un plugin, quindi è stato ignorato.";
  const saved = { theme: "system", autoSync: false, notifications: true } as const;
  /** The requests to the native side, without the widget's. */
  const asked = (model: Model) =>
    model.actions
      .filter((action) => action.type !== "widget")
      .map(({ texts, type }) => ({ type, texts }));
  const rows = (model: Model) => State.toCheck(model).rows.map(({ text }) => text);

  test("is what was put away, as soon as it's hidden or shown again", () => {
    const model = load(initial, [...gap, bill("luce.pdf")]);
    const hidden = State.dismissChecks(model);
    expect(asked(hidden)).toEqual([{ type: "dismissed", texts: [luce, missing] }]);
    expect(asked(State.restoreChecks({ ...hidden, actions: [] }))).toEqual([
      { type: "dismissed", texts: [] },
    ]);
    expect(rows(State.restoreChecks(hidden))).toHaveLength(2);
  });

  test("comes back with the settings, before the folder is read", () => {
    const opened = State.restored(initial, {
      ...saved,
      dismissed: [missing, luce],
      hideAmounts: true,
    });
    expect(opened).toMatchObject({ hideAmounts: true, dismissed: [missing, luce] });
    // The first folder doesn't count as another one: what was put away stays away.
    const read = load(opened, [...gap, bill("luce.pdf")]);
    expect(State.toCheck(read)).toEqual({ rows: [], hidden: 2 });
    expect(asked(read)).toEqual([]);
    // A host from before doesn't say, and nothing is hidden.
    expect(State.restored(initial, saved)).toMatchObject({ hideAmounts: false, dismissed: [] });
  });

  test("loses what isn't there to check any more, so that it shows if it comes back", () => {
    const opened = State.restored(initial, { ...saved, dismissed: [missing, luce] });
    // The bill is gone from the folder.
    const read = load(opened, gap);
    expect(read.dismissed).toEqual([missing]);
    expect(asked(read)).toEqual([{ type: "dismissed", texts: [missing] }]);
    const back = load({ ...read, actions: [] }, [...gap, bill("luce.pdf")]);
    expect(rows(back)).toEqual([luce]);
    expect(asked(back)).toEqual([]);
    // Another folder starts over, next time too.
    const moved = State.loaded(
      { ...read, actions: [] },
      { documents: gap, unreadable: [], folder: "/other", error: null },
    );
    expect(rows(moved)).toEqual([missing]);
    expect(asked(moved)).toEqual([{ type: "dismissed", texts: [] }]);
  });

  describe("what was typed for a year's 730", () => {
    /** What is asked of the native side for it. */
    const kept = (model: Model) =>
      model.actions.filter((action) => action.type === "declared").map(({ years }) => years);
    const typed = (model: Model) =>
      State.reside(State.declare(model, 2026, "medical", "1.250"), 2027, "it");

    test("is kept as soon as it changes, without the fields that are empty", () => {
      const model = typed(load(initial, autumn));
      expect(kept(model)).toEqual([
        { 2026: { medical: "1.250" } },
        { 2026: { medical: "1.250" }, 2027: { resident: "it" } },
      ]);
      // It is for the payslips of this folder, which the native side is told.
      expect(model.actions.filter((action) => action.type === "declared")).toMatchObject([
        { path: "/tmp" },
        { path: "/tmp" },
      ]);
      // Text that isn't an amount is what was typed all the same.
      const wrong = State.declare({ ...model, actions: [] }, 2026, "credits", "cento");
      expect(kept(wrong)).toEqual([
        { 2026: { medical: "1.250", credits: "cento" }, 2027: { resident: "it" } },
      ]);
      // A field that is emptied goes, and its year with it when it was the only one.
      const emptied = State.declare({ ...model, actions: [] }, 2026, "medical", "");
      expect(kept(emptied)).toEqual([{ 2027: { resident: "it" } }]);
      // What changes nothing asks for nothing.
      const same = State.reside(
        State.declare({ ...model, actions: [] }, 2026, "medical", "1.250"),
        2027,
        "it",
      );
      expect(same.actions).toEqual([]);
      expect(State.declare({ ...model, actions: [] }, 2028, "credits", "").actions).toEqual([]);
    });

    test("comes back with the settings, before the folder is read", () => {
      const opened = State.restored(initial, {
        ...saved,
        declared: { 2026: { medical: "1.250", credits: "cento" }, 2027: { resident: "it" } },
      });
      expect(State.declarationOf(opened, 2026)).toMatchObject({
        medical: "1.250",
        credits: "cento",
        deductible: null,
        resident: null,
      });
      expect(State.declarationOf(opened, 2027)).toMatchObject({ medical: null, resident: "it" });
      // The first folder is the one that it was typed for, and nothing is asked again.
      const read = load(opened, autumn);
      expect(State.declarationOf(read, 2026).medical).toBe("1.250");
      expect(kept(read)).toEqual([]);
      // A host from before doesn't say, and nothing is typed.
      expect(State.restored(initial, saved).declared).toEqual({});
    });

    test("leaves out what the app of today doesn't know", () => {
      const opened = State.restored(initial, {
        ...saved,
        declared: {
          2026: { medical: "40", resident: "fr", altro: "7" },
          sempre: { medical: "9" },
        },
      });
      expect(opened.declared).toEqual({
        2026: {
          medical: "40",
          credits: null,
          deductible: null,
          resident: null,
          foreignTax: null,
          conventional: null,
        },
      });
      // The next change keeps what is left.
      expect(kept(State.declare(opened, 2026, "deductible", "12"))).toEqual([
        { 2026: { medical: "40", deductible: "12" } },
      ]);
    });

    test("is forgotten when another folder is chosen, next time too", () => {
      const model = { ...typed(load(initial, autumn)), actions: [] };
      const other = { documents: autumn, unreadable: [], folder: "/other", error: null };
      const moved = State.loaded(model, other);
      expect(moved.declared).toEqual({});
      expect(kept(moved)).toEqual([{}]);
      // Also when the other folder can't be read.
      const denied = State.loaded(model, {
        ...other,
        documents: [],
        error: "Operazione non permessa",
      });
      expect(denied.declared).toEqual({});
      expect(kept(denied)).toEqual([{}]);
      // The same folder read again keeps it.
      const again = State.loaded(model, { ...other, folder: "/tmp" });
      expect(State.declarationOf(again, 2027).resident).toBe("it");
      expect(kept(again)).toEqual([]);
    });
  });

  test("is whether the figures are hidden, which the widget follows", () => {
    const model = { ...load(initial, autumn), actions: [] };
    const hidden = State.hideAmounts(model, true);
    expect(hidden.hideAmounts).toBe(true);
    expect(hidden.actions).toMatchObject([
      { type: "hide-amounts", on: true },
      { type: "widget", glance: { month: "Dicembre 2026", net: "••• €" } },
    ]);
    const shown = State.hideAmounts({ ...hidden, actions: [] }, false);
    expect(shown.actions).toMatchObject([
      { type: "hide-amounts", on: false },
      { type: "widget", glance: { month: "Dicembre 2026", net: "800,00 €" } },
    ]);
    // A folder read while they are hidden gives the widget no figures either.
    const later = State.loaded(
      { ...hidden, actions: [] },
      {
        documents: [...autumn, simple("Gennaio 2027")],
        unreadable: [],
        folder: "/tmp",
        error: null,
      },
    );
    const glance = later.actions.find((action) => action.type === "widget")?.glance;
    expect(glance).toMatchObject({ month: "Gennaio 2027", net: "••• €" });
    // Its columns keep their heights, which the widget draws without any number.
    expect(JSON.stringify({ ...glance, bars: [] })).not.toMatch(/\d[\d.,]*\s?€/);
    // Before the folder is read, and when it can't be, the widget is left alone.
    expect(State.hideAmounts(initial, true).actions).toMatchObject([{ type: "hide-amounts" }]);
    const denied = State.loaded(initial, {
      documents: [],
      unreadable: [],
      folder: "/tmp",
      error: "no",
    });
    expect(State.hideAmounts(denied, true).actions).toMatchObject([{ type: "hide-amounts" }]);
  });

  test("has a place in the menu bar, with the page of the lines", () => {
    expect(messageOf.hide).toEqual(Message.ToggledAmounts());
    expect(messageOf.lines).toEqual(Message.ChoseView({ view: "lines" }));
  });
});

test("only speaks up when automatic sync needs help", () => {
  const offline = State.deelImported(checking(), result({ auto: true, error: "Timeout" }));
  expect(offline).toMatchObject({ notices: [], deel: { notice: null, checkedAt: null } });
  expect(State.told(offline, HOUR).actions).toHaveLength(2);

  const expired = result({ auto: true, error: "Accedi di nuovo.", lasting: true });
  const stuck = State.deelImported(State.deelChecked(checking(), signedIn), expired);
  expect(stuck.notices).toMatchObject([{ tone: "bad" }]);
  expect(State.deelImported(stuck, expired).notices).toHaveLength(1);
  expect(State.told(stuck, HOUR).actions).toHaveLength(1);
  expect(types(State.visit(stuck, "settings"))).toContain("deel-check");
});

test("checks right away when automatic sync is turned on", () => {
  const model = State.told(load(initial, autumn), 0);
  expect(types(State.setAutoSync(model, true))).toEqual(["auto-sync", "deel-import"]);
  expect(types(State.setAutoSync(model, false))).toEqual(["auto-sync"]);
});

test("connects one assistant at a time", () => {
  const model = State.connectAgent(load(initial, autumn), "claude");
  expect(model.actions).toMatchObject([{ type: "agent-connect", name: "claude" }]);
  expect(State.connectAgent(model, "codex")).toBe(model);
});

test("knows which Node.js versions are recent enough", () => {
  expect([null, "20.19.0", "22.17.1", "22.18.0", "26.9.0"].map(nodeWorks)).toEqual([
    false,
    false,
    false,
    true,
    true,
  ]);
});

test("opens the latest year, and the year of a chosen month", () => {
  const model = load(initial, [simple("Dicembre 2025"), simple("Gennaio 2026")]);
  expect(model.openYears).toEqual([2026]);
  const older = State.select(model, "2025-12");
  expect(older.openYears).toEqual([2026, 2025]);
  expect(State.toggleYear(older, 2026).openYears).toEqual([2025]);
});

test("offers a newer version, and keeps offering it when installing fails", () => {
  const checking = State.checkUpdate(initial);
  expect(checking.actions).toEqual([{ id: 1, type: "update-check" }]);
  expect(State.checkUpdate(checking)).toBe(checking);

  const found = { version: "0.3.0", url: "https://example.com" };
  const offered = State.updateFinished(checking, { current: "0.2.0", found, error: null });
  expect(offered).toMatchObject({ update: { busy: null, found }, notices: [] });
  const importing = { ...offered, deel: { ...offered.deel, importing: true } };
  expect(State.installUpdate(importing)).toBe(importing);

  const installing = State.installUpdate(offered);
  expect(installing.actions.at(-1)).toMatchObject({ type: "update-install" });
  const failed = State.updateFinished(installing, { current: "0.2.0", found: null, error: "no" });
  expect(failed).toMatchObject({ update: { busy: null, found }, notices: [{ tone: "bad" }] });
});

test("says when there's nothing newer, once", () => {
  const check = (model: Model) =>
    State.updateFinished(State.checkUpdate(model), { current: "0.2.0", found: null, error: null });
  const model = check(check(initial));
  expect(model.notices).toEqual([{ tone: "good", text: "Hai già l'ultima versione, la 0.2.0." }]);
});

test("shows a year's recap, and steps through the years", () => {
  const model = load(initial, [simple("Dicembre 2025"), simple("Gennaio 2026")]);
  const year = State.visit(model, "year");
  expect(year).toMatchObject({ view: "year", year: 2026 });
  const older = State.stepMonth(year, -1);
  expect(older).toMatchObject({ view: "year", year: 2025, openYears: [2026, 2025] });
  expect(State.stepMonth(older, -1)).toBe(older);
  expect(State.stepMonth(older, 1)).toMatchObject({ view: "year", year: 2026 });
  // From the command line, it's the year of the month asked for.
  const asked = State.controlled(model, 1, { type: "show", month: "2025-12", view: "year" });
  expect(asked).toMatchObject({ view: "year", year: 2025, month: "2025-12", controlError: null });
  // A month opens from it as it does from the overview.
  expect(State.select(older, "2026-01").view).toBe("changes");
  // A year that has no payslips any more gives way to the latest.
  const gone = load(older, [simple("Gennaio 2026")]);
  expect(gone.view).toBe("year");
  expect(State.shownYear(gone)).toBe(2026);
  expect(State.visit(initial, "year")).toBe(initial);
});
