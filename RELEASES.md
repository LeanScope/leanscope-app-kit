# Release notes

## 1.0.0-rc.16 — 2026-12-30

- **The page no longer moves when dragged past its edge**, on a phone or with a trackpad: `styles/tokens`
  sets `overscroll-behavior: none` for both directions (it was the sideways one only). Pulling down on
  a phone no longer reloads the page either.

## 1.0.0-rc.15 — 2026-12-30

- **The session countdown no longer stops at 0:00 while the session runs.** Launching an app again restarts
  its session's clock; `LeanScopeSessionService` now follows the server's `deadline` frame (agent server 0.226.0).
- **At the deadline the service asks the server.** A restarted deadline is taken up, and an end the page
  missed (e.g. while the device slept) sets `state` to `ended`. With an older server the countdown disappears.
- **`LeanScopeSessionService.deadlineKnown`**: whether `expiresAt` is what the server enforces. The session
  light shows a countdown, or "without a time limit", only then, and none once the session is over.
  A test that replaces the service for `lsSessionLed` needs `deadlineKnown` and `state`.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.14 — 2026-12-30

- **The session light's hover tip shows its QR code again.** In production builds it was an empty
  square. When the code cannot be drawn, the tip leaves it out and the console says why.
- **The account is the right-most item of the top bar**, after the LeanScope logo, and its picture is
  smaller (70 %). `ls-user-avatar` has a white ground (`--color-surface`).
- **No swipe back**: `styles/tokens` sets `overscroll-behavior-x: none` on the page, so a sideways swipe
  on a trackpad no longer leaves the app.

## 1.0.0-rc.13 — 2026-12-29

- **A comment names its author.** `LeanScopeSessionService.addComment()` sends the signed-in user's
  login along, and the agent server (0.225.0) stores its e-mail address as the comment's `userEmail`.
  Without a login the comment has no author; an older server ignores the login.
  - When the login ran out, nothing is sent and the result is `401` with the code `login-expired`.
- **`ls-user-avatar`** (`…/ui`): a person's Gravatar by e-mail address, or else the initials. It is the
  picture of `ls-account-menu`, now usable for anyone. **Privacy:** the browser sends a SHA-256 hash of
  each address shown to gravatar.com.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.12 — 2026-12-29

- **`AppsPage` moves while it reads the repositories**: the brand's busy line (`ds-loading-line`), as in the
  chat, stands before the text. Reading every repository can take a while, and the page looked stuck.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.11 — 2026-12-29

- **`AppsPage`** in `…/ui`: an app opened directly lists the app resources that open at its own address,
  in every repository the user reaches, and starts the one picked. The app is then on the address, so the
  page has its whole state; a pasted session token does not bring that. Made for local testing: set
  `uiBaseUrl = http://localhost:<port>/` on the theme of an app resource of its own. Needs agent server
  0.224.0; with an older one no app matches, and "Show all apps" lists every app.
  - `scope: 'all'` lists the apps of every address, `connectLink: true` links to `/?variant=token`.
- **Entry variant `apps`** (`/?variant=apps`), for `entryVariantGuard('apps')`.
- **`opensAt(app, address)`**, and `uiBaseUrl` in `AppSummary`.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.10 — 2026-12-29

- **`SessionConnectPage` can be an app's start page.** Opened directly, without an app on the address,
  it says that apps are normally opened from LeanScope. It also shows `ls-account-menu`, so whoever is
  signed in can sign out there.
- **"Home" stays in the open app.** "Home", the logo and a crumb that links to `/` now keep the app's
  address (`repo`, `app`, `supportMode`); without it the app forgot its session. A page can add what
  "Home" does with **`ShellContext.home`**, e.g. show its first tab.
- **`missingConfig` asks only for what the app itself needs**: the agent server and the login. The
  session names repository and choreo. **`missingSessionConfig`** is the former list, for an app that
  starts a session of a choreo by itself (local development).
- `@leanscope/app-kit-utils`: without a `.env`, the hint asks for the login values only.

## 1.0.0-rc.9 — 2026-12-29

One shell for every app, and a login that can be required.

**`…/ui`: the frame of an app**

- **`ls-app-shell`** (`AppShell`) with **`ShellContext`**: logo, breadcrumb, and at the right end the
  session's light, the account and the LeanScope logo, which links to leanscope.ai. It steps aside
  inside a host's iframe (or with `?embedded`) and does not print.
- **`ls-session-light`**: the session's LED without a text. Its meaning is read out and stands in
  the hover tip, above the time left and the QR code.
- **`ls-account-menu`**: the user's picture, with "Sign out" in its menu. Signing out leaves the
  session too. **Privacy:** the picture is the user's Gravatar, so the browser sends a SHA-256 hash
  of the e-mail address to gravatar.com. Without one, the initials show.
- **`ls-section-bar`**, **`ls-panel-toggle`** and **`nav[lsNavTabs]`**: the bar with an app's
  sections as tabs. The tabs keep their place in every view, and one white pill slides between them.
- `[lsSessionLed]` takes a `session` (for an app whose session is not the root one) and a `note`,
  the first line of its tip.
- `SessionConnectPage` shows and hides its input with an eye icon inside the field.

**Login**

- **`loginRequired`** in `provideLeanScope`: a session token alone no longer opens the app, however
  it got there (address, QR code, pasted). `authGuard` asks for the login first; the token waits in
  the tab and opens its session afterwards. Inside a host's iframe the token is still enough. Off by
  default. It is a gate in the app: the agent server still accepts the token by itself.
- **An app launched from LeanScope takes the login along.** `LeanScopeLaunch.capture()` exchanges the
  one-time `loginCode` on the address (agent server 0.222.0) and `authGuard` waits for it. Such a
  login lasts about an hour and is not renewed; the session goes on without it, and the next launch
  asks for a login. With an older server nothing changes.
- The link behind the QR code no longer carries `?variant=token` or `login`.

**`…/design-system`, `…/chat` and styles**

- **`--page-background`**: the ground every page lies on, fixed to the window. The mixin `page-fade`
  in `@leanscope/app-kit-angular/styles/mixins` fades it in behind a bar that sticks to the bottom.
- **`ds-search-field`**, and **`ds-confirm-button`**: a trash button that asks in its own place.
- Icons `eye` and `eye-off`; **`send` is a paper plane now**, on a round button in
  `ls-chat-composer`.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.8 — 2026-12-28

- **Entry variants: `?variant=` on the address says which screen the app starts with.** An app
  resource in LeanScope can set it (agent server 0.220.0).
  - `token`: the page that joins a running session. An app adds a route on its start page's path,
    before the start page, with `canMatch: [entryVariantGuard('token')]`. So it needs no address of
    its own that the web host would have to serve.
  - `login`: the login, unless the user is signed in already. It needs no route.
  - Both go before a `?sessionToken=` on the same address: the token leaves the address bar as
    always, but its session is not opened.
- `entryVariantOf(search)` reads the variant. Any other value is the app's own and changes nothing.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.7 — 2026-12-28

- **Breaking, `@leanscope/app-kit-utils`: nothing in the kit is made for one host any more.** Where
  an app is deployed is the app's own decision. `leanscope-ng build` still copies the finished app
  to `dist/site`, but writes no Netlify `_redirects` there, and `APP_BASE_PATH` is gone.
  - An app hosted on Netlify brings the rule itself: `/* /index.html 200`, in its `netlify.toml` or
    as `public/_redirects`.
  - An app served under a path passes Angular's own option: `leanscope-ng build --base-href /<path>/`.
- `@leanscope/app-kit-angular` is unchanged; it carries the same version.

## 1.0.0-rc.6 — 2026-12-28

- **`SessionConnectPage`** in `…/ui`: a page that joins a running session with its token, or its
  whole address, pasted into a masked field. The token never gets onto the app's address. An app
  adds it as a route without a guard (`/connect`) and links to it. German for a `de` locale, else
  English; `language` overrides it, also as the route's `data`.
- **`LeanScopeLaunch.connect(input)`**: the same without the page. It looks the session up first
  and returns `connected`, `invalid`, `gone`, `unreachable` or `blocked` (no tab storage); unless
  it connects, the current session stays.
- **`sessionTokenFromInput(input)`**: the session token in a pasted token or address.
- A late answer about a session the tab has left no longer changes the one it holds now.
- `?sessionToken=` works as before.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.5 — 2026-12-25

The last chat parts both apps had as their own copies.

- **`ls-chat-answer-card`** in `…/chat`: one answer as a card, with the question it answers on
  top. The answer is the card's content, so each app shows what its session answers with (text,
  a chart, quotes); an element with `lsChatQuestion` replaces the plain question text, and
  `focused` sets the card off.
- **`ls-chat-thinking-card`** in `…/chat`: the card while the session works on a question, with
  what it is doing (`activity`, else the card's own text), the seconds since it began (they
  start over with the next question; screen readers do not hear them tick) and a skeleton.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.4 — 2026-12-25

- **`ls-chat-composer` takes a context and a drop.** `context` shows a chip above the field that
  says what the question refers to (`clearContext` is its "x"). As a drop target, the field
  offers itself while `dropActive`, with `dropHint`, and emits `dropped` for a drag of
  `dropType`; `reject()` shakes it when a drop adds nothing, and `announce()` tells screen
  readers what a drop did. What a drop does to the draft stays the app's. With this, the data
  dashboard's own question field is a thin wrapper around the library's.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.3 — 2026-12-25

What the group discussion's Analyse tab and the data dashboard both had as their own copies.

- **New entry point `@leanscope/app-kit-angular/chat`:** `ls-chat-composer` (the question field:
  one growing line, the characters left, Enter sends), `ls-chat-examples` (example questions as
  cards, plain texts or texts with an icon) and `ls-chat-examples-drawer` (the same cards as a
  panel above the field). They only emit (`ask`, `pick`, `closed`); the app decides how the
  session gets the question. Their own texts are German for a `de` locale, else English, and
  every one is an input.
- **`DsLoadingLine` (`ds-loading-line`)** in `…/design-system`: the brand's busy line as an
  inline loading indicator, with `buildLoadingLineShape`.
- `@leanscope/app-kit-utils` is unchanged; it carries the same version.

## 1.0.0-rc.2 — 2026-12-24

- **New package `@leanscope/app-kit-utils`:** the build scripts every app had copied
  (`scripts/run-ng.mjs`, `sync-env.mjs`, `check-brand.mjs`, `check-token.mjs`,
  `update-plugin.mjs`), as the commands `leanscope-ng`, `leanscope-env`, `leanscope-check-brand`,
  `leanscope-check-token` and `leanscope-update-plugin`. They work on the folder they run in.
  `@leanscope/app-kit-utils/env` exports the `.env` reading for an app's own scripts.
- `@leanscope/app-kit-angular` is unchanged; it carries the same version.

## 1.0.0-rc.1 — 2026-12-24

What the data dashboard had built on top of its own copy of the generic code, now for every app.

- **Why and when a session ends.** `LeanScopeSessionService` gains `endError` (the failure behind
  end reason `error`), `expiresAt` and `startedAt` (`GET …/config`), `serverVersion` and
  `diagnosticsUrl` (the session's server log in the agent server UI). A `410 session-ended` on
  attach ends the session with its cause instead of failing.
- **Changed:** an event stream that closes without a `session_ending` frame no longer counts as a
  normal end. The service asks the server once; if it cannot say why, the end reason is
  `connection-closed` (before: `terminal`).
- `notice` / `dismissNotice()`: the message of an `error` frame, dismissible. `error` still
  carries it too.
- `SessionMcpGateway`: the MCP servers a session reaches (`{controllerUrl}/mcp`), without an MCP
  token in the app.
- `formatSessionCountdown`, `sessionRemainingFraction`, `sessionHandoffUrl`, `isLoopbackUrl`,
  `controllerUrlFor`, `diagnosticsUrlFor`.
- `…/ui`: `[lsSessionLed]` (countdown, QR code to continue on a phone, versions, Shift-click to the
  server log; English or German by the configured locale) and `ls-session-donut`. `qrcode` is an
  optional peer dependency.
- `…/design-system`: `BrandService.chartTheme()` and `version`, `buildEchartsTheme`,
  `cssColorToRgb`.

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
