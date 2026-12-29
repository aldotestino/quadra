import * as Format from "../../src/domain/Format.ts";

// The extension's figures follow the app's eye: while the app hides its own, these are dots
// too. Every figure is written through this file, with the app's own way of hiding them.

let hidden = true;

/** Whether to hide, from what the app said. Until it says, figures are hidden: Raycast
 * draws what it showed last before it asks. An app from before the eye fails to say, and
 * never hides. */
export const hiddenFrom = (said: boolean | undefined, asking: boolean) => said ?? asking;

/** Whether a widget or the menu is still loading. While it is, Raycast keeps on screen
 * what it drew last, which is the figures of before when the eye has closed since. So
 * with the eye closed whatever there is to draw is drawn at once, with dots, without
 * waiting for the payslips to be read again. Until the app says, there is nothing to draw
 * that is safe. */
export const loadingFrom = (
  eye: { readonly hidden: boolean; readonly known: boolean },
  reading: boolean,
  has: boolean,
) => !eye.known || (reading && !(eye.hidden && has));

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
