import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject, makeEnvironmentProviders, type EnvironmentProviders } from '@angular/core';

/**
 * Everything the generic client reads from `.env` (see `.env.example`). None of it is a secret:
 * the user signs in (`LeanScopeAuthService`) and the agent server runs sessions on its own keys.
 */
export interface LeanScopeEnv {
  /** The `_guid` of the choreo to run (LEANSCOPE_CHOREO_SCENARIO_GUID). */
  choreoScenarioGuid: string;
  /** The id of the repository the choreos live in (LEANSCOPE_REPOSITORY_ID). A login names none. */
  repositoryId: string;
  /** The LeanScope login: Supabase project URL (LEANSCOPE_SUPABASE_URL). A public value. */
  supabaseUrl?: string;
  /** The LeanScope login: Supabase anon key (LEANSCOPE_SUPABASE_ANON_KEY). A public value. */
  supabaseAnonKey?: string;
}

export interface LeanScopeConfig extends LeanScopeEnv {
  /** Base URL of the LeanScope Agent Server, without `/api/v1`. */
  agentServerUrl: string;
  /**
   * Origin of the agent server's own UI (it serves the support widget at
   * `<agentUiUrl>/embed/support-embed.js`). Empty: no widget.
   */
  agentUiUrl?: string;
  locale?: string;
  /**
   * A session token alone does not open the app: whoever holds one signs in first (`authGuard`),
   * except inside a host's iframe (`LEANSCOPE_FRAMED`). Off by default, so an app can let
   * participants without an account in. It is a gate in the app: the agent server still accepts
   * the token by itself.
   */
  loginRequired?: boolean;
}

export const LEANSCOPE_CONFIG = new InjectionToken<LeanScopeConfig>('LEANSCOPE_CONFIG');

/** `fetch`, injectable so tests can replace it. */
export const LEANSCOPE_FETCH = new InjectionToken<typeof fetch>('LEANSCOPE_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});

/**
 * Leaves the page for `url` without a history entry (`location.replace`), injectable so tests can
 * see where the app went. An app launch goes to the address the agent server answers with.
 */
export const LEANSCOPE_REDIRECT = new InjectionToken<(url: string) => void>('LEANSCOPE_REDIRECT', {
  providedIn: 'root',
  factory: () => (url) => window.location.replace(url),
});

/**
 * Whether the app really runs inside another page's iframe (`?embedded` alone does not count),
 * injectable so tests can say so.
 */
export const LEANSCOPE_FRAMED = new InjectionToken<boolean>('LEANSCOPE_FRAMED', {
  providedIn: 'root',
  factory: () => isFramed(inject(DOCUMENT).defaultView),
});

function isFramed(win: Window | null): boolean {
  try {
    return !!win && win.self !== win.top;
  } catch {
    // A cross-origin parent denies access to `top`: that alone says the page is framed.
    return true;
  }
}

export function provideLeanScope(config: LeanScopeConfig): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: LEANSCOPE_CONFIG, useValue: config }]);
}

/** `<agentServerUrl>/api/v1/sessions/<sessionToken>`: the base of every session route. */
export function controllerUrlFor(config: Pick<LeanScopeConfig, 'agentServerUrl'>, sessionToken: string): string {
  return `${config.agentServerUrl.trim().replace(/\/+$/, '')}/api/v1/sessions/${encodeURIComponent(sessionToken)}`;
}

/**
 * The agent server UI's page with the server log of one session: the session URL plus
 * `variant=diagnostics`. Null when `agentUiUrl` is not configured.
 */
export function diagnosticsUrlFor(config: Pick<LeanScopeConfig, 'agentUiUrl'>, sessionToken: string): string | null {
  const base = config.agentUiUrl?.trim();
  if (!base || !sessionToken) return null;
  const url = new URL(base.replace(/\/+$/, '') + '/');
  url.searchParams.set('sessionToken', sessionToken);
  url.searchParams.set('variant', 'diagnostics');
  return url.toString();
}

/**
 * What the app itself still needs, as hints for the user: the agent server and the login. Empty when
 * ready. Repository and choreo are not among it: the session names both.
 */
export function missingConfig(config: LeanScopeConfig): string[] {
  const missing: string[] = [];
  if (!config.agentServerUrl.trim()) {
    missing.push('agentServerUrl in src/environments/environment.ts');
  }
  if (!config.supabaseUrl?.trim()) {
    missing.push('LEANSCOPE_SUPABASE_URL in .env');
  }
  if (!config.supabaseAnonKey?.trim()) {
    missing.push('LEANSCOPE_SUPABASE_ANON_KEY in .env');
  }
  return missing;
}

/**
 * What is missing before the app can start a session of a choreo by itself, without an app resource
 * (local development): `missingConfig`, the choreo and its repository.
 */
export function missingSessionConfig(config: LeanScopeConfig): string[] {
  const missing = missingConfig(config);
  if (!config.choreoScenarioGuid.trim()) {
    missing.push('LEANSCOPE_CHOREO_SCENARIO_GUID in .env');
  }
  if (!config.repositoryId?.trim()) {
    missing.push('LEANSCOPE_REPOSITORY_ID in .env');
  }
  return missing;
}
