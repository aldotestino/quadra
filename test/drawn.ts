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

/** What the window is, drawn for these payslips. */
const drawn = (model: Model) =>
  (App.view as (model: Model, props: object) => unknown)({ ...model, dark: false }, {});

/** The words that an element shows, in their order. */
const wordsOf = (element: unknown): ReadonlyArray<string> => {
  if (typeof element !== "object" || element === null) return [];
  if ("_tag" in element && element._tag === "Text" && "text" in element) {
    return [String(element.text)];
  }
  return "children" in element && Array.isArray(element.children)
    ? element.children.flatMap(wordsOf)
    : [];
};

/** How the window says each thing that a pointer or VoiceOver can find by its name: what
 * is read aloud, as a button's label is. */
export const labelsOf = (model: Model): ReadonlyArray<string> => {
  const found: Array<string> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("attrs" in value && typeof value.attrs === "object" && value.attrs !== null) {
      const { accessibility_label: label } = value.attrs as { accessibility_label?: unknown };
      if (typeof label === "string") found.push(label);
    }
    for (const inside of Object.values(value)) walk(inside);
  };
  walk(drawn(model));
  return found;
};

/** The elements of the window that are told apart from their siblings by this name. */
export const namedOf = (model: Model, name: string) => {
  const found: Array<{ readonly width: unknown; readonly shows: ReadonlyArray<string> }> = [];
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if ("elementKey" in value && value.elementKey === name && "children" in value) {
      const [first] = value.children as ReadonlyArray<{ props?: { style?: { w?: unknown } } }>;
      // What a row of a chart starts with is its name, which has a width of its own.
      found.push({ width: first?.props?.style?.w, shows: wordsOf(value) });
    }
    for (const inside of Object.values(value)) walk(inside);
  };
  walk(drawn(model));
  return found;
};

/** Everything the window writes on its page and its sidebar, piece by piece. */
export const saysOf = (model: Model): ReadonlyArray<string> => wordsOf(drawn(model));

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

/** The rows of one of the window's lists: what each shows and is read as, what a click on
 * it sends, what a pointer over it says, how far in it starts and how it stands out. */
export const rowsOf = (model: Model, name: string) => {
  const [list] = tagged(model, "scroller").filter(({ elementKey }) => elementKey === name);
  if (list === undefined) throw new Error(`no list called ${name}`);
  return (list.children as ReadonlyArray<Record<string, unknown>>).map((row) => {
    const {
      hover_style: _,
      style,
      tooltip,
    } = (row.props ?? {}) as {
      hover_style?: unknown;
      style?: { pl?: number; bg?: string; text_color?: string };
      tooltip?: string;
    };
    const { accessibility_label: label } = (row.attrs ?? {}) as { accessibility_label?: string };
    const { click } = (row.handlers ?? {}) as { click?: unknown };
    return {
      key: row.elementKey,
      shows: wordsOf(row),
      label,
      click,
      tooltip,
      inset: style?.pl,
      selected: style?.bg !== undefined,
      // A row with a color of its own is quieter than the others, which have the window's.
      quiet: style?.text_color !== undefined,
    };
  });
};
