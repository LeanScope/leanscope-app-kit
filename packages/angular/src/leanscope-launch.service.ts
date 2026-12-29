import { Injectable, computed, inject, signal } from '@angular/core';
import type { SessionConfig } from './agent-server.types';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, controllerUrlFor } from './leanscope.config';
import { LeanScopeAuthService, type HandedOverLogin } from './leanscope-auth.service';
import {
  appKeyOf,
  appSearchOf,
  entryVariantOf,
  readAppAddress,
  sessionTokenFromInput,
  takeLoginCode,
  takeSessionToken,
  tokenFor,
  type AppAddress,
  type StoredSessionCredential,
} from './app-address';

const STORAGE_KEY = 'leanscope.sessionToken';
/** How long the first page waits for the login a launch handed over, before it asks for one. */
const LOGIN_CODE_TIMEOUT_MS = 8_000;

/** An app resource (a Custom Agentic Session App) the app runs for. */
export interface LaunchedApp {
  /** How the address names it: its `customId`, else its `_guid`. Launch it by this ref. */
  ref: string;
  /** Its `_guid`, once the session's config told it. */
  _guid?: string;
  /** Its title, once the session's config told it. */
  title?: string;
}

/**
 * What came of `LeanScopeLaunch.connect()`:
 * - `connected`: the tab holds the token now;
 * - `invalid`: the input names no token;
 * - `gone`: the server does not know the session, or it is over (`404`/`410`);
 * - `unreachable`: the server could not be asked (network, `5xx`, …);
 * - `blocked`: the browser keeps no tab storage, so the token would not survive a page load.
 */
export type SessionConnectResult = 'connected' | 'invalid' | 'gone' | 'unreachable' | 'blocked';

/**
 * How this app was opened, and therefore which repository, choreo and session it works with.
 * The URL scheme and the token's keeping live in `app-address.ts`; this service holds the result.
 *
 * Ways in:
 * - **An app address with a token** (`?repo=…&app=…&choreo=…&sessionToken=…`): LeanScope, or the
 *   agent server's launch, started the session. `capture()` takes the token off the address bar
 *   and keeps it in this tab's sessionStorage, bound to `repo/app`, so a reload continues the
 *   session. It reads `GET …/config` for the session's repository, choreo and app; a token whose
 *   session is gone (`404`/`410`) is forgotten (`expired`), and the app launches again. No login
 *   is needed, unless the app is set to `loginRequired`: the token authorizes the session's routes.
 *   A one-time `loginCode` next to the token brings the login of the user LeanScope launched the
 *   app for: `capture()` exchanges it, and `authGuard` waits for that (`loginHandover()`).
 * - **An app address without a token** (`?repo=…&app=…`): signed in, the app launches it
 *   (`POST /api/v1/apps/:appRef/launch`), which creates or resumes the user's session.
 * - **A token without an app** (the `run-choreo` plugin): the session alone.
 * - **A token the user pastes** (`connect()`, see `SessionConnectPage` in `…/ui`): the session alone,
 *   without the token ever being on the address.
 * - **None of these**: the build-time LEANSCOPE_REPOSITORY_ID and LEANSCOPE_CHOREO_SCENARIO_GUID
 *   (local development).
 *
 * An entry variant on the URL (`?variant=token` or `apps`, or `login` while nobody is signed in) goes before
 * a token on it: the URL then asks for that screen, not for this session. `capture()` still takes
 * the token off the address bar, but does not keep it.
 *
 * `mode` says which credential starts sessions: the login when the user is signed in, else the
 * session token.
 *
 * **Reads are session-scoped.** An app reads its repository only through a session's routes
 * (`RepositoryResourcesService`): the launched session's, or, signed in, the entry choreo's session
 * the app created itself and handed over with `adopt()`. `sessionUrl` is that session, and
 * `session()` waits for it.
 */
@Injectable({ providedIn: 'root' })
export class LeanScopeLaunch {
  private readonly config = inject(LEANSCOPE_CONFIG);
  private readonly fetch = inject(LEANSCOPE_FETCH);
  private readonly auth = inject(LeanScopeAuthService);

  private readonly _address = signal<AppAddress | null>(null, { equal: sameAddress });
  private readonly _sessionToken = signal<string | null>(null);
  /** The app (`repo/app`) the token was handed over with; `''` for none. */
  private tokenKey = '';
  private readonly _expired = signal(false);
  private readonly _repositoryId = signal<string | null>(null);
  private readonly _choreoScenarioGuid = signal<string | null>(null);
  private readonly _configApp = signal<{ _guid: string; title?: string } | null>(null);
  /** `controllerUrl` of the entry session the app created itself (signed in), see `adopt()`. */
  private readonly _adopted = signal<string | null>(null);
  /** Waiting for `session()`: settled by `adopt()`. */
  private waiting: { resolve: (url: string) => void; reject: (err: Error) => void }[] = [];
  private configRead: Promise<void> = Promise.resolve();
  private handover: Promise<void> | null = null;

  /** What the URL names: repository, app and choreo refs; `null` when it names no app. */
  readonly address = this._address.asReadonly();
  /** The session this tab holds a token for, if it does. */
  readonly sessionToken = this._sessionToken.asReadonly();
  /** The kept token's session is gone (`404`/`410` on `…/config`): launch the app again. */
  readonly expired = this._expired.asReadonly();
  /** The app resource this app runs for: the one the address names, else the launched session's. */
  readonly app = computed<LaunchedApp | null>(() => {
    const address = this._address();
    const fromConfig = this._configApp();
    if (address) return { ref: address.app, ...(fromConfig ?? {}) };
    return fromConfig ? { ref: fromConfig._guid, ...fromConfig } : null;
  });
  /** The repository: the launched session's, else the address's, else LEANSCOPE_REPOSITORY_ID. */
  readonly repositoryId = computed(
    () =>
      this._repositoryId() ||
      (this._address() ? `${this._address()!.repositoryId}` : '') ||
      this.config.repositoryId?.trim() ||
      '',
  );
  /** The entry choreo: the launched session's, else LEANSCOPE_CHOREO_SCENARIO_GUID. */
  readonly choreoScenarioGuid = computed(
    () => this._choreoScenarioGuid() || this.config.choreoScenarioGuid?.trim() || '',
  );
  /** `…/api/v1/sessions/<token>` of the launched session, if there is one. */
  readonly controllerUrl = computed(() => {
    const token = this._sessionToken();
    const server = this.config.agentServerUrl.trim().replace(/\/+$/, '');
    return token && server ? `${server}/api/v1/sessions/${encodeURIComponent(token)}` : null;
  });
  /**
   * The session the app reads through: the launched one, else the entry session it created itself
   * and adopted. `null` until there is one.
   */
  readonly sessionUrl = computed(() => this.controllerUrl() ?? this._adopted());
  /** Which credential starts sessions: the login, the launched session's token, or none. */
  readonly mode = computed<'login' | 'session' | 'none'>(() =>
    this.auth.signedIn() ? 'login' : this._sessionToken() ? 'session' : 'none',
  );

  /** The exchange of a handed-over login code while it runs, else `null`. It never rejects. */
  loginHandover(): Promise<void> | null {
    return this.handover;
  }

  /**
   * Run once before the first navigation (see app.config.ts). Takes `?sessionToken=` (and a
   * `loginCode`, which it exchanges for the login) off the address bar, so it is not bookmarked, shared or kept in the history, keeps it for this tab
   * bound to the app the URL names, and starts reading the session's config. Resolves when that is
   * read (or failed); the app need not wait for it.
   */
  capture(
    location: Pick<Location, 'href'> = window.location,
    history: Pick<History, 'replaceState' | 'state'> = window.history,
  ): Promise<void> {
    const url = new URL(location.href);
    const { token: handedOver, search: withoutToken } = takeSessionToken(url.search);
    const { code, search } = takeLoginCode(withoutToken);
    if (handedOver || code) history.replaceState(history.state, '', `${url.pathname}${search}${url.hash}`);
    const variant = entryVariantOf(search);
    const asksForLogin = variant === 'login' && !this.auth.signedIn();
    // With a login code the login may be on its way: whether the token stays is decided then.
    const awaitsLogin = asksForLogin && !!handedOver && !!code;
    const token = variant === 'token' || variant === 'apps' || (asksForLogin && !awaitsLogin) ? null : handedOver;
    // On the login page, the app is the one the user is on the way to.
    const appSearch = appSearchOf(search);
    if (token) {
      this.tokenKey = appKeyOf(search);
      writeStored({ token, appKey: this.tokenKey });
      this._sessionToken.set(token);
    } else if (asksForLogin) {
      // A kept token would open its session without the login.
      clearStored();
    } else {
      // A reload keeps its session; a URL that names another app does not.
      const stored = readStored();
      const kept = tokenFor(stored, appSearch);
      if (kept) {
        this.tokenKey = stored!.appKey;
        this._sessionToken.set(kept);
      } else if (stored) {
        console.info(
          `[launch] the kept session token belongs to app "${stored.appKey || '(none)'}", ` +
            `not to "${appKeyOf(appSearch) || '(none)'}": forgotten`,
        );
        clearStored();
      }
    }
    this.locate(appSearch);
    this.configRead = this._sessionToken() ? this.readConfig() : Promise.resolve();
    if (!handedOver || !code) return this.configRead;
    const handover = this.exchangeLoginCode(handedOver, code).then((signedIn) => {
      if (!signedIn && awaitsLogin && this._sessionToken() === handedOver) this.dropToken();
      this.handover = null;
    });
    this.handover = handover;
    return Promise.all([this.configRead, handover]).then(() => undefined);
  }

  /**
   * The URL now reads `search` (a navigation inside the app). A session token handed over for
   * another app is forgotten: a credential is never reused for an app it was not given for.
   */
  locate(search: string): void {
    this._address.set(readAppAddress(search));
    if (this._sessionToken() && this.tokenKey !== appKeyOf(search)) {
      console.info(`[launch] left app "${this.tokenKey || '(none)'}": its session token is forgotten`);
      this.dropToken();
    }
  }

  /**
   * Joins a running session by hand: `input` is its token or its whole address. The session is
   * looked up first; unless it is there (`connected`), the current session and its kept token stay
   * as they are. The token is kept for this tab, bound to no app, so a load of the app's start
   * page (without parameters) picks it up in `capture()`.
   */
  async connect(input: string): Promise<SessionConnectResult> {
    const token = sessionTokenFromInput(input);
    if (!token) return 'invalid';
    if (!this.config.agentServerUrl.trim()) return 'unreachable';
    let config: SessionConfig;
    try {
      const res = await this.fetch(`${controllerUrlFor(this.config, token)}/config`);
      if (res.status === 404 || res.status === 410) return 'gone';
      if (!res.ok) return 'unreachable';
      config = (await res.json()) as SessionConfig;
    } catch {
      return 'unreachable';
    }
    const credential = { token, appKey: '' };
    // Try the storage before anything is forgotten.
    if (!writeStored(credential)) return 'blocked';
    this.forget();
    writeStored(credential);
    this._sessionToken.set(token);
    this._expired.set(false);
    this.applyConfig(config);
    return 'connected';
  }

  /** Resolves once the launched session's config is read (or could not be). */
  ready(): Promise<void> {
    return this.configRead;
  }

  /**
   * Hands over the entry choreo's session the app created itself (signed in, no session launched):
   * reads go through it from now on. `null` with an `error` says that none is coming, so whoever
   * waits in `session()` hears why; `null` alone forgets it.
   */
  adopt(controllerUrl: string | null, error?: string): void {
    const url = controllerUrl?.trim() || null;
    this._adopted.set(url);
    if (url) this.settle((w) => w.resolve(url));
    else if (error) this.settle((w) => w.reject(new Error(error)));
  }

  /**
   * Resolves with the `controllerUrl` of the session to read through (`sessionUrl`). Waits while
   * one is coming (signed in, with an entry choreo or a picked app: the app creates it); rejects
   * at once when none can come.
   */
  async session(): Promise<string> {
    if (this.handover) await this.handover;
    await this.configRead;
    const url = this.sessionUrl();
    if (url) return url;
    if (!this.auth.signedIn()) throw new Error('No session to read through: sign in to LeanScope, or open the app from LeanScope.');
    if (!this.app() && !this.choreoScenarioGuid()) throw new Error('No session to read through: the URL names no app and no entry choreo is configured.');
    return new Promise<string>((resolve, reject) => this.waiting.push({ resolve, reject }));
  }

  private settle(how: (w: { resolve: (url: string) => void; reject: (err: Error) => void }) => void): void {
    const waiting = this.waiting;
    this.waiting = [];
    waiting.forEach(how);
  }

  /** Back to the start: no launched session and no app address any more. */
  forget(): void {
    this.dropToken();
    this._address.set(null);
    this._adopted.set(null);
  }

  /**
   * Exchanges the one-time code for the login LeanScope launched the app with (`POST
   * /api/v1/apps/login-code`). `false` when it is used up, too old, or the server knows no codes:
   * the app then asks for the login.
   */
  private async exchangeLoginCode(sessionToken: string, loginCode: string): Promise<boolean> {
    const server = this.config.agentServerUrl.trim().replace(/\/+$/, '');
    if (!server) return false;
    try {
      const res = await this.fetch(`${server}/api/v1/apps/login-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken, loginCode }),
        signal: AbortSignal.timeout(LOGIN_CODE_TIMEOUT_MS),
      });
      const login = res.ok ? ((await res.json()) as Partial<HandedOverLogin>) : null;
      if (login?.accessToken && typeof login.expiresAt === 'number') {
        this.auth.acceptLogin({
          email: login.email ?? '',
          accessToken: login.accessToken,
          expiresAt: login.expiresAt,
        });
        return true;
      }
      console.info(`[launch] the login was not handed over (${res.status})`);
    } catch {
      console.info('[launch] the login was not handed over (server not reached)');
    }
    return false;
  }

  /** Forgets the session token and what its session's config told. */
  private dropToken(): void {
    clearStored();
    this.tokenKey = '';
    this._sessionToken.set(null);
    this._repositoryId.set(null);
    this._choreoScenarioGuid.set(null);
    this._configApp.set(null);
    this.configRead = Promise.resolve();
  }

  private async readConfig(): Promise<void> {
    const controllerUrl = this.controllerUrl();
    if (!controllerUrl) return;
    try {
      const res = await this.fetch(`${controllerUrl}/config`);
      // Meanwhile the tab holds another session's token, or none: this answer is not about it.
      if (this.controllerUrl() !== controllerUrl) return;
      if (res.status === 404 || res.status === 410) {
        // The token outlived its session: forget it. Signed in, the app launches again, which
        // resumes the user's session with a fresh token.
        console.info(`[launch] the kept session is gone (${res.status}): its token is forgotten`);
        this.dropToken();
        this._expired.set(true);
        return;
      }
      // Any other failure (5xx, …): the session may well still run.
      if (!res.ok) return;
      const config = (await res.json()) as SessionConfig;
      if (this.controllerUrl() === controllerUrl) this.applyConfig(config);
    } catch {
      // Not reached (network): the session may still run; the address and the build-time
      // repository and choreo are left to go by.
    }
  }

  /** Takes over what the session's config tells: its repository, choreo and app. */
  private applyConfig(config: SessionConfig): void {
    const repository = config.choreoRepositoryId;
    if (repository !== undefined && repository !== null && `${repository}`.trim()) {
      this._repositoryId.set(`${repository}`.trim());
    }
    if (config.choreoScenarioGuid?.trim()) {
      this._choreoScenarioGuid.set(config.choreoScenarioGuid.trim());
    }
    if (config.app?._guid) {
      this._configApp.set({ _guid: config.app._guid, ...(config.app.title ? { title: config.app.title } : {}) });
    }
  }
}

/** Two addresses name the same app and choreo. */
function sameAddress(a: AppAddress | null, b: AppAddress | null): boolean {
  if (!a || !b) return a === b;
  return a.repositoryId === b.repositoryId && a.app === b.app && a.choreo === b.choreo && !!a.resetSession === !!b.resetSession;
}

function readStored(): StoredSessionCredential | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredSessionCredential>;
    return typeof value.token === 'string' && typeof value.appKey === 'string'
      ? { token: value.token, appKey: value.appKey }
      : null;
  } catch {
    return null;
  }
}

/** False when the browser blocks the storage: the token then lasts until the page is reloaded. */
function writeStored(value: StoredSessionCredential): boolean {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function clearStored(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
