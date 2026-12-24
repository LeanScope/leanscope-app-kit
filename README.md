# @leanscope/app-kit-angular

Build Angular apps on LeanScope choreos. The kit holds everything an app needs that is not about
its own domain: it talks to the LeanScope Agent Server, signs the user in, launches an app
resource, binds screens to the session and brings a brandable design system.

Requires Angular 22 and LeanScope Agent Server 0.216.0 or newer.

## Entry points

| Import | What it holds |
|---|---|
| `@leanscope/app-kit-angular` | `provideLeanScope`, `LeanScopeSessionService`, `LeanScopeAuthService`, `authGuard`, `LeanScopeLaunch`, `AppAddress`, `AppLauncherService`, `LeanScopeAppsService`, `RepositoryResourcesService`, the agent server's types, answer fields, pending uploads, the session model |
| `@leanscope/app-kit-angular/binding` | `provideSessionBinding`, `LeanScopeSessionBinding`: which area of a screen stands for which choreo, which slot for which field |
| `@leanscope/app-kit-angular/ui` | `ls-pending-step-form`, `ls-support-widget`, `ls-sync-notice`, `[lsArea]`, the transcript |
| `@leanscope/app-kit-angular/design-system` | `DsButton`, `DsChip`, `DsIcon`, `DsMarkdown`, `DsStatus`, … and `BrandService` with its `BRAND_ID` token |
| `@leanscope/app-kit-angular/styles/tokens` | the design tokens (Sass): `@use '@leanscope/app-kit-angular/styles/tokens';` |

## Use

```ts
// app.config.ts
import { provideLeanScope } from '@leanscope/app-kit-angular';
import { BRAND_ID, BrandService } from '@leanscope/app-kit-angular/design-system';

export const appConfig: ApplicationConfig = {
  providers: [
    provideLeanScope(environment.leanscope),
    { provide: BRAND_ID, useValue: 'default' }, // a folder under public/brands/
    provideAppInitializer(() => inject(BrandService).init()),
  ],
};
```

`dompurify` and `marked` are peer dependencies (the markdown component uses them).

## Install

From npm, once it is published there:

```sh
npm install @leanscope/app-kit-angular
```

Until then, from the file of a GitHub release (no registry needed):

```sh
npm install https://github.com/LeanScope/leanscope-app-kit-angular/releases/download/v1.0.0-rc.0/leanscope-app-kit-angular-1.0.0-rc.0.tgz
```

The starter [angular-example-quickstart](https://github.com/LeanScope/angular-example-quickstart)
shows an app built on it.

## Work on the kit

```sh
npm install
npm test -- --watch=false   # the unit tests
npm run build               # the package, in dist/app-kit-angular
```

The sources are in `projects/app-kit-angular/`: `src/` (the main entry point), `binding/`, `ui/`,
`design-system/` and `styles/`. An entry point imports another one by its package name
(`@leanscope/app-kit-angular/binding`), never by a relative path.

To try an unpublished build in an app: `npm run pack`, then `npm install <path to the .tgz>` there.

## Release

Set the version in `projects/app-kit-angular/package.json` and note it in `RELEASES.md`, then push
a tag `v<version>`. The workflow tests, builds, attaches the package to a GitHub release and, when
the repository has the secret `NPM_TOKEN`, publishes it to npm.

## License

[MIT](LICENSE)
