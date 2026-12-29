import { Effect, Queue, Schema, Stream } from "effect";
import { Component, Mount } from "effect/ui";
import { aim, between, LOOKS, mix, type Part, Scene, WINDOW } from "./Scene.ts";

// What needs an element of the page: the app that runs in it, the camera over the app, the
// ribbons, and the payslip that can be dragged.

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs until the scope closes. */
const listen = (target: EventTarget, event: string, run: (event: any) => void) =>
  Effect.acquireRelease(
    Effect.sync(() => target.addEventListener(event, run, { passive: true })),
    () => Effect.sync(() => target.removeEventListener(event, run)),
  );
const resized = (element: Element, run: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new ResizeObserver(run);
      observer.observe(element);
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  );

/** Moves some numbers to where they should be, a little at each frame, and rests there. */
const followed = (pace: number, draw: (values: ReadonlyArray<number>) => void) => {
  let values: ReadonlyArray<number> = [];
  let target: ReadonlyArray<number> = [];
  let before = 0;
  let frame = 0;
  const step = (now: number) => {
    const by = 1 - Math.exp(-Math.min(64, now - before) / pace);
    before = now;
    const near = values.every((value, i) => Math.abs((target[i] ?? 0) - value) < 0.05);
    values = near ? target : values.map((value, i) => mix(value, target[i] ?? 0, by));
    draw(values);
    frame = near ? 0 : requestAnimationFrame(step);
  };
  return {
    to: (next: ReadonlyArray<number>, now = false) => {
      target = next;
      if (now || values.length === 0 || calm()) {
        values = next;
        draw(values);
      } else if (frame === 0) {
        before = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    stop: () => cancelAnimationFrame(frame),
  };
};

// The app

export const AppArgs = Schema.Struct({
  scene: Scene,
  /** How far into the scene it is, from 0 to 1. */
  at: Schema.Number,
  hidden: Schema.Boolean,
  /** How many times the last payslip was dropped on the window. */
  drops: Schema.Number,
  dragging: Schema.Boolean,
});
export const AppReport = Schema.Struct({
  hidden: Schema.Boolean,
  /** Whether it has the payslip that it starts without. */
  added: Schema.Boolean,
});
export type AppReport = typeof AppReport.Type;

/** Runs the app in the element, and says what it shows. Its code is asked for only once the
 * page is there. */
export const RunApp = Mount.makeStream(
  "RunApp",
  { args: AppArgs },
  (node: HTMLElement, first, changes) =>
    Stream.callback<AppReport>(
      Effect.fnUntraced(function* (queue) {
        yield* Effect.callback<void>((resume) => {
          const observer = new IntersectionObserver(
            (entries) => {
              if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
              observer.disconnect();
              resume(Effect.void);
            },
            { rootMargin: "600px" },
          );
          observer.observe(node);
          return Effect.sync(() => observer.disconnect());
        });
        const [{ run }, { cover, play }] = yield* Effect.promise(() =>
          Promise.all([import("../live/Live.ts"), import("../live/Play.ts")]),
        );
        let last: AppReport | undefined;
        let asked = first.hidden;
        const live = yield* run(node, {
          system: document.documentElement.dataset["os"] === "windows" ? "windows" : "mac",
          missing: true,
          onDraw: ({ hideAmounts, payslips }) => {
            if (payslips.length === 0) return;
            const next = {
              hidden: hideAmounts,
              added: payslips.some(({ key }) => key === "2026-12"),
            };
            // Until it has done what the page asked, what it says of it is old.
            if (next.hidden !== asked && last === undefined) return;
            if (last?.hidden === next.hidden && last.added === next.added) return;
            last = next;
            Queue.offerUnsafe(queue, next);
          },
        });
        let { drops, scene } = first;
        for (const message of play(first.scene, first.at)) live.send(message);
        for (const message of cover(live.model(), first.hidden)) live.send(message);
        yield* Stream.runForEach(changes, (args) =>
          Effect.sync(() => {
            const isNew = args.scene !== scene;
            scene = args.scene;
            asked = args.hidden;
            // What someone does in the app stays, until the page moves on.
            if (isNew || (args.scene !== "free" && args.scene !== "whole")) {
              for (const message of play(args.scene, args.at)) live.send(message);
            }
            for (const message of cover(live.model(), args.hidden)) live.send(message);
            live.drag(args.dragging);
            if (args.drops !== drops) live.drop();
            drops = args.drops;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The camera

const film = (node: Element) => node.querySelector<HTMLElement>("[data-film]");
const shoot = (element: HTMLElement | null, part: Part, width: number, height: number) => {
  const { scale, x, y } = aim(part, width, height);
  if (element !== null) element.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
};

/** Keeps the app as large as its frame, and looks at a scene from close by. */
const Look = Schema.Struct({ scene: Scene, near: Schema.Boolean });
export const Frame = Mount.make(
  "Frame",
  { args: Look },
  Effect.fnUntraced(function* (
    node: HTMLElement,
    first: typeof Look.Type,
    changes: Stream.Stream<typeof Look.Type>,
  ) {
    let args = first;
    const camera = followed(150, ([x = 0, y = 0, w = 1, h = 1]) =>
      shoot(film(node), { x, y, w, h }, node.clientWidth, node.clientHeight),
    );
    yield* Effect.addFinalizer(() => Effect.sync(camera.stop));
    const look = (now: boolean) => {
      const [, part] = LOOKS[args.near ? args.scene : "whole"];
      camera.to([part.x, part.y, part.w, part.h], now);
    };
    yield* resized(node, () => look(true));
    yield* Stream.runForEach(changes, (next) =>
      Effect.sync(() => {
        args = next;
        look(false);
      }),
    ).pipe(Effect.forkScoped);
    return Component.noop;
  }),
);

/** Of each scene, the part that is spent looking and not moving on. */
const LOOKING = 0.62;
/** How much of the screen's height a scene is scrolled for. */
const LENGTH = 1.1;
const smooth = (at: number) => at * at * (3 - 2 * at);
const clamp = (at: number) => Math.min(1, Math.max(0, at));

const Reached = Schema.Struct({ scene: Scene, at: Schema.Number });

/** Flies over the app while the page scrolls: from the whole window to each scene, close by. */
export const Fly = Mount.makeStream(
  "Fly",
  { args: Schema.Struct({ scenes: Schema.Array(Scene) }) },
  (node: HTMLElement, { scenes }) =>
    Stream.callback<typeof Reached.Type>(
      Effect.fnUntraced(function* (queue) {
        const lens = node.querySelector<HTMLElement>("[data-lens]");
        if (lens === null) return;
        if (calm()) {
          const rest = () => shoot(film(node), LOOKS.whole[0], lens.clientWidth, lens.clientHeight);
          yield* resized(lens, rest);
          return;
        }
        node.classList.add("flying");
        node.style.setProperty("--length", String((scenes.length - 1) * LENGTH + 0.35));

        /** Where the window is on the screen, whole or close by. */
        const frameOf = (scene: Scene, width: number, height: number): Part => {
          const isWhole = scene === "whole" || scene === "free";
          if (isWhole) {
            const top = scene === "free" ? (width < 960 ? 190 : 150) : width < 960 ? 84 : 96;
            const w = Math.min(
              width - 36,
              scene === "whole" ? Math.max(width * 0.7, 700) : 1240,
              ((height - top - 28) * WINDOW.width) / WINDOW.height,
            );
            return { x: (width - w) / 2, y: top, w, h: (w * WINDOW.height) / WINDOW.width };
          }
          if (width < 960) {
            return { x: 18, y: 78, w: width - 36, h: Math.min(height * 0.5, width * 0.9) };
          }
          const room = Math.min(1320, width - 48);
          const w = room * 0.62;
          const h = Math.min(height - 150, w * 0.76);
          return { x: (width + room) / 2 - w, y: (height - h) / 2 + 24, w, h };
        };

        const camera = followed(85, (values) => {
          const [x = 0, y = 0, w = 1, h = 1, ...look] = values;
          const [px = 0, py = 0, pw = 1, ph = 1, tilt = 0] = look;
          lens.style.width = `${w}px`;
          lens.style.height = `${h}px`;
          lens.style.transform = `translate(${x}px, ${y}px) rotateX(${tilt * 22}deg) scale(${1 - tilt * 0.06})`;
          node.style.setProperty("--tilt", tilt.toFixed(3));
          shoot(film(node), { x: px, y: py, w: pw, h: ph }, w, h);
        });
        yield* Effect.addFinalizer(() => Effect.sync(camera.stop));

        let said = "";
        const read = (now: boolean) => {
          const { innerHeight: height } = window;
          const width = document.documentElement.clientWidth;
          const top = node.getBoundingClientRect().top;
          const along = clamp(-top / (height * LENGTH * (scenes.length - 1))) * (scenes.length - 1);
          const i = Math.min(scenes.length - 1, Math.floor(along));
          const here = along - i;
          const moving = smooth(clamp((here - LOOKING) / (1 - LOOKING)));
          const [scene, next] = [scenes[i] ?? "whole", scenes[i + 1] ?? scenes[i] ?? "whole"];
          const looked = clamp(here / LOOKING);
          const frame = between(
            frameOf(scene, width, height),
            frameOf(next, width, height),
            moving,
          );
          // A small screen stays close: from far away there would be nothing to read.
          const part = between(
            between(...LOOKS[scene], width < 960 ? looked * 0.3 : looked),
            LOOKS[next][0],
            moving,
          );
          const start = frameOf("whole", width, height);
          node.style.setProperty("--start-y", `${start.y}px`);
          node.style.setProperty("--start-h", `${start.h}px`);
          node.style.setProperty("--away", clamp(along * 3).toFixed(3));
          const tilt = clamp(top / (height * 0.7));
          camera.to(
            [frame.x, frame.y, frame.w, frame.h, part.x, part.y, part.w, part.h, tilt],
            now,
          );
          const reached =
            moving > 0.5 ? { scene: next, at: 0 } : { scene, at: Math.round(looked * 24) / 24 };
          const saying = `${reached.scene} ${reached.at}`;
          if (saying !== said) Queue.offerUnsafe(queue, reached);
          said = saying;
        };
        yield* listen(window, "scroll", () => read(false));
        yield* resized(document.documentElement, () => read(true));
      }),
    ),
);

const Near = Schema.Struct({ x: Schema.Number, y: Schema.Number, w: Schema.Number });

/** Backs away from a code on the payslip until the whole page is there. */
export const BackAway = Mount.make(
  "BackAway",
  { args: Near },
  Effect.fnUntraced(function* (node: HTMLElement, part: typeof Near.Type) {
    const sheet = node.querySelector<HTMLElement>("[data-sheet]");
    const slot = node.querySelector<HTMLElement>("[data-slot]");
    if (sheet === null || slot === null || calm()) return Component.noop;
    node.classList.add("flying");
    const camera = followed(90, ([x = 0, y = 0, scale = 1, at = 0]) => {
      sheet.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      node.style.setProperty("--at", at.toFixed(3));
    });
    yield* Effect.addFinalizer(() => Effect.sync(camera.stop));
    const read = (now: boolean) => {
      const { innerHeight: height } = window;
      const width = document.documentElement.clientWidth;
      const at = smooth(clamp(-node.getBoundingClientRect().top / (node.offsetHeight - height)));
      const { offsetLeft, offsetTop, offsetWidth } = slot;
      // Zooming is a matter of times, not of pixels.
      const full = offsetWidth / 595;
      const near = (width * 0.94) / part.w;
      const scale = near * (full / near) ** at;
      const rest = { x: offsetLeft, y: offsetTop };
      const close = { x: width * 0.03 - part.x * near, y: height * 0.3 - part.y * near };
      // The point that stays put while everything around it shrinks.
      const share = (near - scale) / (near - full);
      camera.to([mix(close.x, rest.x, share), mix(close.y, rest.y, share), scale, at], now);
    };
    yield* listen(window, "scroll", () => read(false));
    yield* resized(document.documentElement, () => read(true));
    return Component.noop;
  }),
);

// The ribbons between a payslip and what it means

const THICKEST = 30;
const THINNEST = 2;

const Pointed = Schema.Struct({ pointed: Schema.NullOr(Schema.Number) });
export const DrawRibbons = Mount.make(
  "DrawRibbons",
  { args: Pointed },
  Effect.fnUntraced(function* (
    node: SVGSVGElement,
    first: typeof Pointed.Type,
    changes: Stream.Stream<typeof Pointed.Type>,
  ) {
    const around = node.parentElement;
    if (around === null) return Component.noop;
    const all = (name: string) => [...around.querySelectorAll<HTMLElement>(`[${name}]`)];
    let { pointed } = first;
    const point = () => {
      for (const path of node.children) {
        path.classList.toggle("on", path.getAttribute("data-of") === String(pointed));
      }
    };
    const draw = () => {
      const box = node.getBoundingClientRect();
      // On a small screen one is under the other. The page may show it larger or smaller.
      if (box.width === 0) return;
      node.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
      const lines = all("data-line");
      const amount = (line: HTMLElement) => Number(line.dataset["amount"]);
      const most = Math.max(...lines.map(amount));
      const sizeOf = (line: HTMLElement) => Math.max(THINNEST, (amount(line) / most) * THICKEST);
      const middleOf = (element: HTMLElement) => {
        const { height, top } = element.getBoundingClientRect();
        return top - box.top + height / 2;
      };
      const paths = all("data-part").flatMap((part) => {
        const of = part.dataset["part"] ?? "";
        const own = lines.filter((line) => line.dataset["line"] === of);
        let to = middleOf(part) - own.reduce((height, line) => height + sizeOf(line), 0) / 2;
        return own.map((line) => {
          const size = sizeOf(line);
          const from = middleOf(line) - size / 2;
          const [right, middle] = [box.width, box.width / 2];
          const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("data-of", of);
          path.style.fill = part.style.getPropertyValue("--color");
          path.setAttribute(
            "d",
            `M0 ${from}C${middle} ${from} ${middle} ${to} ${right} ${to}V${to + size}C${middle} ${to + size} ${middle} ${from + size} 0 ${from + size}Z`,
          );
          to += size;
          return path;
        });
      });
      node.replaceChildren(...paths);
      point();
    };
    yield* resized(around, draw);
    yield* Stream.runForEach(changes, (next) =>
      Effect.sync(() => {
        pointed = next.pointed;
        point();
      }),
    ).pipe(Effect.forkScoped);
    return Component.noop;
  }),
);

// The payslip that can be dropped on the app

const Dragged = Schema.Struct({ over: Schema.Boolean, dropped: Schema.Boolean });
const BY_ITSELF = { duration: 700, easing: "cubic-bezier(.5,0,.2,1)" } as const;

/** Follows the pointer, and says when it's let go over the app. A click sends it there. */
export const Drag = Mount.makeStream("Drag", {}, (node: HTMLElement) =>
  Stream.callback<typeof Dragged.Type>(
    Effect.fnUntraced(function* (queue) {
      const target = () => document.querySelector("[data-lens]")?.getBoundingClientRect();
      let from: { readonly x: number; readonly y: number } | undefined;
      let [moved, over] = [false, false];
      const say = (next: boolean) => {
        if (next !== over) Queue.offerUnsafe(queue, { over: next, dropped: false });
        over = next;
      };
      const enter = () => {
        const box = target();
        if (box === undefined) return;
        const own = node.getBoundingClientRect();
        const x = box.left + box.width * 0.09 - own.left - own.width / 2;
        const y = box.top + box.height * 0.5 - own.top - own.height / 2;
        const now = node.style.translate || "0px 0px";
        say(true);
        node
          .animate(
            [
              { translate: now, scale: 1 },
              { translate: `${x}px ${y}px`, scale: 0.6, opacity: 1, offset: 0.75 },
              { translate: `${x}px ${y}px`, scale: 0.2, opacity: 0 },
            ],
            calm() ? { duration: 1 } : BY_ITSELF,
          )
          .addEventListener("finish", () => {
            node.style.translate = "";
            say(false);
            Queue.offerUnsafe(queue, { over: false, dropped: true });
          });
      };
      yield* listen(node, "pointerdown", (event: PointerEvent) => {
        node.setPointerCapture(event.pointerId);
        from = { x: event.clientX, y: event.clientY };
        moved = false;
      });
      yield* listen(node, "pointermove", (event: PointerEvent) => {
        if (from === undefined) return;
        const [x, y] = [event.clientX - from.x, event.clientY - from.y];
        moved ||= Math.hypot(x, y) > 5;
        if (!moved) return;
        node.classList.add("dragged");
        node.style.translate = `${x}px ${y}px`;
        const box = target();
        say(
          box !== undefined &&
            event.clientX > box.left &&
            event.clientX < box.right &&
            event.clientY > box.top &&
            event.clientY < box.bottom,
        );
      });
      const release = () => {
        node.classList.remove("dragged");
        from = undefined;
        if (!moved) return;
        if (over) return enter();
        node.animate([{ translate: node.style.translate }, { translate: "0px 0px" }], {
          duration: 350,
          easing: "cubic-bezier(.2,1.4,.4,1)",
        });
        node.style.translate = "";
      };
      yield* listen(node, "pointerup", release);
      yield* listen(node, "pointercancel", () => {
        over = false;
        release();
      });
      yield* listen(node, "click", () => {
        if (!moved) enter();
        moved = false;
      });
    }),
  ),
);
