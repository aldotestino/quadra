import * as Format from "../../src/domain/Format.ts";

// The extension's figures follow the app's eye: while the app hides its own, these are dots
// too. Every figure is written through this file, with the app's own way of hiding them.

let hidden = true;

/** Whether to hide, from what the app said. Until it says, figures are hidden: Raycast
 * draws what it showed last before it asks. An app from before the eye fails to say, and
 * never hides. */
export const hiddenFrom = (said: boolean | undefined, asking: boolean) => said ?? asking;

/** What a widget or the menu last drew when it was done: Raycast keeps that on screen. */
export type Drawn = "dots" | "figures";

export const drawnAs = (hidden: boolean): Drawn => (hidden ? "dots" : "figures");

/** Whether a widget or the menu is still loading. While it is, Raycast keeps on screen
 * what it drew last, and once it isn't, Raycast may stop the run there.
 *
 * So until the app says, nothing is done: there is nothing safe to draw. With the eye
 * closed over figures that were drawn before, what is at hand is drawn at once, as dots,
 * and that run may never see what was read again. Every other time it waits for the
 * payslips to be read, or a new one, or an error, would never show. */
export const loadingFrom = (
  eye: { readonly hidden: boolean; readonly known: boolean },
  reading: boolean,
  has: boolean,
  last: Drawn | undefined,
) => !eye.known || (reading && !(eye.hidden && has && last !== "dots"));

/** Hides every figure written from now on, or shows them. */
export const follow = (hides: boolean) => {
  hidden = hides;
};

const written =
  <Values extends ReadonlyArray<unknown>, Text>(write: (...values: Values) => Text) =>
  (...values: Values): Text =>
    Format.withHidden(hidden, () => write(...values));

export const euro = written(Format.euro);
export const euroRounded = written(Format.euroRounded);
export const euroSigned = written(Format.euroSigned);
export const hours = written(Format.hours);
/** A sentence that the command wrote with its figures in it. */
export const said = written(Format.hide);

/** The points of a chart without their amounts: each as a share of the highest, so the line
 * keeps its shape. */
export const shares = (values: ReadonlyArray<number>): ReadonlyArray<number> => {
  if (!hidden) return values;
  const most = Math.max(...values.map(Math.abs), 0);
  return values.map((value) => (most === 0 ? 0 : value / most));
};
