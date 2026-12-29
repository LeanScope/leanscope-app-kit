import { Injectable, inject } from '@angular/core';
import type {
  AppLaunchRequest,
  AppLaunchResponse,
  AppSessionResetResponse,
  AppSummary,
  AppsResponse,
} from './agent-server.types';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';

/**
 * The app resources (Custom Agentic Session Apps) the signed-in user reaches, as the agent
 * server lists and launches them. Contract: docs/apps-contract.md.
 *
 *   list()                        → GET  /api/v1/apps                    (Bearer: the login)
 *                                   in every repository the login reaches
 *   launch(ref, repositoryId, …)  → POST /api/v1/apps/<app ref>/launch   (Bearer: the login)
 *                                   starts the app's session on the server's keys
 *
 *   reset(ref, repositoryId)      → DELETE /api/v1/apps/<app ref>/session (Bearer: the login)
 *                                   the user's own session of the app, to start over
 *
 * LeanScope classic uses the same routes for its home screen.
 */
@Injectable({ providedIn: 'root' })
export class LeanScopeAppsService {
  private readonly config = inject(LEANSCOPE_CONFIG);
  private readonly fetch = inject(LEANSCOPE_FETCH);
  private readonly auth = inject(LeanScopeAuthService);

  /**
   * The app resources the login reaches, sorted by repository and title. The server lists them
   * all: it no longer filters by app `name` (0.200.0 answers `?name=` with 400).
   */
  async list(): Promise<AppSummary[]> {
    const res = await this.call('apps');
    const body = (await res.json()) as AppsResponse;
    return [...(body.apps ?? [])].sort(
      (a, b) =>
        (a.repositoryName ?? `${a.repositoryId}`).localeCompare(b.repositoryName ?? `${b.repositoryId}`) ||
        a.title.localeCompare(b.title),
    );
  }

  /**
   * Starts, resumes or joins the session of an app resource, named by its ref (`customId`, else
   * `_guid`). With a login the user always gets the same session back; `overrides.choreo` only
   * counts for a new one, a resumed session continues in its own last task.
   */
  async launch(
    appRef: string,
    repositoryId: string | number,
    overrides?: AppLaunchRequest['overrides'],
  ): Promise<AppLaunchResponse> {
    const repository = repositoryNumber(repositoryId);
    const given = Object.fromEntries(Object.entries(overrides ?? {}).filter(([, v]) => v !== undefined && v !== ''));
    const body: AppLaunchRequest = { repositoryId: repository, ...(Object.keys(given).length ? { overrides: given } : {}) };
    const res = await this.call(`apps/${encodeURIComponent(appRef.trim())}/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return (await res.json()) as AppLaunchResponse;
  }

  /** Deletes the user's own session of the app, so the next launch starts over. */
  async reset(appRef: string, repositoryId: string | number): Promise<AppSessionResetResponse> {
    const repository = repositoryNumber(repositoryId);
    const res = await this.call(`apps/${encodeURIComponent(appRef.trim())}/session?repositoryId=${repository}`, {
      method: 'DELETE',
    });
    return (await res.json()) as AppSessionResetResponse;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const base = this.config.agentServerUrl.trim().replace(/\/+$/, '');
    const bearer = await this.auth.bearer();
    const res = await this.fetch(`${base}/api/v1/${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${bearer}` },
    });
    if (!res.ok) {
      const { code, message } = await errorOf(res);
      throw new AppsError(res.status, message, code);
    }
    return res;
  }
}

/**
 * Whether the app resource opens at `address` (e.g. `document.baseURI`): its theme's `uiBaseUrl` has
 * the same origin and path. Query, hash and a trailing slash don't count.
 */
export function opensAt(app: Pick<AppSummary, 'uiBaseUrl'>, address: string): boolean {
  const page = pageOf(app.uiBaseUrl);
  return page !== null && page === pageOf(address);
}

function pageOf(address: string | null | undefined): string | null {
  if (!address || !URL.canParse(address)) return null;
  const { origin, pathname } = new URL(address);
  return origin + pathname.replace(/\/+$/, '');
}

/**
 * A refused or failed apps request, with the server's error `code` when it gave one
 * (`unknown-app`, `not-offered-by-entry`, `ambiguous-ref`, `api-keys-required`, …).
 * `status` 404 on `list` means the agent server has no apps yet.
 */
export class AppsError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
    readonly code?: string,
  ) {
    super(`The agent server answered ${status}${code ? ` ${code}` : ''}${detail ? `: ${detail}` : ''}`);
  }
}

/** What to tell the user when launching an app failed. */
export function launchErrorMessage(err: unknown, appRef = ''): string {
  if (!(err instanceof AppsError)) return `Could not reach the agent server: ${err instanceof Error ? err.message : String(err)}`;
  const app = appRef ? ` "${appRef}"` : '';
  switch (err.code) {
    case 'unknown-app':
      return `There is no app${app} in this repository.`;
    case 'not-offered-by-entry':
      return `The app${app} does not offer the choreo the address names. ${err.detail}`.trim();
    case 'ambiguous-ref':
      return `Two choreos of the app${app} share the ref the address names. ${err.detail}`.trim();
    case 'api-keys-required':
      return `The app${app} cannot run on this credential: it needs API keys. ${err.detail}`.trim();
  }
  if (err.status === 401 || err.status === 403) return `Your login cannot launch the app${app} (${err.status}). ${err.detail}`.trim();
  return `Could not launch the app${app}. ${err.message}`;
}

function repositoryNumber(repositoryId: string | number): number {
  const repository = Number(repositoryId);
  if (!Number.isInteger(repository)) throw new Error(`Not a repository id: "${repositoryId}".`);
  return repository;
}

async function errorOf(res: Response): Promise<{ code?: string; message: string }> {
  const text = await res.text().catch(() => '');
  try {
    const body = JSON.parse(text) as { error?: { message?: string; code?: string } | string };
    if (typeof body.error === 'string') return { message: body.error };
    return { code: body.error?.code, message: body.error?.message ?? text.slice(0, 200) };
  } catch {
    return { message: text.slice(0, 200) };
  }
}
