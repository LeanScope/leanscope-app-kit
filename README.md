# LeanScope App Kit

Build apps on LeanScope choreos. The kit holds everything an app needs that is not about its own
domain: it talks to the LeanScope Agent Server, signs the user in, launches an app resource, binds
screens to the session and brings a brandable design system.

One repository, one package per UI framework, plus what they share:

| Folder | Package | State |
|---|---|---|
| [`packages/angular`](packages/angular) | `@leanscope/app-kit-angular` | 1.0.0-rc.13 |
| `packages/react` | `@leanscope/app-kit-react` | planned |
| `packages/core` | `@leanscope/app-kit-core`: what no framework owns (the agent server's types, SSE parser, answer fields, app address, design tokens) | planned; split off when the second framework needs it |
| [`packages/utils`](packages/utils) | `@leanscope/app-kit-utils`: the build scripts of an app as commands (settings from `.env`, site layout, brand check, token check) | 1.0.0-rc.13 |

The packages are released together, under one version.

Not to be confused with the [LeanScope Agent Kit](https://github.com/LeanScope/leanscope-agent-kit):
that is the plugin for the coding agent that helps you build; the app kit is what the app runs on.

## Install

See the package's own page, e.g. [`packages/angular`](packages/angular/README.md). The starter
[angular-example-quickstart](https://github.com/LeanScope/angular-example-quickstart) shows an app
built on it.

## Work on the kit

```sh
npm install
npm test -- --watch=false   # the unit tests of the Angular package
npm run test:utils          # the tests of the utils package
npm run build               # the Angular package, in dist/app-kit-angular
```

The Angular sources are in `packages/angular/`: `src/` (the main entry point), `binding/`, `ui/`,
`chat/`, `design-system/` and `styles/`. An entry point imports another one by its package name
(`@leanscope/app-kit-angular/binding`), never by a relative path.

To try an unpublished build in an app: `npm run pack` (both package files land in `dist/`), then
`npm install <path to the .tgz>` there.

## Release

Set the same version in `packages/angular/package.json`, `packages/utils/package.json` and the
root `package.json`, note it in `RELEASES.md`, then push a tag `v<version>`. The workflow tests,
builds, attaches both package files to a GitHub release and, when the repository has the secret
`NPM_TOKEN`, publishes them to npm.

## License

[MIT](LICENSE)
