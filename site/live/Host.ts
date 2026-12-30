import type { Renderer } from "effect/ui";
import { ICONS } from "./Icons.ts";
import { type Draw, type Frame, NATIVES, type Props } from "./Natives.ts";
import { css, scrolls } from "./Style.ts";

// Draws the app in the page. The app is written for `effect-gpui`, whose elements GPUI
// draws on a computer: this draws the same ones with the browser's, so that what is in the
// page is the app's own code, from its messages to its views.

/** What the host knows of an element that it made. */
interface Known {
  readonly tag: string;
  readonly props: Record<string, unknown>;
  events: Renderer.Events | undefined;
  /** For the elements that the app's native side draws. */
  readonly draw: Draw | undefined;
  /** Events that the element listens to already. */
  readonly heard: Set<string>;
}

type Emit = (event: string, payload: unknown) => void;

const TAGS: Readonly<Record<string, string>> = {
  button: "button",
  switch: "button",
  input: "input",
};

const text = (value: unknown) => (typeof value === "string" ? value : "");

export interface LiveHost extends Renderer.Host<Node> {
  /** Sends an event to the first element with this tag, as the native side does. */
  readonly tell: (tag: string, event: string, payload: unknown) => void;
}

export const makeHost = (frame: Frame, onCommit: () => void): LiveHost => {
  const elements = new WeakMap<Node, Known>();
  const byTag = new Map<string, HTMLElement>();
  const dirty = new Set<HTMLElement>();

  /** Gives an event to the element's handler, which is the only one that gets it. */
  const emitFrom =
    (element: HTMLElement): Emit =>
    (event, payload) => {
      const events = elements.get(element)?.events;
      const handler = events?.handlers[event];
      if (events !== undefined && handler !== undefined) events.dispatch(event, handler, payload);
    };

  /** Listens to the browser for an event of GPUI's. */
  const hear = (element: HTMLElement, known: Known, event: string) => {
    if (known.heard.has(event)) return;
    known.heard.add(event);
    const emit = emitFrom(element);
    const has = (name: string) => known.events?.handlers[name] !== undefined;
    if (event === "click") {
      element.addEventListener("click", (click) => {
        if (!has("click")) return;
        click.stopPropagation();
        emit("click", {
          click_count: click.detail,
          modifiers: {
            shift: click.shiftKey,
            control: click.ctrlKey,
            alt: click.altKey,
            platform: click.metaKey,
            function: false,
          },
        });
      });
    }
    if (event === "change" && element instanceof HTMLInputElement) {
      element.addEventListener("input", () => emit("change", element.value));
    }
    if (event === "change" && known.tag === "switch") {
      element.addEventListener("click", (click) => {
        click.stopPropagation();
        emit("change", known.props["checked"] !== true);
      });
    }
    if (event === "key_down") {
      element.addEventListener("keydown", (press) => {
        const key = press.key.replace(/^Arrow/, "").toLowerCase();
        const { keys } = (known.props["key_filter"] ?? {}) as { keys?: ReadonlyArray<string> };
        if (press.defaultPrevented || press.metaKey || press.ctrlKey || press.altKey) return;
        if (keys !== undefined && !keys.includes(key)) return;
        press.preventDefault();
        press.stopPropagation();
        emit("key_down", { key, keystroke: key, modifiers: {} });
      });
    }
  };

  /** Whether the pointer stops at the element. In GPUI the others let it through, to what
   * they are over. */
  const touched = (element: HTMLElement, { events, props, tag }: Known) => {
    const reacts =
      Object.keys(events?.handlers ?? {}).length > 0 ||
      props["hover_style"] !== undefined ||
      props["tooltip"] !== undefined ||
      tag === "hint" ||
      tag === "scroller" ||
      tag === "input" ||
      scrolls((props["style"] ?? {}) as Record<string, unknown>);
    element.classList.toggle("reacts", reacts);
  };

  const look = (element: HTMLElement, { props }: Known) => {
    const style = (props["style"] ?? {}) as Record<string, unknown>;
    const hover = props["hover_style"] as Record<string, unknown> | undefined;
    element.style.cssText = css(style, hover);
    element.classList.toggle("scrolls", scrolls(style));
    element.classList.toggle("hovers", hover?.["bg"] !== undefined);
    element.classList.toggle("fades", hover?.["opacity"] !== undefined);
  };

  return {
    elements: ["Gpui"],
    controlled: new Set(["value", "checked"]),
    runsMounts: false,

    createElement: (tag) => {
      const element = document.createElement(TAGS[tag] ?? "div");
      element.className = `g g-${tag}`;
      if (element instanceof HTMLButtonElement) element.type = "button";
      if (element instanceof HTMLInputElement) {
        element.type = "text";
        element.autocomplete = "off";
        element.spellcheck = false;
      }
      if (tag === "switch") element.setAttribute("role", "switch");
      const known: Known = {
        tag,
        props: {},
        events: undefined,
        draw: NATIVES[tag]?.(element, emitFrom(element), frame),
        heard: new Set(),
      };
      elements.set(element, known);
      byTag.set(tag, element);
      touched(element, known);
      if (known.draw !== undefined) dirty.add(element);
      return element;
    },
    createText: (text) => document.createTextNode(text),
    setText: (node, text) => {
      node.textContent = text;
    },
    setAttr: (node, name, value) => {
      if (!(node instanceof HTMLElement)) return;
      if (name === "accessibility_label") {
        if (value === undefined) node.removeAttribute("aria-label");
        else node.setAttribute("aria-label", value);
        // A name is only read on what has a role. A column of a chart is a picture.
        if (node instanceof HTMLDivElement && !node.hasAttribute("role")) {
          node.setAttribute("role", "img");
        }
      }
      // The page has its own.
      if (name === "id" && value !== undefined) node.dataset["id"] = value;
    },
    setProp: (node, name, value) => {
      const known = elements.get(node);
      if (known === undefined || !(node instanceof HTMLElement)) return;
      if (value === undefined) delete known.props[name];
      else known.props[name] = value;
      if (known.draw !== undefined) dirty.add(node);
      switch (name) {
        case "style":
        case "hover_style":
          look(node, known);
          touched(node, known);
          break;
        case "tooltip":
          if (value === undefined) delete node.dataset["tip"];
          else node.dataset["tip"] = text(value);
          touched(node, known);
          break;
        case "disabled":
          node.toggleAttribute("disabled", value === true);
          break;
        case "checked":
          node.setAttribute("aria-checked", String(value === true));
          break;
        case "value":
          if (node instanceof HTMLInputElement && node.value !== value) node.value = text(value);
          break;
        case "placeholder":
          node.setAttribute("placeholder", text(value));
          break;
        case "path":
          if (known.tag === "svg") {
            const name = text(value).replace(/^icons\/|\.svg$/g, "");
            // It comes from the list above, never from what someone wrote.
            node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
          }
          break;
        case "tab_stop":
          // The window itself takes the arrows, but only once someone is in it.
          node.tabIndex = -1;
          break;
      }
    },
    insertBefore: (parent, node, ref) => {
      parent.insertBefore(node, ref ?? null);
    },
    remove: (node) => {
      node.parentNode?.removeChild(node);
      if (node instanceof HTMLElement) dirty.delete(node);
    },
    parentOf: (node) => node.parentNode ?? undefined,
    nextOf: (node) => node.nextSibling ?? undefined,
    setEvents: (node, handlers, dispatch, options) => {
      const known = elements.get(node);
      if (known === undefined || !(node instanceof HTMLElement)) return;
      known.events = { handlers, dispatch, options };
      for (const event of Object.keys(handlers)) hear(node, known, event);
      touched(node, known);
    },
    commit: () => {
      const drawn = [...dirty];
      dirty.clear();
      for (const element of drawn) {
        const known = elements.get(element);
        if (element.isConnected) known?.draw?.(known.props as Props);
      }
      onCommit();
    },
    tell: (tag, event, payload) => {
      const element = byTag.get(tag);
      if (element !== undefined) emitFrom(element)(event, payload);
    },
  };
};
