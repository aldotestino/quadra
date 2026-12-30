import { version } from "../../package.json";
import { Effect, type Scope } from "effect";
import { Gpui } from "effect-gpui";
import { AtomRegistry } from "effect/reactivity";
import { Renderer } from "effect/ui";
import { App } from "../../src/app/App.ts";
import { type Action, Message, type Model, type ThemeChoice } from "../../src/app/Model.ts";
import type { Document } from "../../src/domain/Pdf.ts";
import { documentOf, type Paper, paperOf } from "../paper.ts";
import { DEMO } from "../payslips.ts";
import { type LiveHost, makeHost } from "./Host.ts";
import { type Frame, HINTS, place, table, within } from "./Natives.ts";

// The app, running in the page: its own code, from `src/app/App.ts`, with a host that draws
// in the browser and, here, what stands in for its native side. The payslips are made up,
// and the app reads them as it reads a PDF's text.

const FOLDER = "~/Documenti/payslips";
const DOWNLOADS = "~/Scaricati";

export interface Options {
  readonly system: "mac" | "windows";
  /** Leaves the last payslip out of the folder, to be added. */
  readonly missing: boolean;
  /** What the window shows, after each time that it's drawn. */
  readonly onDraw: (model: Model) => void;
}

export interface Live {
  readonly send: (message: Message) => void;
  readonly model: () => Model | undefined;
  /** Drops the last payslip on the window. */
  readonly drop: () => void;
  /** Says whether something is being dragged over the page. */
  readonly drag: (over: boolean) => void;
}

const papers = new Map<string, Paper>(
  DEMO.map((demo) => [`${demo.slip.key}.pdf`, paperOf(demo)] as const),
);

/** What the native side does, as far as a page can. */
const nativeSide = (options: Options, host: () => LiveHost) => {
  const all = DEMO.map((demo) => documentOf(demo, FOLDER));
  let documents: ReadonlyArray<Document> = options.missing ? all.slice(0, -1) : all;
  let theme: ThemeChoice = "system";
  let agents = [
    { id: "claude", connected: false },
    { id: "codex", connected: false },
    { id: "opencode", connected: false },
    { id: "vscode", connected: false },
  ];
  const handled = new Set<number>();
  const media = matchMedia("(prefers-color-scheme: dark)");

  const tell = (event: string, payload: unknown) => host().tell("library", event, payload);
  const appearance = () =>
    tell("appearance", theme === "system" ? media.matches : theme === "dark");
  const library = () => tell("library", { folder: FOLDER, error: null, documents, unreadable: [] });
  /** The last payslip, from outside the folder. */
  const offer = () => {
    const last = DEMO.at(-1);
    if (last === undefined) return;
    tell("offered", { documents: [documentOf(last, DOWNLOADS)], unreadable: [] });
  };

  const run = (action: Action) => {
    switch (action.type) {
      case "choose":
        offer();
        break;
      case "import": {
        const from = all.find(({ path }) =>
          path.endsWith((action.from ?? "").replace(DOWNLOADS, "")),
        );
        if (from !== undefined)
          documents = [...documents, { ...from, file: action.name ?? from.file }];
        library();
        break;
      }
      case "theme":
        theme = action.theme ?? "system";
        appearance();
        break;
      case "copy":
        void navigator.clipboard?.writeText(action.text ?? "").catch(() => {});
        break;
      case "export": {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([action.text ?? ""], { type: "text/csv" }));
        link.download = action.name ?? "buste-paga.csv";
        link.click();
        URL.revokeObjectURL(link.href);
        break;
      }
      case "deel-check":
        tell("deel", {
          node: "24.1.0",
          version: "1.0.0",
          account: { name: "Giulia Prova", organization: "Fantasia" },
          error: null,
        });
        break;
      case "deel-import":
        tell("deel-imported", {
          fetched: {
            documents: [],
            unreadable: [],
            total: documents.length,
            same: documents.length,
            failed: [],
          },
          error: null,
          lasting: false,
          auto: action.auto ?? false,
          at: performance.timeOrigin + performance.now(),
        });
        break;
      case "update-check":
        tell("update", { current: version, found: null, error: null });
        break;
      case "agent-connect":
        agents = agents.map((agent) =>
          agent.id === action.name ? { ...agent, connected: true } : agent,
        );
        tell("agents", agents);
        break;
      case "agents-check":
        tell("agents", agents);
        break;
      case "open":
        if (action.path?.startsWith("https://")) open(action.path, "_blank", "noopener");
        break;
      default:
        // The others are about files, notifications and widgets, which a page doesn't have.
        break;
    }
    tell("done", { id: action.id, error: null });
  };

  return {
    offer,
    media,
    appearance,
    asked: (actions: ReadonlyArray<unknown>) => {
      const fresh = (actions as ReadonlyArray<Action>).filter(({ id }) => !handled.has(id));
      for (const { id } of fresh) handled.add(id);
      if (fresh.length > 0) queueMicrotask(() => fresh.forEach(run));
    },
    start: () => {
      tell("settings", {
        theme,
        autoSync: false,
        notifications: true,
        hideAmounts: false,
        dismissed: [],
        system: {
          name: options.system,
          command:
            options.system === "mac"
              ? "/Applications/Quadra.app/Contents/Helpers/quadra"
              : "C:\\Users\\Giulia\\AppData\\Local\\Programs\\Quadra\\bin\\quadra.exe",
        },
      });
      appearance();
      library();
    },
  };
};

/** Shows what the element under the pointer has to say, as the app does. */
const hovering = (frame: Frame) => {
  const box = document.createElement("div");
  box.className = "tip";
  frame.over.append(box);
  let shown: Element | undefined;
  const hide = () => {
    shown = undefined;
    box.classList.remove("on");
  };
  const move = (event: PointerEvent) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const found = target?.closest(".g-hint, [data-tip]") ?? undefined;
    if (found === undefined || !(found instanceof HTMLElement)) return hide();
    const hint = HINTS.get(found);
    if (found !== shown) {
      shown = found;
      box.classList.remove("on");
      box.classList.toggle("words", hint === undefined);
      box.replaceChildren(...(hint === undefined ? [found.dataset["tip"] ?? ""] : table(hint)));
      requestAnimationFrame(() => found === shown && box.classList.add("on"));
    }
    if (hint === undefined) {
      const { bottom, left } = found.getBoundingClientRect();
      const { x, y } = within(frame, left, bottom);
      place(frame, box, x, y + 6);
    } else {
      const { x, y } = within(frame, event.clientX, event.clientY);
      // On the other side of the pointer when there's no room, rather than under it.
      const right = x + 16 + box.offsetWidth < frame.root.offsetWidth - 8;
      place(frame, box, right ? x + 16 : x - 16 - box.offsetWidth, y + 16);
    }
  };
  frame.root.addEventListener("pointermove", move);
  frame.root.addEventListener("pointerleave", hide);
  frame.root.addEventListener("pointerdown", hide);
};

/** The page scrolls until someone clicks in the window: then what is under the pointer
 * does, until the pointer leaves. */
const waking = (root: HTMLElement) => {
  root.addEventListener("pointerdown", ({ pointerType, target }) => {
    root.classList.add("awake");
    // The arrows go through the months from then on, as in the app.
    if (target instanceof Element && target.closest("button, input, [tabindex='0']") === null) {
      root.querySelector<HTMLElement>("[data-id='finestra']")?.focus({ preventScroll: true });
    }
    if (pointerType === "touch") root.classList.add("touched");
  });
  root.addEventListener("pointerleave", () => {
    if (!root.classList.contains("touched")) root.classList.remove("awake");
  });
};

/** Runs the app in this element, until the scope closes. */
export const run = (
  element: HTMLElement,
  options: Options,
): Effect.Effect<Live, never, Scope.Scope> =>
  Effect.gen(function* () {
    const root = document.createElement("div");
    root.className = `live ${options.system}`;
    const app = document.createElement("div");
    app.className = "app";
    const over = document.createElement("div");
    over.className = "over";
    root.append(app, over);

    const made: { host?: LiveHost } = {};
    const host = (): LiveHost => made.host ?? hosted;
    const native = nativeSide(options, host);
    const frame: Frame = {
      root,
      over,
      paper: (path) => papers.get(path.split("/").at(-1) ?? ""),
      asked: native.asked,
      later: (run) => queueMicrotask(run),
    };
    const drawn: { model?: () => Model | undefined } = {};
    const hosted = makeHost(frame, () => {
      const model = drawn.model?.();
      if (model === undefined) return;
      root.classList.toggle("dark", model.dark ?? false);
      options.onDraw(model);
    });
    made.host = hosted;

    yield* Effect.acquireRelease(
      Effect.sync(() => element.append(root)),
      () => Effect.sync(() => root.remove()),
    );
    const registry = yield* Effect.acquireRelease(
      Effect.sync(() => AtomRegistry.make()),
      (registry) => Effect.sync(() => registry.dispose()),
    );
    const mounted = yield* Renderer.mount(App, {}, app, { head: false }).pipe(
      Effect.provideService(Renderer.Renderer, { host: hosted }),
      // The app only needs to know that there is one.
      Effect.provideService(Gpui.Host, Gpui.Host.of({ container: app as never })),
      Effect.provideService(AtomRegistry.AtomRegistry, registry),
    );
    drawn.model = mounted.model;

    yield* Effect.acquireRelease(
      Effect.sync(() => native.media.addEventListener("change", native.appearance)),
      () => Effect.sync(() => native.media.removeEventListener("change", native.appearance)),
    );
    hovering(frame);
    waking(root);
    native.start();

    return {
      send: mounted.send,
      model: mounted.model,
      drop: native.offer,
      drag: (over) => root.classList.toggle("dragging", over),
    };
  });
