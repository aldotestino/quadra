import { Schema } from "effect";

// What the page has the app show, and where it looks at it from. This is only what the page
// needs to know: `site/live/Play.ts` says it to the app, which is loaded later.

export const Scene = Schema.Literals([
  "whole",
  "money",
  "changes",
  "pdf",
  "forecast",
  "lines",
  "hidden",
  "free",
]);
export type Scene = typeof Scene.Type;

/** The size of the app's window. */
export const WINDOW = { width: 1240, height: 860 } as const;

/** A part of the window, in its own pixels. */
export interface Part {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const WHOLE: Part = { x: 0, y: 0, w: WINDOW.width, h: WINDOW.height };

/** What is looked at when a scene starts, and when it ends. */
export const LOOKS: Readonly<Record<Scene, readonly [Part, Part]>> = {
  whole: [WHOLE, WHOLE],
  money: [
    { x: 236, y: 60, w: 470, h: 330 },
    { x: 252, y: 236, w: 700, h: 470 },
  ],
  changes: [
    { x: 240, y: 56, w: 520, h: 370 },
    { x: 240, y: 56, w: 980, h: 520 },
  ],
  pdf: [
    { x: 250, y: 60, w: 560, h: 420 },
    { x: 640, y: 200, w: 515, h: 300 },
  ],
  forecast: [
    { x: 246, y: 104, w: 545, h: 380 },
    { x: 246, y: 60, w: 980, h: 560 },
  ],
  lines: [
    { x: 236, y: 46, w: 520, h: 370 },
    { x: 576, y: 60, w: 652, h: 448 },
  ],
  hidden: [
    { x: 0, y: 60, w: 760, h: 540 },
    { x: 236, y: 56, w: 760, h: 540 },
  ],
  free: [WHOLE, WHOLE],
};

/** How the window has to be drawn for a part of it to fill a frame. */
export const aim = (part: Part, width: number, height: number) => {
  const scale = Math.min(width / part.w, height / part.h);
  // Never past the window's edges, and in the middle when there's room around it.
  const inside = (at: number, room: number, size: number) =>
    size * scale <= room
      ? (room - size * scale) / 2
      : Math.min(0, Math.max(room - size * scale, at));
  return {
    scale,
    x: inside(width / 2 - (part.x + part.w / 2) * scale, width, WINDOW.width),
    y: inside(height / 2 - (part.y + part.h / 2) * scale, height, WINDOW.height),
  };
};

export const mix = (from: number, to: number, at: number) => from + (to - from) * at;
export const between = (from: Part, to: Part, at: number): Part => ({
  x: mix(from.x, to.x, at),
  y: mix(from.y, to.y, at),
  w: mix(from.w, to.w, at),
  h: mix(from.h, to.h, at),
});
