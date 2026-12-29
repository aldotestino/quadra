import { useCachedPromise } from "@raycast/utils";
import type { Overview } from "../../src/domain/News.ts";
import { ask } from "./cli.ts";

/** What the menu and the widget show. A widget can't show a toast, so they say what went
 * wrong themselves. */
export const useOverview = () =>
  useCachedPromise(() => ask<Overview>("overview"), [], { onError: () => {} });
