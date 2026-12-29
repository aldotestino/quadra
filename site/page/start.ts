import { Effect, Layer, Schema } from "effect";
import type { Renderer } from "effect/ui";
import { HtmlHydrate } from "effect/ui/html";
import { type Layout, site } from "./Site.ts";

// The page was drawn when the site was built. This takes it from there.

export const start = (layouts: Readonly<Record<string, Layout>>) => {
  const Site = site(layouts);
  const [root, written] = [document.getElementById("page"), document.getElementById("state")];
  if (root === null || written === null) return;
  const state = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown))(
    written.textContent,
  ) as Renderer.State;
  HtmlHydrate.hydrate(Site, HtmlHydrate.decodeProps(Site, state), root, state).pipe(
    Layer.launch,
    Effect.runFork,
  );
};
