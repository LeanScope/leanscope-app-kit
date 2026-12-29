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
| `@leanscope/app-kit-angular/ui` | `ls-pending-step-form`, `ls-support-widget`, `ls-sync-notice`, `[lsArea]`, `[lsSessionLed]`, `ls-session-donut`, `SessionConnectPage`, `AppsPage`, the transcript, and the frame of an app: `ls-app-shell` with `ShellContext`, `ls-section-bar`, `nav[lsNavTabs]`, `ls-panel-toggle`, `ls-session-light`, `ls-account-menu` |
| `@leanscope/app-kit-angular/chat` | The parts of a screen that asks a session questions: `ls-chat-composer` (the question field), `ls-chat-examples` (example questions as cards), `ls-chat-examples-drawer`, `ls-chat-answer-card` (an answer under its question; the answer is the card's content) and `ls-chat-thinking-card` (the question in progress, with what the session is doing and the seconds since). They only emit; the app decides how the session gets the question. |
| `@leanscope/app-kit-angular/design-system` | `DsButton`, `DsChip`, `DsIcon`, `DsLoadingLine`, `DsMarkdown`, `DsSearchField`, `DsConfirmButton`, `DsStatus`, … and `BrandService` with its `BRAND_ID` token and the brand's ECharts theme |
| `@leanscope/app-kit-angular/styles/tokens` | the design tokens (Sass): `@use '@leanscope/app-kit-angular/styles/tokens';` |
| `@leanscope/app-kit-angular/styles/mixins` | Sass mixins: `page-fade`, the page's ground fading in behind a bar that sticks to the bottom |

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

### The frame of an app

`AppShell` is one parent route; the pages are its children and fill it with `height: 100%`:

```ts
{
  path: '',
  loadComponent: () => import('@leanscope/app-kit-angular/ui').then((m) => m.AppShell),
  children: [ … ],
}
```

A page writes its breadcrumb and its session's state to `ShellContext` (`crumbs`, `status`). "Home"
and the logo lead to the start of the open app and keep its session; `ShellContext.home` adds what else
they do there, e.g. show the first tab. The app
brings the LeanScope logo as `public/leanscope-logo.svg`. Below the shell, a page with several views
puts its tabs into the section bar:

```html
<ls-section-bar>
  <ls-panel-toggle lsBarStart side="left" [(open)]="catalogOpen" [available]="view() === 'ask'"
    controls="catalog" showLabel="Show the catalog" hideLabel="Hide the catalog" />
  <nav lsNavTabs aria-label="View">
    <button type="button" [attr.aria-current]="view() === 'ask' ? 'page' : null">Ask</button>
  </nav>
</ls-section-bar>
```

`ls-account-menu`, part of the shell, shows the user's Gravatar: the browser sends a SHA-256 hash of
the e-mail address to gravatar.com. Say so in the app's privacy notice. `<ls-user-avatar [email]="…" />`
shows the same picture for anyone, e.g. the author of a comment; `--avatar-size` sets its size.

### Require a login

By default a session token opens the app without a login, e.g. for participants without an account.
With `provideLeanScope({ …, loginRequired: true })` the token alone is enough only inside a host's
iframe. Elsewhere `authGuard` asks for the login first, and the session opens right after it. Put
the guard on every route that shows a session, the connect page included.

An app that LeanScope launches for a signed-in user takes the login along (agent server 0.222.0): a
one-time `loginCode` on the address, exchanged by `LeanScopeLaunch.capture()`.

This is a gate in the app. The agent server accepts a session token by itself.

### Join a running session

`SessionConnectPage` takes the token, or the whole address, of a running session in a masked
field. The token never gets onto the app's address. The route needs no guard, because the token is
the authorization (with `loginRequired`, put `authGuard` on it):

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

An app opened directly best starts with `AppsPage` (below). An app that starts with this page instead
lets its start page's guard lead there. It then says that apps are normally opened from LeanScope,
and shows `ls-account-menu` to whoever is signed in.

An app resource in LeanScope can set `variant` (agent server 0.220.0), and the server then opens the
app at that address:

- `token`: this page, even though the address also brings a session token.
- `login`: the login, unless the user is signed in already. It needs no route, only `authGuard`.

A host still hands a session over with `?sessionToken=…`. An app with a page of its own calls
`LeanScopeLaunch.connect(input)` and, once `connected`, loads its start page.

### The apps at this address

`AppsPage` lists the app resources whose theme names the address the app runs at as its `uiBaseUrl`
(agent server 0.224.0), and starts the one picked. Let the start page's guard lead to `/?variant=apps`
when the address names no session, app or choreo:

```ts
{ path: '', pathMatch: 'full', canMatch: [entryVariantGuard('apps')], canActivate: [authGuard], loadComponent: … AppsPage },
```

To test an app locally, install it a second time as an app resource whose theme has
`uiBaseUrl = http://localhost:<port>/`, and open that address. Route `data` (with
`withComponentInputBinding()`): `scope: 'all'` lists the apps of every address, `connectLink: true` links
to the page for a session token. The list asks every repository the user reaches, so it can take a while.

## Install

From npm, once it is published there:

```sh
npm install @leanscope/app-kit-angular
```

Until then, from the file of a GitHub release (no registry needed):

```sh
npm install https://github.com/LeanScope/leanscope-app-kit/releases/download/v1.0.0-rc.13/leanscope-app-kit-angular-1.0.0-rc.13.tgz
```

The starter [angular-example-quickstart](https://github.com/LeanScope/angular-example-quickstart)
shows an app built on it.
