import { App } from "../src/app/App.ts";
import type { Model } from "../src/app/Model.ts";

/** One of the window's lists as it is drawn: the row it is asked to keep in sight, how
 * many rows it has, and that row with all it says. */
export const listOf = (model: Model, name: string) => {
  const found: Array<Record<string, unknown>> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("tag" in value && value.tag === "scroller" && "elementKey" in value) {
      if (value.elementKey === name) found.push(value as Record<string, unknown>);
    }
    for (const inside of Object.values(value)) walk(inside);
  };
  walk((App.view as (model: Model, props: object) => unknown)({ ...model, dark: false }, {}));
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
