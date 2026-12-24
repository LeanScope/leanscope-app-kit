# Agent instructions

This repository holds the package `@leanscope/app-kit-angular` (`projects/app-kit-angular/`): the
generic code of Angular apps built on LeanScope choreos. Apps install it; nothing here may know
about one app or one customer.

- Entry points: `src/` (main), `binding/`, `ui/`, `design-system/`, plus `styles/_tokens.scss`.
  One entry point imports another by its package name, never by a relative path. The main entry
  point imports no other.
- Angular 22, standalone, zoneless, signals, `OnPush`, `input()`/`output()`, `inject()`.
- Every exported name is public API: a rename or removal is a breaking change (semver).
- Before you say you're done: `npm test -- --watch=false` and `npm run build`. Both must pass.
- A change that is released gets a new version in `projects/app-kit-angular/package.json` and an
  entry in `RELEASES.md`. The first number is changed by the maintainer only.
- Always write **LeanScope** with a capital L and S, except where the context fixes the casing
  (file names, package names, URLs: lowercase; constants: caps).
