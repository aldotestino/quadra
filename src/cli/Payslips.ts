import { Context, Effect, FileSystem, Layer, Path, Option, Schedule, Schema } from "effect";
import { before, compare, fundYear, read, years } from "../domain/Analysis.ts";
import type { Request } from "../domain/Control.ts";
import { certificateKey, certificateTitle, checked } from "../domain/Certificate.ts";
import { COUNTRIES } from "../domain/Countries.ts";
import { summary } from "../domain/Deel.ts";
import { monthTitle, withHidden } from "../domain/Format.ts";
import { type Copy, plan } from "../domain/Import.ts";
import {
  arrived,
  certificatesArrived,
  differs,
  glance,
  SIGNED_OUT,
  unreadable,
} from "../domain/News.ts";
import type { Extraction } from "../domain/Pdf.ts";
import { filedTitle } from "../domain/Filed.ts";
import { abroadIn, type Declared, taxReturn } from "../domain/TaxReturn.ts";
import { Native, NativeError } from "./Native.ts";

export class NotFound extends Schema.TaggedError<NotFound, { readonly brand: unique symbol }>()(
  "NotFound",
  {
    message: Schema.String,
  },
) {}

export class Exists extends Schema.TaggedError<Exists, { readonly brand: unique symbol }>()(
  "Exists",
  {
    message: Schema.String,
  },
) {}

const NO_FILES: Extraction = { documents: [], unreadable: [] };

/** Which PDFs may be replaced: none, all, or only the ones of these months. */
export type Replace = boolean | ReadonlyArray<string>;

/** Everything the command line and the MCP server can do. */
export class Payslips extends Context.Service<Payslips>()("quadra/cli/Payslips", {
  make: Effect.gen(function* () {
    const native = yield* Native;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    // The folder can change while the MCP server runs, so read it each time.
    const extraction = native.folder.pipe(Effect.flatMap((folder) => native.extract([folder])));
    const library = extraction.pipe(
      Effect.map(({ documents, unreadable }) => read(documents, unreadable)),
    );

    /** One payslip and the one before it. The latest by default. */
    const month = Effect.fn("Payslips.month")(function* (key: Option.Option<string>) {
      const { payslips } = yield* library;
      const slip = Option.match(key, {
        onNone: () => payslips.at(-1),
        onSome: (wanted) => payslips.find((slip) => slip.key === wanted),
      });
      if (slip === undefined) {
        return yield* new NotFound({
          message: Option.match(key, {
            onNone: () => "There are no payslips in the folder",
            onSome: (wanted) => `No payslip for ${wanted}. Months are written YYYY-MM`,
          }),
        });
      }
      return { slip, previous: before(payslips, slip) };
    });

    /** Compares with the month before `to`, unless `from` is given. */
    const comparison = Effect.fn("Payslips.comparison")(function* (
      from: Option.Option<string>,
      to: Option.Option<string>,
    ) {
      const { previous, slip } = yield* month(to);
      const other = Option.isSome(from) ? (yield* month(from)).slip : previous;
      if (other === undefined) {
        return yield* new NotFound({ message: `Nothing comes before ${slip.key}` });
      }
      return compare(other, slip);
    });

    const text = Effect.fn("Payslips.text")(function* (key: Option.Option<string>) {
      const { slip } = yield* month(key);
      const { documents } = yield* native.extract([slip.path]);
      return documents[0]?.text ?? "";
    });

    const fund = Effect.fn("Payslips.fund")(function* (year: Option.Option<number>) {
      const payslips = (yield* library).payslips.filter((slip) => COUNTRIES[slip.country].fund);
      const latest = payslips.at(-1)?.year;
      const wanted = Option.getOrElse(year, () => latest);
      if (wanted === undefined || !payslips.some((slip) => slip.year === wanted)) {
        return yield* new NotFound({ message: `No Italian payslips for ${wanted ?? "any year"}` });
      }
      return fundYear(payslips, wanted);
    });

    /** The certificates held against their payslips: every year's, or only the wanted
     * one's. */
    const certificates = Effect.fn("Payslips.certificates")(function* (
      wanted: Option.Option<number>,
    ) {
      const { certificates, payslips } = yield* library;
      // None is an answer too: the folder doesn't have to have one.
      return certificates
        .filter(({ year }) => Option.isNone(wanted) || year === wanted.value)
        .map((certificate) => checked(certificate, payslips));
    });

    /** What a year's 730 should come to. The latest year that has enough for it by default. */
    const estimate = Effect.fn("Payslips.estimate")(function* (
      wanted: Option.Option<number>,
      declared: Declared,
    ) {
      const { certificates, filed, payslips } = yield* library;
      const of = (year: number) =>
        taxReturn(
          payslips,
          certificates,
          year,
          declared,
          filed.find((one) => one.year === year),
        );
      const years = [...payslips, ...certificates].map(({ year }) => year);
      const tried = Option.match(wanted, {
        onNone: () => [...new Set(years)].toSorted((a, b) => b - a),
        onSome: (year) => [year],
      }).flatMap((year) => of(year) ?? []);
      const done = tried.find((one) => "found" in one);
      if (done !== undefined && "found" in done) return done.found;
      const [first] = tried;
      // A year with pay of two countries waits to be told where the person lived.
      const asks =
        declared.resident === undefined &&
        Option.isSome(wanted) &&
        abroadIn(payslips, wanted.value) !== null;
      return yield* new NotFound({
        message:
          first !== undefined && "why" in first
            ? `${first.why}${asks ? ' Indica la residenza fiscale di quell\'anno: "it" o "es".' : ""}`
            : `No Italian payslips or certificates for ${Option.getOrElse(wanted, () => "any year")}`,
      });
    });

    /** Every year's totals, or only the wanted one's. */
    const yearTotals = Effect.fn("Payslips.years")(function* (wanted: Option.Option<number>) {
      const all = years((yield* library).payslips);
      if (Option.isNone(wanted)) return all;
      const found = all.filter(({ year }) => year === wanted.value);
      if (found.length > 0) return found;
      return yield* new NotFound({ message: `No payslips for ${wanted.value}` });
    });

    /** All the payslips, or a year's, with what needs attention in the folder. */
    const those = Effect.fn("Payslips.those")(function* (year: Option.Option<number>) {
      const { payslips, problems } = yield* library;
      const wanted = Option.match(year, {
        onNone: () => payslips,
        onSome: (only) => payslips.filter((slip) => slip.year === only),
      });
      if (wanted.length > 0) return { payslips: wanted, problems };
      return yield* new NotFound({
        message: Option.match(year, {
          onNone: () => "There are no payslips in the folder",
          onSome: (only) => `No payslips for ${only}`,
        }),
      });
    });

    /** Writes a new file, and never over another one: it could be a payslip. */
    const write = Effect.fn("Payslips.write")(function* (file: string, text: string) {
      const to = path.resolve(file);
      if (yield* fs.exists(to)) {
        return yield* new Exists({ message: `${to} is already there. Choose another name` });
      }
      yield* fs.writeFileString(to, text);
      return to;
    });

    /** Copies PDFs into the folder and says what happened to each. */
    const place = Effect.fn("Payslips.place")(function* (files: Extraction, replace: Replace) {
      const { certificates, filed, ignored, payslips } = yield* library;
      const { copies, notes, replacements } = plan(payslips, files, ignored, certificates, filed);
      yield* Effect.forEach(copies, (copy) => native.copy(copy, false), { discard: true });
      const agreed = replacements.filter(({ key }) =>
        typeof replace === "boolean" ? replace : replace.includes(key),
      );
      const waiting = replacements.filter((copy) => !agreed.includes(copy));
      yield* Effect.forEach(agreed, (copy) => native.copy(copy, true), { discard: true });
      const after = yield* library;
      // The payslips are in the folder by now, whatever happens to the widget.
      yield* native
        .widget(
          glance(after.payslips),
          withHidden(true, () => glance(after.payslips)),
        )
        .pipe(Effect.ignore);
      // A month's payslips are numbered in order, so a new one can change the others' keys.
      const placed = ({ name }: Copy) => after.payslips.find((known) => known.file === name);
      const keyOf = (copy: Copy) => placed(copy)?.key ?? copy.key;
      const describe = (copy: Copy) => {
        const slip = placed(copy);
        const certificate = after.certificates.find((known) => known.file === copy.name);
        const real = after.filed.find((known) => known.file === copy.name);
        return slip
          ? monthTitle(slip)
          : certificate
            ? `La ${certificateTitle(certificate)}`
            : real
              ? `La dichiarazione ${filedTitle(real)}`
              : copy.key;
      };
      return {
        added: copies.map(keyOf),
        replaced: agreed.map(keyOf),
        waiting: waiting.map(keyOf),
        notes: notes.map((note) => note.text),
        messages: [
          ...copies.map((copy) => `${describe(copy)} aggiunta come ${copy.name}.`),
          ...replacements.map((copy) =>
            agreed.includes(copy)
              ? `${describe(copy)} sostituita. Il vecchio file è nel Cestino.`
              : `${describe(copy)}: c'è già un PDF diverso, quindi non è stato sostituito.`,
          ),
          ...notes.map((note) => note.text),
        ],
        problems: after.problems,
      };
    });

    const add = Effect.fn("Payslips.add")(function* (
      paths: ReadonlyArray<string>,
      replace: Replace,
    ) {
      // A path that leads nowhere isn't a PDF that can't be read, and says so.
      const there = yield* Effect.forEach(paths, (file) => fs.exists(file));
      const found = paths.filter((_, i) => there[i] === true);
      const gone = paths
        .filter((_, i) => there[i] !== true)
        .map((file) => `${path.basename(file)}: il file non c'è.`);
      const files = found.length === 0 ? NO_FILES : yield* native.extract(found);
      const placed = yield* place(files, replace);
      return {
        ...placed,
        notes: [...gone, ...placed.notes],
        messages: [...placed.messages, ...gone],
      };
    });

    /** Downloads what is new or different on Deel and adds it. */
    const sync = Effect.fn("Payslips.sync")(function* (replace: Replace) {
      const temporary = yield* fs.makeTempDirectoryScoped({ prefix: "quadra-" });
      const fetched = yield* native.fetchDeel(path.join(temporary, "deel"), false);
      const { certificates, ignored, payslips } = yield* library;
      const found = summary(fetched, plan(payslips, fetched, ignored, certificates));
      const placed = yield* place(fetched, replace);
      return { ...placed, messages: [found, ...placed.messages] };
    }, Effect.scoped);

    /** The daily check: adds what is new on Deel, and sends notifications. Questions wait
     * for the window. It runs with the app open too, because macOS doesn't draw a window
     * that others cover, and until then the window's own check waits. */
    const background = Effect.fn("Payslips.background")(function* () {
      const { account, error } = yield* native.deel;
      if (account === null && error === null) return yield* native.notify([SIGNED_OUT]);

      const temporary = yield* fs.makeTempDirectoryScoped({ prefix: "quadra-" });
      // A Mac that has just woken up may not be online yet.
      const fetched = yield* native
        .fetchDeel(path.join(temporary, "deel"), true)
        .pipe(Effect.retry(Schedule.spaced("5 minutes").pipe(Schedule.upTo({ times: 5 }))));
      if (fetched.documents.length + fetched.unreadable.length === 0) return;

      const { certificates, ignored, payslips } = yield* library;
      const { replacements } = plan(payslips, fetched, ignored, certificates);
      const { added } = yield* place(fetched, false);
      const now = yield* library;
      const after = now.payslips;
      // A notification has no figures while the app hides its own. Not knowing counts as
      // hiding them: one that says less is no harm.
      const hides = yield* native.hidden.pipe(Effect.catch(() => Effect.succeed(true)));
      yield* native.notify([
        ...withHidden(hides, () =>
          arrived(
            after,
            after.filter((slip) => added.includes(slip.key)),
          ),
        ),
        ...certificatesArrived(
          now.certificates.filter((certificate) => added.includes(certificateKey(certificate))),
          after,
        ),
        ...differs(payslips.filter((slip) => replacements.some(({ key }) => key === slip.key))),
        ...unreadable(fetched.unreadable.length),
      ]);
    }, Effect.scoped);

    /** Asks the window, opening the app first when `launch` is set. */
    const control = Effect.fn("Payslips.control")(function* (request: Request, launch: boolean) {
      const closed = new NativeError({ message: "The app is not open" });
      const ask = native
        .request(request)
        .pipe(
          Effect.flatMap((reply) => (reply === null ? Effect.fail(closed) : Effect.succeed(reply))),
        );
      let reply = yield* native.request(request);
      if (reply === null) {
        if (!launch) return yield* closed;
        yield* native.launch;
        reply = yield* ask.pipe(
          Effect.retry(Schedule.spaced("300 millis").pipe(Schedule.upTo({ times: 30 }))),
        );
      }
      const error = reply.error ?? reply.status?.error;
      if (error) return yield* new NativeError({ message: error });
      if (reply.status === undefined) return yield* new NativeError({ message: "Empty reply" });
      return reply.status;
    });

    return {
      library,
      month: (key: Option.Option<string>) => month(key).pipe(Effect.map(({ slip }) => slip)),
      comparison,
      text,
      years: yearTotals,
      fund,
      certificates,
      estimate,
      those,
      write,
      add,
      sync,
      background,
      deel: native.deel,
      /** Whether the app hides its figures, for what shows them outside its window. */
      hidden: native.hidden,
      control,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(Native.layer));
}
