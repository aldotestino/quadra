import { HtmlHydrate } from "effect/ui/html";
import { Changelog } from "../Changelog.ts";
import { root, run, state } from "./drawn.ts";

run(HtmlHydrate.hydrate(Changelog, HtmlHydrate.decodeProps(Changelog, state), root, state));
