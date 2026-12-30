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
          node.classList.add("still");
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

// The terminal

const Printed = Schema.Struct({
  tab: Schema.Number,
  /** How many of its lines have their answer. */
  answers: Schema.Number,
});

/** Follows what the terminal prints, and types from wherever it's clicked. */
export const Follow = Mount.make(
  "Follow",
  { args: Printed },
  Effect.fnUntraced(function* (
    node: HTMLElement,
    first: typeof Printed.Type,
    changes: Stream.Stream<typeof Printed.Type>,
  ) {
    const type = () => node.querySelector("input")?.focus({ preventScroll: true });
    yield* listen(node, "click", () => {
      // Who has selected something is about to copy it.
      if (getSelection()?.isCollapsed !== false) type();
    });
    let { tab } = first;
    yield* Stream.runForEach(changes, (args) =>
      Effect.sync(() => {
        node.scrollTop = node.scrollHeight;
        if (args.tab !== tab) type();
        tab = args.tab;
      }),
    ).pipe(Effect.forkScoped);
    return Component.noop;
  }),
);

// The name at the end

const NAME = "Buste Paga";
/** An 8×8 ordered dither: how dark each dot's place has to be for the dot to be there. */
const ORDER = Array.from({ length: 64 }, (_, i) => {
  const [x, y] = [i % 8, i >> 3];
  let order = 0;
  for (let bit = 0; bit < 3; bit++) {
    const [a, b] = [(x >> bit) & 1, (y >> bit) & 1];
    order = (order << 2) | ((a ^ b) << 1) | b;
  }
  return (order + 0.5) / 64;
});
/** Where the letters start to come apart, as a share of their height. */
const SOLID = 0.26;
/** How much of them is left at the very bottom: without it the "g" would lose its tail. */
const LEFT = 0.2;
/** How long they take to come together, in milliseconds. */
const GATHER = 1400;

/** Draws the name as wide as the element, whole at the top and in fewer and fewer dots
 * towards the bottom. The dots move a little, and gather around the pointer. */
export const Dither = Mount.make(
  "Dither",
  {},
  Effect.fnUntraced(function* (node: HTMLElement) {
    const canvas = node.querySelector("canvas");
    const context = canvas?.getContext("2d");
    const [letters, dots] = [document.createElement("canvas"), document.createElement("canvas")];
    const [ink, mask] = [letters.getContext("2d"), dots.getContext("2d")];
    if (!canvas || !context || !ink || !mask) return Component.noop;
    node.classList.add("dithered");

    let size = 4;
    let image: ImageData | undefined;
    let [frame, seen, since] = [0, false, 0];
    const pointer = { x: 0, y: 0, near: 0, over: false };

    const draw = (now: number) => {
      if (image === undefined) return;
      const { data, height, width } = image;
      const gathered = calm() ? 1 : smooth(clamp((now - since) / GATHER));
      const time = calm() ? 0 : now / 1000;
      pointer.near = mix(pointer.near, pointer.over ? 1 : 0, 0.1);
      const reach = (width / 9) ** 2;
      for (let y = 0; y < height; y++) {
        const down = ((y / height - SOLID) / (1 - SOLID)) * (1 - LEFT) + (1 - gathered) * 1.6;
        for (let x = 0; x < width; x++) {
          const sway =
            0.07 * Math.sin(x * 0.045 + time * 0.8) + 0.05 * Math.sin(x * 0.019 - y * 0.07 - time);
          const far = ((x - pointer.x) ** 2 + (y - pointer.y) ** 2) / reach;
          const level = 1 - down + (down > 0 ? sway : 0) + pointer.near * 0.75 * Math.exp(-far);
          data[(y * width + x) * 4 + 3] = level > (ORDER[(y % 8) * 8 + (x % 8)] ?? 1) ? 255 : 0;
        }
      }
      mask.putImageData(image, 0, 0);
      context.globalCompositeOperation = "copy";
      context.imageSmoothingEnabled = false;
      context.drawImage(dots, 0, 0, width * size, height * size);
      context.globalCompositeOperation = "source-in";
      context.drawImage(letters, 0, 0);
    };
    const step = (now: number) => {
      draw(now);
      frame = seen && !calm() ? requestAnimationFrame(step) : 0;
    };
    const wake = () => {
      if (frame === 0) frame = requestAnimationFrame(step);
    };

    const measure = () => {
      const wide = node.clientWidth;
      if (wide === 0) return;
      const density = Math.min(2, devicePixelRatio);
      const { color, fontFamily } = getComputedStyle(node);
      const write = (pixels: number) => {
        ink.font = `700 ${pixels}px ${fontFamily}`;
        ink.letterSpacing = `${-0.045 * pixels}px`;
        return ink.measureText(NAME);
      };
      const trial = write(200);
      const pixels =
        (200 * wide * density) / (trial.actualBoundingBoxLeft + trial.actualBoundingBoxRight);
      const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: below } = write(pixels);
      const tall = Math.ceil(up + below);
      for (const each of [canvas, letters]) {
        each.width = Math.round(wide * density);
        each.height = tall;
      }
      canvas.style.height = `${tall / density}px`;
      // Changing its size forgets how it writes.
      const { actualBoundingBoxLeft: left } = write(pixels);
      ink.fillStyle = color;
      ink.fillText(NAME, left, up);
      size = Math.max(2, Math.round(wide / 440)) * density;
      dots.width = Math.ceil(canvas.width / size);
      dots.height = Math.ceil(tall / size);
      image = mask.createImageData(dots.width, dots.height);
      draw(performance.now());
    };

    yield* Effect.addFinalizer(() => Effect.sync(() => cancelAnimationFrame(frame)));
    yield* resized(node, measure);
    yield* listen(matchMedia("(prefers-color-scheme: dark)"), "change", measure);
    yield* listen(node, "pointermove", ({ clientX, clientY }: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = ((clientX - box.left) / box.width) * dots.width;
      pointer.y = ((clientY - box.top) / box.height) * dots.height;
      pointer.over = true;
    });
    yield* listen(node, "pointerleave", () => {
      pointer.over = false;
    });
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new IntersectionObserver(
          (entries) => {
            const now = entries.at(-1)?.isIntersecting ?? false;
            if (now && !seen) since = performance.now();
            seen = now;
            if (seen) wake();
          },
          { threshold: 0.15 },
        );
        observer.observe(node);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    );
    return Component.noop;
  }),
);
