import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Console, Effect } from "effect";
import { Desk } from "../page/Desk.ts";
import { Form } from "../page/Form.ts";
import { Zoom } from "../page/Zoom.ts";
import { gather, render } from "../render.ts";

// PROTOTYPE: three layouts of the site's page, to choose one. `bun run site:prototype`, then
// `?variant=A`, `B` or `C`, the arrows at the bottom, or ← and →. None of this is in what
// `bun run site` builds. Once one is chosen, this folder, the other two layouts and their
// styles go away.

const PORT = 4321;
const OUT = "dist/site-prototype";
const LAYOUTS = { zoom: Zoom, desk: Desk, form: Form };
const VARIANTS = [
  { key: "A", layout: "zoom", name: "Zoom: scorri e voli sull’app" },
  { key: "B", layout: "desk", name: "Bento: una schermata, l’app e il telecomando" },
  { key: "C", layout: "form", name: "Modulo: la pagina è una busta paga" },
] as const;
const STYLES = ["style.css", "live.css"];

/** The bar at the bottom. It's made to look like it isn't part of the page. */
const switcher = (at: number) => {
  const [previous, next] = [VARIANTS.at(at - 1), VARIANTS[(at + 1) % VARIANTS.length]];
  return `<div id="prototype" style="position:fixed;z-index:99;bottom:14px;left:50%;translate:-50%;display:flex;align-items:center;gap:4px;padding:5px;border-radius:99px;background:#ffe14d;color:#111;font:500 13px/1 system-ui;box-shadow:0 6px 24px #0006;white-space:nowrap">
  <a href="?variant=${previous?.key}" aria-label="Variante precedente" style="padding:8px 12px;color:inherit;text-decoration:none">←</a>
  <span>${VARIANTS[at]?.key} · ${VARIANTS[at]?.name}</span>
  <a href="?variant=${next?.key}" aria-label="Variante successiva" style="padding:8px 12px;color:inherit;text-decoration:none">→</a>
</div>
<script>
  addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable], .live")) return;
    const to = { ArrowLeft: "${previous?.key}", ArrowRight: "${next?.key}" }[event.key];
    if (to) location.search = "?variant=" + to;
  });
</script>`;
};

const program = Effect.gen(function* () {
  yield* gather(OUT, "site/prototype/client.ts", [
    ...STYLES,
    ...VARIANTS.map(({ layout }) => `${layout}.css`),
  ]);
  const pages = yield* Effect.forEach(VARIANTS, ({ key, layout }, i) =>
    render(LAYOUTS, layout, [...STYLES, `${layout}.css`], switcher(i)).pipe(
      Effect.map((html) => [key, html] as const),
    ),
  );
  const byKey = new Map<string, string>(pages);
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      Bun.serve({
        port: PORT,
        fetch: (request) => {
          const { pathname, searchParams } = new URL(request.url);
          if (pathname !== "/") return new Response(Bun.file(`${OUT}${pathname}`));
          const variant = searchParams.get("variant")?.toUpperCase() ?? "A";
          return new Response(byKey.get(variant) ?? byKey.get("A"), {
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        },
      }),
    ),
    (server) => Effect.promise(() => server.stop()),
  );
  yield* Console.log(`PROTOTYPE at http://localhost:${PORT}/?variant=A (or B, C)`);
  return yield* Effect.never;
}).pipe(Effect.scoped);

program.pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
