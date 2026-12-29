import { Cache } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ask } from "./cli.ts";
import { type Drawn, drawnAs, follow, hiddenFrom, loadingFrom } from "./figures.ts";

type Eye = { readonly hidden: boolean; readonly known: boolean };

/** What each widget and the menu last drew, kept between runs. */
const drawn = new Cache({ namespace: "drawn" });

/** Follows the app's eye, in every command that writes a figure. It asks each time and
 * keeps nothing, because the eye may have closed since the last time. `known` is false
 * while it asks. */
export const useEye = () => {
  const { data, isLoading } = usePromise(() => ask<boolean>("hidden"), [], { onError: () => {} });
  const hidden = hiddenFrom(data, isLoading);
  follow(hidden);
  return { hidden, known: data !== undefined || !isLoading };
};

/** Whether `surface`, a widget or the menu, is still loading: see `loadingFrom`. It
 * remembers what the surface drew when it was done, which is what Raycast shows until the
 * next time. */
export const useLoading = (surface: string, eye: Eye, reading: boolean, has: boolean) => {
  const last = drawn.get(surface);
  const loading = loadingFrom(eye, reading, has, last === undefined ? undefined : (last as Drawn));
  if (!loading) drawn.set(surface, drawnAs(eye.hidden));
  return loading;
};
