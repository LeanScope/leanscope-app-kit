/**
 * The app address: the one place that knows the URL scheme an app is opened with, and the one
 * owner of the session token that arrives on it (agent server 0.200.0, `docs/clean-app-urls.md`).
 *
 *   <uiBaseUrl>?repo=2449&app=<app ref>[&choreo=<choreo ref>][&resetSession=1]
 *              [&supportMode=off|reactive|proactive|dev][&variant=token|login|apps][&sessionToken=…]
 *
 * `app` and `choreo` are REFS: an entity's `customId` when it has one, else its `_guid`. The server
 * resolves either, and writes the same names onto the URLs it hands out. With hash routing the
 * parameters sit before the `#`, so this module reads `location.search`, never the router's query.
 *
 * The session token is no part of the address. It arrives on the URL, because that is how a server
 * hands it over, but it must not stay there: `takeSessionToken()` takes it off, and the caller
 * keeps it in this tab's sessionStorage, bound to the app the URL names (`appKeyOf`). A token is
 * never reused for another app (`tokenFor`), and never kept in localStorage: resuming a session
 * across tabs is the server's job (`POST /api/v1/apps/:appRef/launch`).
 *
 * Without a token the URL is the app's address: opening it launches the app (into `choreo`).
 *
 * A one-time login code (`loginCode`) may come with the token: LeanScope launched the app for a
 * signed-in user. It leaves the URL the same way and is exchanged for that login, once.
 *
 * `supportMode` says how the agent server's support widget accompanies the session (see
 * `SupportMode`). It describes who opened the page, not the session, so it stays on the address
 * through every navigation, and the widget gets the same name on its own URL.
 *
 * `variant` names the screen the app starts with (see `EntryVariant`). An app resource can set it,
 * and the server then puts it on the URL it opens the app at. An app may have variants of its own.
 *
 * Mirrors the agent server's reference client: `ui/src/transport/app-url-schema.ts`,
 * `session-credential.ts`, `choreo-url-sync.ts`. Pure, apart from `syncChoreoUrl`.
 */

import type { ChoreoStackFrame } from './agent-server.types';

/** The parameter names of an app address. */
export const APP_URL_PARAMS = {
  repo: 'repo',
  app: 'app',
  choreo: 'choreo',
  /** `1`: delete the user's own session of the app before launching it (start over). */
  resetSession: 'resetSession',
  /** How the support widget accompanies the session (`SupportMode`); absent = `off`. */
  supportMode: 'supportMode',
  /** The screen the app starts with (`EntryVariant`, or one of the app's own); absent = its usual. */
  variant: 'variant',
} as const;

/**
 * How the agent server's support widget accompanies the session:
 * - `off`: as for every enduser, no widget: the page answers the session's questions itself;
 * - `reactive`: one widget for the whole session, which only answers the user;
 * - `proactive`: the same, and it brings itself into play (quick messages, later a guided tour);
 * - `dev`: like `proactive`, with capabilities for the developer to come.
 */
export type SupportMode = 'off' | 'reactive' | 'proactive' | 'dev';

const SUPPORT_MODES: readonly SupportMode[] = ['off', 'reactive', 'proactive', 'dev'];

/** The support mode `search` names; absent or unknown is `off` (an unknown one is logged). */
export function supportModeOf(search: string): SupportMode {
  const raw = new URLSearchParams(search).get(APP_URL_PARAMS.supportMode)?.trim();
  if (!raw) return 'off';
  if ((SUPPORT_MODES as readonly string[]).includes(raw)) return raw as SupportMode;
  console.warn(`[support] unknown supportMode "${raw}" (${SUPPORT_MODES.join(', ')}): off`);
  return 'off';
}

/**
 * The screens an app of the kit can start with instead of its usual one:
 * - `token`: the page that joins a running session (`SessionConnectPage` in `…/ui`), also when the
 *   URL brings a session token;
 * - `login`: the login, unless the user is signed in already, also when the URL brings a session
 *   token. Signed in, the app starts as usual;
 * - `apps`: the app resources that open at this app's address (`AppsPage` in `…/ui`), to start one.
 */
export type EntryVariant = 'token' | 'login' | 'apps';

const ENTRY_VARIANTS: readonly EntryVariant[] = ['token', 'login', 'apps'];

/** The entry variant `search` names; `null` for none, or for one the kit does not know. */
export function entryVariantOf(search: string): EntryVariant | null {
  const raw = new URLSearchParams(search).get(APP_URL_PARAMS.variant)?.trim() ?? '';
  return ENTRY_VARIANTS.find((variant) => variant === raw) ?? null;
}

/** The parameter a session token arrives on. It never stays on the URL. */
export const SESSION_TOKEN_PARAM = 'sessionToken';

/** The parameter a one-time login code arrives on, next to the session token (agent server 0.222.0). */
export const LOGIN_CODE_PARAM = 'loginCode';

/** What an app URL names. */
export interface AppAddress {
  repositoryId: number;
  /** The app resource, by ref. */
  app: string;
  /** The choreo to start in, by ref; absent = the app's entry choreo. */
  choreo?: string;
  /** Delete the user's own session of the app first, so the launch starts over. */
  resetSession?: boolean;
  /** How the support widget accompanies the session; absent = `off`. */
  supportMode?: Exclude<SupportMode, 'off'>;
}

/** The token as this tab keeps it, with the app it was handed over with (`''` = none). */
export interface StoredSessionCredential {
  token: string;
  appKey: string;
}

/** The app address `search` names, or `null` when it names none. */
export function readAppAddress(search: string): AppAddress | null {
  const params = new URLSearchParams(search);
  const app = params.get(APP_URL_PARAMS.app)?.trim();
  const repositoryId = Number(params.get(APP_URL_PARAMS.repo));
  if (!app || !Number.isInteger(repositoryId) || repositoryId <= 0) return null;
  const choreo = params.get(APP_URL_PARAMS.choreo)?.trim();
  const resetSession = params.get(APP_URL_PARAMS.resetSession) === '1';
  const supportMode = supportModeOf(search);
  return {
    repositoryId,
    app,
    ...(choreo ? { choreo } : {}),
    ...(resetSession ? { resetSession } : {}),
    ...(supportMode !== 'off' ? { supportMode } : {}),
  };
}

/**
 * The query parameters of an app's address, for `router.navigate([...], { queryParams })`.
 * `supportMode` is written unless it is `off`, so a navigation keeps the page's support.
 */
export function appAddressParams(address: {
  repositoryId: number;
  app: string;
  choreo?: string;
  supportMode?: SupportMode;
}): Record<string, string> {
  return {
    [APP_URL_PARAMS.repo]: String(address.repositoryId),
    [APP_URL_PARAMS.app]: address.app,
    ...(address.choreo ? { [APP_URL_PARAMS.choreo]: address.choreo } : {}),
    ...(address.supportMode && address.supportMode !== 'off'
      ? { [APP_URL_PARAMS.supportMode]: address.supportMode }
      : {}),
  };
}

/**
 * `url` with `supportMode` on its query (an address the agent server hands back for a launch
 * names no support mode: the page keeps its own). `off` leaves the URL as it is.
 */
export function withSupportMode(url: string, mode: SupportMode | undefined): string {
  if (!mode || mode === 'off') return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set(APP_URL_PARAMS.supportMode, mode);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** `supportMode` as query parameters, for a navigation that leaves the app's address (`/apps`). */
export function supportModeParams(mode: SupportMode): Record<string, string> {
  return mode === 'off' ? {} : { [APP_URL_PARAMS.supportMode]: mode };
}

/** The app a URL names, as the key a token is bound to: `<repo>/<app ref>`, or `''` for none. */
export function appKeyOf(search: string): string {
  const address = readAppAddress(search);
  return address ? `${address.repositoryId}/${address.app}` : '';
}

/** `search` without its session token, and the token it carried (or `null`). */
export function takeSessionToken(search: string): { token: string | null; search: string } {
  const params = new URLSearchParams(search);
  const token = params.get(SESSION_TOKEN_PARAM)?.trim() || null;
  params.delete(SESSION_TOKEN_PARAM);
  const rest = params.toString();
  return { token, search: rest ? `?${rest}` : '' };
}

/** `search` without its one-time login code, and the code it carried (or `null`). */
export function takeLoginCode(search: string): { code: string | null; search: string } {
  const params = new URLSearchParams(search);
  const code = params.get(LOGIN_CODE_PARAM)?.trim() || null;
  params.delete(LOGIN_CODE_PARAM);
  const rest = params.toString();
  return { code, search: rest ? `?${rest}` : '' };
}

/** A router URL (`/path?query#fragment`) without the session token and login code it may carry. */
export function withoutCredentials(url: string): string {
  const [beforeHash, ...fragment] = url.split('#');
  const query = beforeHash.indexOf('?');
  if (query < 0) return url;
  const search = beforeHash.slice(query);
  const { token, search: withoutToken } = takeSessionToken(search);
  const { code, search: rest } = takeLoginCode(withoutToken);
  if (!token && !code) return url;
  return `${beforeHash.slice(0, query)}${rest}${fragment.length ? `#${fragment.join('#')}` : ''}`;
}

/**
 * The part of `search` that names the app. On the login page that is the page the user is on the
 * way to (`?returnUrl=…`), so a reload there still belongs to the same app.
 */
export function appSearchOf(search: string): string {
  if (readAppAddress(search)) return search;
  const returnUrl = new URLSearchParams(search).get('returnUrl');
  if (!returnUrl) return search;
  const query = returnUrl.split('#')[0].split('?')[1];
  return query ? `?${query}` : '';
}

/**
 * The session token in what a user pasted: the token itself, or the `sessionToken` parameter of a
 * whole session address. `''` when there is none.
 */
export function sessionTokenFromInput(input: string): string {
  const value = input.trim();
  const query = value.indexOf('?');
  if (query >= 0) {
    const params = new URLSearchParams(value.slice(query + 1).split('#')[0]);
    return params.get(SESSION_TOKEN_PARAM)?.trim() || '';
  }
  // An address without parameters, or some other text: no token.
  return /[\s/]/.test(value) ? '' : value;
}

/** The kept token, if it still belongs to the app `search` names. */
export function tokenFor(stored: StoredSessionCredential | null, search: string): string | null {
  if (!stored) return null;
  return stored.appKey === appKeyOf(search) ? stored.token : null;
}

/** The choreo running now (the stack's last frame), by ref: its customId, else its guid. */
export function runningChoreoOf(stack: readonly ChoreoStackFrame[]): string | undefined {
  const top = stack[stack.length - 1];
  return top?.scenarioCustomId?.trim() || top?.scenarioGuid || undefined;
}

/**
 * The `?…` the URL should have once the session runs `stack`, or `null` when nothing changes:
 * the URL names no app (a choreo alone is no address anything can open), or it already names the
 * running choreo.
 */
export function choreoUrlSearch(stack: readonly ChoreoStackFrame[], search: string): string | null {
  const params = new URLSearchParams(search);
  if (!params.get(APP_URL_PARAMS.app)) return null;
  const running = runningChoreoOf(stack);
  if (!running || params.get(APP_URL_PARAMS.choreo) === running) return null;
  params.set(APP_URL_PARAMS.choreo, running);
  return `?${params.toString()}`;
}

/**
 * Rewrites the address bar's `choreo=` to name the running choreo: `replaceState`, so no
 * navigation, no reload, no history entry. The page, its session and its stream stay.
 */
export function syncChoreoUrl(
  stack: readonly ChoreoStackFrame[],
  location: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location,
  history: Pick<History, 'replaceState' | 'state'> = window.history,
): boolean {
  const search = choreoUrlSearch(stack, location.search);
  if (search === null) return false;
  history.replaceState(history.state, '', `${location.pathname}${search}${location.hash}`);
  return true;
}
