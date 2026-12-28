# @leanscope/app-kit-angular

Build Angular apps on LeanScope choreos. The kit holds everything an app needs that is not about
its own domain: it talks to the LeanScope Agent Server, signs the user in, launches an app
resource, binds screens to the session and brings a brandable design system.

Requires Angular 22 and LeanScope Agent Server 0.216.0 or newer.

## Entry points

| Import | What it holds |
|---|---|
| `@leanscope/app-kit-angular` | `provideLeanScope`, `LeanScopeSessionService`, `LeanScopeAuthService`, `authGuard`, `LeanScopeLaunch`, `AppAddress`, `AppLauncherService`, `LeanScopeAppsService`, `RepositoryResourcesService`, `SessionMcpGateway` (the session's MCP servers), the session countdown and handoff link, the agent server's types, answer fields, pending uploads, the session model |
| `@leanscope/app-kit-angular/binding` | `provideSessionBinding`, `LeanScopeSessionBinding`: which area of a screen stands for which choreo, which slot for which field |
| `@leanscope/app-kit-angular/ui` | `ls-pending-step-form`, `ls-support-widget`, `ls-sync-notice`, `[lsArea]`, `[lsSessionLed]`, `ls-session-donut`, `SessionConnectPage`, the transcript |
| `@leanscope/app-kit-angular/chat` | The parts of a screen that asks a session questions: `ls-chat-composer` (the question field), `ls-chat-examples` (example questions as cards), `ls-chat-examples-drawer`, `ls-chat-answer-card` (an answer under its question; the answer is the card's content) and `ls-chat-thinking-card` (the question in progress, with what the session is doing and the seconds since). They only emit; the app decides how the session gets the question. |
| `@leanscope/app-kit-angular/design-system` | `DsButton`, `DsChip`, `DsIcon`, `DsLoadingLine`, `DsMarkdown`, `DsStatus`, … and `BrandService` with its `BRAND_ID` token and the brand's ECharts theme |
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

`dompurify` and `marked` are peer dependencies (the markdown component uses them). `qrcode` is an
optional one: with it, `[lsSessionLed]` shows a QR code that opens the session on a phone.

### Join a running session

`SessionConnectPage` takes the token, or the whole address, of a running session in a masked
field. The token never gets onto the app's address. The route needs no guard, because the token is
the authorization:

```ts
// app.routes.ts
{
  path: 'connect',
  loadComponent: () => import('@leanscope/app-kit-angular/ui').then((m) => m.SessionConnectPage),
},
```

To show it on the start page's own address, `/?variant=token`, add a route before the start page:

```ts
{ path: '', pathMatch: 'full', canMatch: [entryVariantGuard('token')], loadComponent: … SessionConnectPage },
```

An app resource in LeanScope can set `variant` (agent server 0.220.0), and the server then opens the
app at that address:

- `token`: this page, even though the address also brings a session token.
- `login`: the login, unless the user is signed in already. It needs no route, only `authGuard`.

A host still hands a session over with `?sessionToken=…`. An app with a page of its own calls
`LeanScopeLaunch.connect(input)` and, once `connected`, loads its start page.

## Install

From npm, once it is published there:

```sh
npm install @leanscope/app-kit-angular
```

Until then, from the file of a GitHub release (no registry needed):

```sh
npm install https://github.com/LeanScope/leanscope-app-kit/releases/download/v1.0.0-rc.8/leanscope-app-kit-angular-1.0.0-rc.8.tgz
```

The starter [angular-example-quickstart](https://github.com/LeanScope/angular-example-quickstart)
shows an app built on it.
