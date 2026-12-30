import { HtmlHydrate } from "effect/ui/html";
import { Legal } from "../Legal.ts";
import { root, run, state } from "./drawn.ts";

run(HtmlHydrate.hydrate(Legal, HtmlHydrate.decodeProps(Legal, state), root, state));
