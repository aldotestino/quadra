// GPUI's style methods, as `effect-gpui` names them, written as CSS.

type Style = Readonly<Record<string, unknown>>;

/** What the app gives is always a string or a number. */
const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? `${value}` : "";
const length = (value: unknown) => (typeof value === "number" ? `${value}px` : text(value));

/** What takes a length, and the properties that it sets. */
const LENGTHS: Readonly<Record<string, ReadonlyArray<string>>> = {
  w: ["width"],
  h: ["height"],
  size: ["width", "height"],
  min_w: ["min-width"],
  min_h: ["min-height"],
  max_w: ["max-width"],
  max_h: ["max-height"],
  m: ["margin"],
  mx: ["margin-left", "margin-right"],
  my: ["margin-top", "margin-bottom"],
  mt: ["margin-top"],
  mr: ["margin-right"],
  mb: ["margin-bottom"],
  ml: ["margin-left"],
  p: ["padding"],
  px: ["padding-left", "padding-right"],
  py: ["padding-top", "padding-bottom"],
  pt: ["padding-top"],
  pr: ["padding-right"],
  pb: ["padding-bottom"],
  pl: ["padding-left"],
  gap: ["gap"],
  gap_x: ["column-gap"],
  gap_y: ["row-gap"],
  top: ["top"],
  right: ["right"],
  bottom: ["bottom"],
  left: ["left"],
  rounded: ["border-radius"],
  border: ["border-width"],
  border_t: ["border-top-width"],
  border_r: ["border-right-width"],
  border_b: ["border-bottom-width"],
  border_l: ["border-left-width"],
  text_size: ["font-size"],
  line_height: ["line-height"],
};

const FLAGS: Readonly<Record<string, string>> = {
  size_full: "width:100%;height:100%",
  w_full: "width:100%",
  h_full: "height:100%",
  absolute: "position:absolute",
  relative: "position:relative",
  inset_0: "inset:0",
  flex: "display:flex",
  flex_row: "flex-direction:row",
  flex_col: "flex-direction:column",
  flex_1: "flex:1 1 0%",
  flex_none: "flex:none",
  flex_grow: "flex-grow:1",
  flex_shrink_0: "flex-shrink:0",
  flex_wrap: "flex-wrap:wrap",
  items_start: "align-items:flex-start",
  items_end: "align-items:flex-end",
  items_center: "align-items:center",
  items_stretch: "align-items:stretch",
  justify_start: "justify-content:flex-start",
  justify_end: "justify-content:flex-end",
  justify_center: "justify-content:center",
  justify_between: "justify-content:space-between",
  justify_around: "justify-content:space-around",
  overflow_hidden: "overflow:hidden",
  overflow_x_hidden: "overflow-x:hidden",
  overflow_y_hidden: "overflow-y:hidden",
  rounded_full: "border-radius:9999px",
  shadow_xs: "box-shadow:0 2px 1px #00000026",
  shadow_sm: "box-shadow:0 2px 1px #00000026",
  shadow_md: "box-shadow:0 6px 4px #0000004d",
  font_medium: "font-weight:500",
  font_semibold: "font-weight:600",
  font_bold: "font-weight:700",
  text_center: "text-align:center",
  italic: "font-style:italic",
  underline: "text-decoration:underline",
  truncate: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap",
  whitespace_normal: "white-space:normal",
  whitespace_nowrap: "white-space:nowrap",
};

const one = (key: string, value: unknown): string => {
  if (value === undefined || value === null || value === false) return "";
  const lengths = LENGTHS[key];
  if (lengths !== undefined) {
    return lengths.map((property) => `${property}:${length(value)}`).join(";");
  }
  switch (key) {
    case "bg":
      return `background-color:${text(value)}`;
    case "text_color":
      return `color:${text(value)}`;
    case "border_color":
      return `border-color:${text(value)}`;
    case "opacity":
      return `opacity:${text(value)}`;
    case "font_weight":
      return `font-weight:${text(value)}`;
    case "cursor":
      return `cursor:${text(value)}`;
    case "font_family":
      // The other one that the app asks for is the system's, which is the page's too.
      return value === "Menlo" ? "font-family:ui-monospace,Menlo,Consolas,monospace" : "";
    default:
      return FLAGS[key] ?? "";
  }
};

/** Whether the element scrolls, which the host has to know. */
export const scrolls = (style: Style) => style["overflow_y_scroll"] === true;

/** In the order they are given: a later one can narrow an earlier one, as in GPUI. */
export const css = (style: Style, hover?: Style) =>
  [
    ...Object.entries(style).map(([key, value]) => one(key, value)),
    // `:hover` can't be written on an element, so `live.css` reads these.
    hover?.["bg"] !== undefined && `--hover-bg:${text(hover["bg"])}`,
    hover?.["opacity"] !== undefined && `--hover-opacity:${text(hover["opacity"])}`,
  ]
    .filter(Boolean)
    .join(";");
