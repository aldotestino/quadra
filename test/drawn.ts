import { App } from "../src/app/App.ts";
import type { Model } from "../src/app/Model.ts";

/** Every element of the window that has this tag, as it is drawn. */
const tagged = (model: Model, tag: string) => {
  const found: Array<Record<string, unknown>> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("tag" in value && value.tag === tag && "elementKey" in value) {
      found.push(value as Record<string, unknown>);
    }
    for (const inside of Object.values(value)) walk(inside);
  };
  walk((App.view as (model: Model, props: object) => unknown)({ ...model, dark: false }, {}));
  return found;
};

/** What the arrows do to each field with a number, by its name. */
export const stepsOf = (model: Model) =>
  Object.fromEntries(
    tagged(model, "stepper").map(({ props }) => {
      const { label, step } = props as { label: string; step: number };
      return [label, step];
    }),
  );

/** One of the window's lists as it is drawn: the row it is asked to keep in sight, how
 * many rows it has, and that row with all it says. */
export const listOf = (model: Model, name: string) => {
  const found = tagged(model, "scroller").filter(({ elementKey }) => elementKey === name);
  const [list] = found;
  if (list === undefined || found.length > 1)
    throw new Error(`${found.length} lists called ${name}`);
  const { shown } = list.props as { shown: { index: number; key: unknown } | null };
  const children = list.children as ReadonlyArray<unknown>;
  return {
    shown,
    rows: children.length,
    row: shown === null ? undefined : JSON.stringify(children[shown.index]),
  };
};
