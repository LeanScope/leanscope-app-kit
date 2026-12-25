# Agent instructions

This repository is the LeanScope App Kit: the generic code of apps built on LeanScope choreos, one
package per UI framework under `packages/`. So far there is `@leanscope/app-kit-angular`
(`packages/angular/`); `react`, `core` (what no framework owns) and `utils` (an app's build
scripts) are planned. Apps install the packages; nothing here may know about one app or one
customer. It is the "app kit", never the "agent kit" (that is the coding agent's plugin).

For `packages/angular`:

- Entry points: `src/` (main), `binding/`, `ui/`, `design-system/`, plus `styles/_tokens.scss`.
  One entry point imports another by its package name, never by a relative path. The main entry
  point imports no other.
- Angular 22, standalone, zoneless, signals, `OnPush`, `input()`/`output()`, `inject()`.
- Every exported name is public API: a rename or removal is a breaking change (semver).
- Before you say you're done: `npm test -- --watch=false` and `npm run build`. Both must pass.
- `packages/utils` is plain Node.js (ES modules, no build step, no dependencies): commands in
  `bin/`, shared code in `lib/`. A command works on the folder it runs in (`process.cwd()`).
  It must never print a value of `.env`, only names. Test with `npm run test:utils`.
- A change that is released gets the same new version in `packages/angular/package.json`,
  `packages/utils/package.json` and the root `package.json`, and an
  entry in `RELEASES.md`. The first number is changed by the maintainer only.
- Always write **LeanScope** with a capital L and S, except where the context fixes the casing
  (file names, package names, URLs: lowercase; constants: caps).
