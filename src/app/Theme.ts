export type Color = `#${string}`;

/** Cool neutrals. */
const light = {
  background: "#FFFFFF",
  sidebar: "#F4F4F6",
  card: "#FFFFFF",
  ink: "#1B1C20",
  muted: "#6A6D76",
  line: "#EAEAEE",
  hover: "#1B1C200A",
  selected: "#1B1C2012",
  /** The one strong color. What is taken from the gross only hints at one. */
  net: "#4F72DB",
  social: "#8DB8AE",
  fund: "#ADA3D6",
  irpef: "#E0B594",
  local: "#D8C894",
  tax730: "#DBA3A9",
  one: "#A3A6AF",
  up: "#23805F",
  down: "#C04A50",
} satisfies Record<string, Color>;

export type Colors = { readonly [K in keyof typeof light]: Color };
export type Theme = Colors;

const dark: Theme = {
  background: "#141517",
  sidebar: "#0B0C0D",
  card: "#1A1B1E",
  ink: "#EDEEF0",
  muted: "#8F939C",
  line: "#24262A",
  hover: "#FFFFFF0B",
  selected: "#FFFFFF14",
  net: "#6C8CEB",
  social: "#4F7F78",
  fund: "#756C9F",
  irpef: "#A67C5B",
  local: "#93855A",
  tax730: "#99656D",
  one: "#6E727B",
  up: "#5DBB93",
  down: "#E27D80",
};

export const themeOf = (isDark: boolean): Theme => (isDark ? dark : light);
