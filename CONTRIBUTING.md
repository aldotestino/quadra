# Contributing to Quadra

Bug reports, plugins for other payslips, corrections to the tax rules and code are all welcome.
Write in English or Italian, as you prefer.

## Never share a real payslip

Everything here is public, and stays in the history after it's deleted. So no payslip, no
Certificazione Unica and no screenshot with real figures goes in an issue, a pull request, a
test or a commit. Neither does the output of `quadra text`, `quadra show` or
`quadra plugin rows` on a real one: it has names, tax codes and amounts.

- Describe the problem in words, or with invented figures: "the line `Z00020` is read with the
  sign turned around".
- For a screenshot, close the eye at the bottom of the sidebar first. It hides the figures, not
  the employers' names or the names of the lines.
- Tests have made-up payslips in the real layouts: `test/fixtures.ts` builds them.
- `bun site/demo.ts <folder>` writes made-up PDFs to try the app with.

Did it happen anyway? Delete it at once, and ask GitHub's support to remove what is cached.

## Reporting a bug

[Open an issue](https://github.com/aldotestino/quadra/issues/new/choose) with the version,
the system and who made the payslip, such as Zucchetti or SAP. A security problem goes
[in private](SECURITY.md) instead.

## Another payslip layout

The app itself only reads Deel's payslips. Any other layout is a plugin, one JavaScript file:
[Plugins](README.md#plugins) says how to make one, by hand or with an AI assistant.

To have yours in this repository, put it in `plugins`, with a made-up payslip of that layout in
`test/fixtures.ts` and its tests in `test/italy.test.ts` or `test/spain.test.ts`. Leave out names,
tax numbers and amounts of real people. Say in the pull request how many real payslips you tried
it on, and whether they all add up.

## Tax rules

[Every year](README.md#every-year) lists what changes and where it is. A pull request that
changes a rate, a threshold or a deduction links the law, the circular or the official page that
says so.

## Code

[Development](README.md#development) says what to install, how to run the app and where
things are. To try it without touching your own payslips, use a folder of its own, as it says
there. For something big, open an issue first, so that nobody works for nothing.

1. Fork the repository, and start a branch from `main`.
2. Make the change, with tests for what it does.
3. Run what the pull request's check runs:

   ```bash
   bun run typecheck && bun run lint && bun run fmt:check && bun test && bun run site
   ```

   If you changed `native`, run its tests too, on a Mac or on Windows: `cd native && cargo test`.
   If you changed `raycast`: `cd raycast && bun install && bun run typecheck`.

4. If the app changes for who uses it, run `bun run changeset` and describe the change for them.
   The site, the tests and the documents don't need one.
5. Open the pull request. Say what changes, how you checked it, and what you didn't check.

What the app says is in Italian. The code, its comments and the documents are in English. Follow
the style of what is around: short comments, which say why.

A pull request needs the approval of the [code owner](.github/CODEOWNERS) to be merged.

You can use AI tools. What you send is yours to understand and to answer for, and a real payslip
given to one reaches its provider.

## License

Quadra is under the [AGPL, version 3](LICENSE), and its Raycast extension under the
[MIT license](raycast/LICENSE). The two files of the app that the extension runs,
`src/domain/Format.ts` and `src/domain/Search.ts`, are under both. You keep the copyright of what
you contribute. By contributing you
agree that it's under the license of the part it goes in, and confirm that you have the right to
give it. If you copy code from elsewhere, say where it's from and under which license: it has to be
one that the AGPL allows.
