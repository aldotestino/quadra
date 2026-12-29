import { Effect, Layer, Schema } from "effect";
import type { Renderer } from "effect/ui";
import { HtmlHydrate } from "effect/ui/html";
import { Site } from "./Site.ts";

// The page was drawn when the site was built. This takes it from there.

const [root, written] = [document.getElementById("page"), document.getElementById("state")];
if (root !== null && written !== null) {
  const state = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown))(
    written.textContent,
  ) as Renderer.State;
  HtmlHydrate.hydrate(Site, HtmlHydrate.decodeProps(Site, state), root, state).pipe(
    Layer.launch,
    Effect.runFork,
  );
}
