import { usePromise } from "@raycast/utils";
import { ask } from "./cli.ts";
import { follow, hiddenFrom } from "./figures.ts";

/** Follows the app's eye, in every command that writes a figure. It asks each time and
 * keeps nothing, because the eye may have closed since the last time. `known` is false
 * while it asks. */
export const useEye = () => {
  const { data, isLoading } = usePromise(() => ask<boolean>("hidden"), [], { onError: () => {} });
  const hidden = hiddenFrom(data, isLoading);
  follow(hidden);
  return { hidden, known: data !== undefined || !isLoading };
};
