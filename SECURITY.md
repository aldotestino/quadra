# Security

Quadra reads people's payslips, so a way to get at them, or to make the app run something it
shouldn't, matters.

**Don't open an issue for it.** Use
[Report a vulnerability](https://github.com/aldotestino/buste-paga/security/advisories/new),
which only the maintainers can read. Say which version and system it is about, and how to make it
happen. Use made-up payslips: `bun site/demo.ts <folder>` writes some.

Only the [latest release](https://github.com/aldotestino/buste-paga/releases/latest) gets fixes.
This is a project of volunteers, so there is no promised time for an answer, and no reward.

Two things are known, and aren't vulnerabilities:

- The app isn't notarized by Apple, nor signed for Windows, so both systems warn about it.
- An AI assistant that is connected to the app can read every payslip in its folder.
