import { Injectable, inject, signal } from '@angular/core';
import { type SupportMode, withSupportMode } from './app-address';
import { LEANSCOPE_REDIRECT } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { AppsError, LeanScopeAppsService, launchErrorMessage } from './leanscope-apps.service';

/** Which app to launch, and how. Defaults: what the URL's app address names. */
export interface LaunchTarget {
  /** The app resource, by ref (`customId`, else `_guid`). */
  app: string;
  repositoryId: number | string;
  /** Start in this choreo (a ref). A resumed session ignores it and stays in its own task. */
  choreo?: string;
  /** Delete the user's own session of the app first, so the launch starts over. */
  resetSession?: boolean;
  /** Kept on the address the page leaves for (the server's address names none). */
  supportMode?: SupportMode;
  initialInput?: Record<string, unknown>;
}

/**
 * Launches an app resource with the user's login, then leaves for the address the agent server
 * answers with (agent server 0.200.0, `docs/apps.md`):
 *
 *   [DELETE /api/v1/apps/:appRef/session?repositoryId=]   only with `resetSession`
 *   POST /api/v1/apps/:appRef/launch { repositoryId, overrides: { choreo } }
 *     → { url, … }   → location.replace(url)
 *
 * `url` is the app's address with a fresh session token (`<uiBaseUrl>?repo&app&choreo&sessionToken`):
 * the page that opens takes the token off the URL (`LeanScopeLaunch.capture`) and follows the
 * session. The target's `supportMode` is added to it, so the page keeps its support. With a login the user always gets the same session back, created on the first launch
 * and resumed afterwards; whether it was (`joined`) makes no difference here.
 */
/** How often a reset is asked while the server reports the session record partly deleted. */
const RESET_ATTEMPTS = 3;

@Injectable({ providedIn: 'root' })
export class AppLauncher {
  private readonly launch = inject(LeanScopeLaunch);
  private readonly apps = inject(LeanScopeAppsService);
  private readonly auth = inject(LeanScopeAuthService);
  private readonly redirect = inject(LEANSCOPE_REDIRECT);

  private readonly _status = signal<'idle' | 'launching' | 'leaving' | 'error'>('idle');
  private readonly _error = signal<string | null>(null);

  /** `leaving` once the page goes to the launched session's address. */
  readonly status = this._status.asReadonly();
  /** Why the last launch failed, in words for the user. */
  readonly error = this._error.asReadonly();

  /** What the URL's app address names, as a launch target; `null` when it names no app. */
  addressTarget(): LaunchTarget | null {
    const address = this.launch.address();
    return address
      ? {
          app: address.app,
          repositoryId: address.repositoryId,
          ...(address.choreo ? { choreo: address.choreo } : {}),
          ...(address.resetSession ? { resetSession: true } : {}),
          ...(address.supportMode ? { supportMode: address.supportMode } : {}),
        }
      : null;
  }

  /**
   * Launches `target` (by default the URL's app address) and leaves the page for the session's
   * address. Resolves `true` when the page is leaving, `false` with `error` set when it could not.
   */
  async open(target: LaunchTarget | null = this.addressTarget()): Promise<boolean> {
    if (!target) return this.fail('The address names no app to open.');
    if (!this.auth.signedIn()) return this.fail('Sign in to LeanScope to open the app.');
    this._status.set('launching');
    this._error.set(null);
    try {
      if (target.resetSession) await this.reset(target);
      const launched = await this.apps.launch(target.app, target.repositoryId, {
        ...(target.choreo ? { choreo: target.choreo } : {}),
        ...(target.initialInput ? { initialInput: target.initialInput } : {}),
      });
      console.info(
        `[launch] app "${target.app}" in repository ${target.repositoryId}` +
          `${target.choreo ? `, choreo "${target.choreo}"` : ''}${launched.joined ? ' (resumed)' : ''}`,
      );
      if (!launched.url?.trim()) return this.fail('The agent server launched the app but named no address to open it at.');
      this._status.set('leaving');
      this.redirect(withSupportMode(launched.url, target.supportMode));
      return true;
    } catch (err) {
      return this.fail(launchErrorMessage(err, target.app));
    }
  }

  /** Deletes the user's own session of the app, again while the server reports it incomplete. */
  private async deleteOwnSession(target: LaunchTarget, attempts = RESET_ATTEMPTS) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.apps.reset(target.app, target.repositoryId);
      } catch (err) {
        if (!(err instanceof AppsError && err.code === 'reset-incomplete') || attempt >= attempts) throw err;
        console.info(`[launch] app "${target.app}": session only partly deleted, deleting again (${attempt + 1}/${attempts})`);
      }
    }
  }

  /**
   * Start over: the user's own session of the app goes; nothing to delete is no error. A record
   * only partly deleted (`reset-incomplete`) is deleted again, as the server advises.
   */
  private async reset(target: LaunchTarget): Promise<void> {
    try {
      const { deleted } = await this.deleteOwnSession(target);
      console.info(`[launch] app "${target.app}": own session ${deleted ? 'deleted' : 'was not there'}, starting over`);
    } catch (err) {
      // No session of the user's own (403), or the app keeps none per account (409): launch as is.
      if (err instanceof AppsError && (err.code === 'no-account-session' || err.code === 'not-account-scoped')) {
        console.info(`[launch] app "${target.app}": nothing to start over (${err.code})`);
        return;
      }
      throw err;
    }
  }

  private fail(message: string): false {
    this._error.set(message);
    this._status.set('error');
    return false;
  }
}
