export type Color = `#${string}`;

const light = {
  background: "#F6F6F3",
  sidebar: "#EEEEE9",
  card: "#FFFFFF",
  ink: "#1C1C1A",
  muted: "#63635E",
  line: "#E7E7E2",
  hover: "#E7E7E1",
  selected: "#DDDDD6",
  /** The chosen one of several choices. */
  raised: "#FFFFFF",
  net: "#2A6FC9",
  social: "#1D9A84",
  fonte: "#7A5CC4",
  irpef: "#DD7A2B",
  local: "#C9A21A",
  tax730: "#CF4545",
  one: "#8A8A84",
  up: "#16805F",
  down: "#C23F3F",
} satisfies Record<string, Color>;

export type Theme = { readonly [K in keyof typeof light]: Color };

const dark: Theme = {
  background: "#161615",
  sidebar: "#1C1C1A",
  card: "#20201E",
  ink: "#F0F0EA",
  muted: "#A6A69E",
  line: "#2E2E2B",
  hover: "#292926",
  selected: "#343430",
  raised: "#41413C",
  net: "#4A8BE0",
  social: "#35B89F",
  fonte: "#A08AE6",
  irpef: "#EC9550",
  local: "#DCB93C",
  tax730: "#E76D6D",
  one: "#8F8F88",
  up: "#45C199",
  down: "#F08080",
};

export const themeOf = (isDark: boolean) => (isDark ? dark : light);
