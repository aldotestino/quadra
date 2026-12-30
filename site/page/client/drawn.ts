import { Effect, Layer, Schema } from "effect";
import type { Renderer } from "effect/ui";

// The pages were drawn when the site was built. Each one's script takes it from there.

/** Where the page is. */
export const root = document.getElementById("page") ?? document.body;
/** What it was drawn from. */
export const state = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown))(
  document.getElementById("state")?.textContent,
) as Renderer.State;

export const run = <E>(page: Layer.Layer<never, E>) => page.pipe(Layer.launch, Effect.runFork);
