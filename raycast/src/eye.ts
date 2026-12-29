import { usePromise } from "@raycast/utils";
import { ask } from "./cli.ts";
import { follow, hiddenFrom } from "./figures.ts";

/** Follows the app's eye, in every command that writes a figure. It asks each time and
 * keeps nothing, because the eye may have closed since the last time. */
export const useEye = () => {
  const { data, isLoading } = usePromise(() => ask<boolean>("hidden"), [], { onError: () => {} });
  follow(hiddenFrom(data, isLoading));
};
