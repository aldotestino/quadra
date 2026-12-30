import { HtmlHydrate } from "effect/ui/html";
import { Site } from "../Site.ts";
import { root, run, state } from "./drawn.ts";

run(HtmlHydrate.hydrate(Site, HtmlHydrate.decodeProps(Site, state), root, state));
