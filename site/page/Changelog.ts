import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { bar, ending, SECTIONS, skip } from "./Parts.ts";
import { Release } from "./Release.ts";

// The page about the versions, `changelog.html`: each one's number stays beside what it brought.

const Message = UiSchema.TaggedEnum({});
type H = Html.H<typeof Message.Type>;

const picture = (h: H, [name, alt]: NonNullable<Release["shot"]>) =>
  h.picture.class("shot").children(
    h.source.attrs({ media: "(prefers-color-scheme: dark)", srcset: `shots/${name}-dark.webp` }),
    h.img.attrs({
      src: `shots/${name}-light.webp`,
      width: "2480",
      height: "1720",
      loading: "lazy",
      alt,
    }),
  );

const release = (h: H, { added, date, english, fixed, shot, title, version }: Release) =>
  h.article
    .class("release")
    .id(`v${version}`)
    .children(
      h.header.children(
        h.h2.children(h.a.attr("href", `#v${version}`).children(version)),
        date !== undefined && h.p.children(date),
      ),
      h.div.children(
        title !== undefined && h.h3.children(title),
        shot !== undefined && picture(h, shot),
        added !== undefined &&
          h.ul
            .class("added")
            .children(
              ...added.map(([name, text]) =>
                h.li.children(h.h4.children(name), h.p.children(text)),
              ),
            ),
        fixed !== undefined &&
          h.div
            .class("fixed")
            .children(
              h.h4.children(added === undefined ? "Corretto" : "E anche"),
              h.ul.children(...fixed.map((text) => h.li.children(text))),
            ),
        english !== undefined &&
          h.div
            .class("fixed")
            .attr("lang", "en")
            .children(h.ul.children(...english.map((text) => h.li.children(text)))),
      ),
    );

export const Changelog = Html.component({
  name: "Changelog",
  props: Schema.Struct({ version: Schema.String, releases: Schema.Array(Release) }),
  model: Schema.Struct({}),
  message: Message,
}).make({
  init: () => ({}),
  update: {},
  view: (h) =>
    h.div.children(
      skip(h),
      bar(h, SECTIONS, "./"),
      h.main
        .id("contenuto")
        .class("changelog")
        .children(h.h1.children("Novità"), ...h.props.releases.map((each) => release(h, each))),
      ending(h, h.props.version),
    ),
});
