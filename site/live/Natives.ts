import { PAGE, type Paper, svgOf } from "../paper.ts";
import { ICONS } from "./Icons.ts";

// The elements that the app's native side draws, from `native/src`, drawn by the browser.
// Each one says in its Rust file what its properties are.

export type Props = Readonly<Record<string, unknown>>;
/** Draws it, after the commit that made it or changed it. */
export type Draw = (props: Props) => void;
type Emit = (event: string, payload: unknown) => void;

/** The window that the elements are in. */
export interface Frame {
  /** Everything: what is drawn over the app is placed in it. */
  readonly root: HTMLElement;
  /** What is over the app: what hovering shows, the menus, the target of a drag. */
  readonly over: HTMLElement;
  /** A payslip's page, by the path of its PDF. */
  readonly paper: (path: string) => Paper | undefined;
  /** Takes what the app asks of the native side. */
  readonly asked: (actions: ReadonlyArray<unknown>) => void;
  /** Runs once the commit that is going on is over: only then can the app take a message. */
  readonly later: (run: () => void) => void;
}

const SVG = "http://www.w3.org/2000/svg";
const number = (value: unknown, otherwise = 0) => (typeof value === "number" ? value : otherwise);
const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown): ReadonlyArray<Props> =>
  Array.isArray(value) ? (value as ReadonlyArray<Props>) : [];

const make = (className: string, ...children: ReadonlyArray<Node | string>) => {
  const element = document.createElement("div");
  element.className = className;
  element.append(...children);
  return element;
};

/** A point of the screen in the window's own pixels: the page shows it larger or smaller. */
export const within = ({ root }: Frame, x: number, y: number) => {
  const box = root.getBoundingClientRect();
  const scale = box.width / root.offsetWidth || 1;
  return { x: (x - box.left) / scale, y: (y - box.top) / scale };
};

/** Puts something over the app, all of it inside the window. */
export const place = (frame: Frame, element: HTMLElement, x: number, y: number) => {
  const { offsetHeight: height, offsetWidth: width } = frame.root;
  const left = Math.max(8, Math.min(x, width - element.offsetWidth - 8));
  const top = Math.max(8, Math.min(y, height - element.offsetHeight - 8));
  element.style.translate = `${left}px ${top}px`;
};

/** What hovering an element shows, by the element. */
export const HINTS = new WeakMap<Element, Props>();

/** The table of a `hint`. */
export const table = (props: Props) => {
  const rows = list(props["rows"]).map((row) => {
    const dot = document.createElement("i");
    dot.style.background = text(row["color"]) || "transparent";
    const name = document.createElement("span");
    name.append(dot, text(row["name"]));
    const value = document.createElement("span");
    value.textContent = text(row["value"]);
    return make(row["strong"] === true ? "strong" : "", name, value);
  });
  const note = text(props["note"]);
  return [make("title", text(props["title"])), ...(note ? [make("note", note)] : []), ...rows];
};

const hint =
  (element: HTMLElement): Draw =>
  (props) => {
    HINTS.set(element, props);
  };

const scroller = (element: HTMLElement): Draw => {
  let last = "";
  return ({ shown }) => {
    const { index, key } = (shown ?? {}) as Props;
    const next = JSON.stringify(key ?? null);
    if (next === last) return;
    last = next;
    const child = element.children[number(index, -1)];
    if (!(child instanceof HTMLElement)) return;
    // Only as far as it takes, and only the list: never the page.
    const [top, bottom] = [child.offsetTop, child.offsetTop + child.offsetHeight];
    if (top < element.scrollTop) element.scrollTop = top;
    else if (bottom > element.scrollTop + element.clientHeight) {
      element.scrollTop = bottom - element.clientHeight;
    }
  };
};

const select = (element: HTMLElement, emit: Emit, frame: Frame): Draw => {
  let props: Props = {};
  let menu: HTMLElement | undefined;
  element.tabIndex = 0;
  element.setAttribute("role", "button");
  element.setAttribute("aria-haspopup", "listbox");
  const close = (focus: boolean) => {
    menu?.remove();
    menu = undefined;
    element.setAttribute("aria-expanded", "false");
    if (focus) element.focus({ preventScroll: true });
  };
  const open = () => {
    const options = list(props["options"]).map(({ name, selected }, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(selected === true));
      option.textContent = text(name);
      option.addEventListener("click", (event) => {
        event.stopPropagation();
        close(true);
        emit("choose", index);
      });
      return option;
    });
    menu = make("menu", ...options);
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", text(props["label"]));
    menu.style.minWidth = `${element.offsetWidth}px`;
    frame.over.append(menu);
    const box = element.getBoundingClientRect();
    const { x, y } = within(frame, box.left, box.bottom);
    place(frame, menu, x, y + 4);
    element.setAttribute("aria-expanded", "true");
    const chosen = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
    options[Math.max(0, chosen)]?.focus({ preventScroll: true });
    menu.addEventListener("keydown", (event) => {
      const at = options.findIndex((option) => option === document.activeElement);
      const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === "Escape" || event.key === "Tab") close(true);
      if (by !== undefined) options[at + by]?.focus({ preventScroll: true });
      if (by !== undefined || event.key === "Escape") event.preventDefault();
      event.stopPropagation();
    });
    menu.addEventListener("focusout", ({ relatedTarget }) => {
      if (!(relatedTarget instanceof Node && menu?.contains(relatedTarget))) close(false);
    });
  };
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    if (menu === undefined) open();
    else close(true);
  });
  element.addEventListener("keydown", (event) => {
    if (!["Enter", " ", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    open();
  });
  return (next) => {
    props = next;
    const chosen = list(props["options"]).find(({ selected }) => selected === true);
    element.setAttribute(
      "aria-label",
      [props["label"], chosen?.["name"]].filter(Boolean).map(text).join(", "),
    );
    element.classList.add("reacts", "hovers");
    element.style.setProperty("--hover-bg", text(props["hover"]));
  };
};

const stepper = (element: HTMLElement, emit: Emit): Draw => {
  element.addEventListener("keydown", (event) => {
    const sign = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (sign === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    emit("step", event.altKey ? sign / 10 : sign);
  });
  return () => {};
};

const dashes = (element: HTMLElement): Draw => {
  return ({ color }) => {
    element.style.backgroundImage = `repeating-linear-gradient(90deg, ${text(color)} 0 6px, transparent 6px 11px)`;
  };
};

/** Draws again when the element's size changes, and not before it has one. */
const sized = (
  element: HTMLElement,
  draw: (width: number, height: number, props: Props) => void,
) => {
  let last: Props = {};
  const again = () => {
    const { clientHeight, clientWidth } = element;
    if (clientWidth > 0 && clientHeight > 0) draw(clientWidth, clientHeight, last);
  };
  new ResizeObserver(again).observe(element);
  return (props: Props) => {
    last = props;
    again();
  };
};

let gradients = 0;

const area = (element: HTMLElement): Draw => {
  const id = `area-${gradients++}`;
  const svg = document.createElementNS(SVG, "svg");
  const dot = make("dot");
  element.append(svg, dot);
  let points: ReadonlyArray<readonly [number, number]> = [];
  let listening = false;
  const follow = (event: PointerEvent) => {
    const box = element.getBoundingClientRect();
    const at = Math.floor(((event.clientX - box.left) / box.width) * points.length);
    const point = points[at];
    dot.style.opacity = point === undefined ? "0" : "1";
    if (point !== undefined) dot.style.translate = `${point[0] - 6}px ${point[1] - 6}px`;
  };
  return sized(element, (width, height, props) => {
    // The pointer goes through to the columns under it, which are its siblings.
    if (!listening && element.parentElement !== null) {
      listening = true;
      element.parentElement.addEventListener("pointermove", follow);
      element.parentElement.addEventListener("pointerleave", () => (dot.style.opacity = "0"));
    }
    const values = Array.isArray(props["values"])
      ? props["values"].map((value) => number(value))
      : [];
    const color = text(props["color"]);
    const base = height * (1 - number(props["base"]));
    points = values.map((value, i) => [(width / values.length) * (i + 0.5), height * (1 - value)]);
    dot.style.background = color;
    const line = points.map(([x, y]) => `${x} ${y}`).join("L");
    const [first, last] = [points[0]?.[0] ?? 0, points.at(-1)?.[0] ?? 0];
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML =
      points.length < 2
        ? ""
        : `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity=".04"/></linearGradient><path d="M${first} ${base}L${line}L${last} ${base}Z" fill="url(#${id})"/><path d="M${line}" fill="none" stroke="${color}" stroke-width="2"/>`;
  });
};

const ribbons = (element: HTMLElement): Draw => {
  const id = `ribbons-${gradients++}`;
  const svg = document.createElementNS(SVG, "svg");
  element.append(svg);
  return sized(element, (width, height, props) => {
    const middle = width / 2;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = list(props["ribbons"])
      .map((ribbon, i) => {
        const [from, to, size] = [ribbon["from"], ribbon["to"], ribbon["size"]].map((n) =>
          number(n),
        );
        const [start, end] = [text(ribbon["start"]), text(ribbon["end"])];
        const [a, b, thick] = [from ?? 0, to ?? 0, size ?? 0];
        return `<linearGradient id="${id}-${i}" gradientUnits="userSpaceOnUse" x2="${width}" y2="0"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient><path fill="url(#${id}-${i})" opacity=".45" d="M0 ${a}C${middle} ${a} ${middle} ${b} ${width} ${b}V${b + thick}C${middle} ${b + thick} ${middle} ${a + thick} 0 ${a + thick}Z"/>`;
      })
      .join("");
  });
};

/** Room around the page. */
const MARGIN = 16;
/** The highlight's height, in PDF points. */
const MARK = 14;

const pdf = (element: HTMLElement, emit: Emit, frame: Frame): Draw => {
  const sheet = make("sheet");
  const mark = make("mark");
  const room = make("room", sheet);
  const pane = make("pane reacts scrolls", room);
  element.append(pane);
  let [path, marked, told] = ["", "", 0];
  let before: number | undefined;
  pane.addEventListener(
    "wheel",
    (event) => {
      // How a browser says that the trackpad was pinched.
      if (!event.ctrlKey) return;
      event.preventDefault();
      emit("pinched", -event.deltaY / 100);
    },
    { passive: false },
  );
  return sized(element, (width, height, props) => {
    const fits = {
      width: (width - 2 * MARGIN) / PAGE.width,
      height: (height - 2 * MARGIN) / PAGE.height,
    };
    const scale =
      props["fit"] === "custom"
        ? number(props["scale"], 1)
        : props["fit"] === "width"
          ? fits.width
          : Math.min(fits.width, fits.height);
    if (path !== props["path"]) {
      path = text(props["path"]);
      const paper = frame.paper(path);
      sheet.innerHTML =
        paper === undefined
          ? ""
          : `<svg viewBox="0 0 ${PAGE.width} ${PAGE.height}">${svgOf(paper)}</svg>`;
      sheet.append(mark);
    }
    const [wide, tall] = [PAGE.width * scale, PAGE.height * scale];
    // What was in the middle stays there.
    const middle = before === undefined ? 0 : (pane.scrollTop + height / 2 - MARGIN) / before;
    sheet.style.cssText = `width:${wide}px;height:${tall}px`;
    room.style.cssText = `min-width:${wide + 2 * MARGIN}px;min-height:${tall + 2 * MARGIN}px`;
    if (before !== undefined && before !== scale) {
      pane.scrollTop = middle * scale + MARGIN - height / 2;
      pane.scrollLeft = (wide + 2 * MARGIN - width) / 2;
    }
    before = scale;
    const line = props["mark"] as Props | null | undefined;
    mark.hidden = line === null || line === undefined;
    const y = PAGE.height - number(line?.["y"]);
    mark.style.cssText = `top:${(y - MARK / 2) * scale}px;height:${MARK * scale}px;background:${text(props["accent"])}`;
    const next = JSON.stringify(line ?? null);
    if (next !== marked) {
      marked = next;
      const at = y * scale + MARGIN;
      if (line && (at < pane.scrollTop + 20 || at > pane.scrollTop + height - 20)) {
        pane.scrollTop = at - height / 2;
      }
    }
    if (Math.abs(told - scale) > 0.001) {
      told = scale;
      frame.later(() => emit("scaled", scale));
    }
  });
};

const dropzone = (element: HTMLElement, _: Emit, frame: Frame): Draw => {
  const target = make("dropzone");
  frame.over.append(target);
  return (props) => {
    const icon = make("inbox");
    icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS["inbox"]}</svg>`;
    target.replaceChildren(
      make("target", icon, make("title", text(props["title"])), make("note", text(props["note"]))),
    );
    for (const name of ["accent", "background", "muted"]) {
      target.style.setProperty(`--${name}`, text(props[name]));
    }
    target.style.width = `${element.offsetWidth}px`;
  };
};

const library =
  (_element: HTMLElement, _emit: Emit, frame: Frame): Draw =>
  ({ actions }) => {
    if (Array.isArray(actions)) frame.asked(actions);
  };

const titlebar =
  (element: HTMLElement): Draw =>
  ({ buttons }) => {
    element.classList.toggle("lights", buttons !== undefined);
  };

export const NATIVES: Readonly<
  Record<string, (element: HTMLElement, emit: Emit, frame: Frame) => Draw>
> = {
  area,
  dashes,
  dropzone,
  hint,
  library,
  pdf,
  ribbons,
  scroller,
  select,
  stepper,
  titlebar,
};
