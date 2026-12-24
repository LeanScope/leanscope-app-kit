# Release notes

## Repository layout — 2026-12-24

The repository is now `leanscope-app-kit` (before: `leanscope-app-kit-angular`) and holds one
package per UI framework under `packages/`. The Angular package moved from
`projects/app-kit-angular` to `packages/angular`; its name, version and API are unchanged. The
release file is now at
`https://github.com/LeanScope/leanscope-app-kit/releases/download/v1.0.0-rc.0/leanscope-app-kit-angular-1.0.0-rc.0.tgz`.

## 1.0.0-rc.0 — 2026-12-24

The first cut of the package: the generic LeanScope code of
[angular-example-session-timeline](https://github.com/LeanScope/angular-example-session-timeline)
0.24.0, which every app had copied so far.

- `@leanscope/app-kit-angular`: session service, login, launch of app resources, app address,
  repository resources, the agent server's types.
- `…/binding`: the session binding (areas and slots).
- `…/ui`: `ls-pending-step-form`, `ls-transcript`, `ls-support-widget`, `ls-sync-notice`,
  `[lsArea]`.
- `…/design-system`: the `ds-*` components and `BrandService`. New: the token `BRAND_ID` names the
  brand pack (before, the service read the app's own settings object).
- `…/styles/tokens`: the design tokens (Sass).

Needs Angular 22 and LeanScope Agent Server 0.216.0 or newer.
