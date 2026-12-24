import { Injectable, inject } from '@angular/core';
import type { LinkedResource } from './agent-server.types';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

/**
 * Reads the app's repository through a SESSION, never with the login: an app is session-scoped.
 * The session is `LeanScopeLaunch.session()`: the one LeanScope launched the app with, or, signed
 * in, the entry choreo's session the app created and adopted.
 *
 *   linked()           GET  …/sessions/<token>/choreo/resources → what the session may read
 *   guidsOf(keys)      the guids of linked resources, found by their `key` (no guid in `.env`)
 *   run(guid, vars)    POST …/sessions/<token>/queries/<guid> with `{ variables }` and nothing else
 *
 * The session is the capability: it may run the published Query resources its choreo links (a
 * query bundle counts), and the Query decides which of the session's repositories it reads. The
 * server injects `$repositoryId`; the result is the GraphQL `data` as is, and the caller maps the
 * fields. No ad-hoc documents and no private file route: a resource's image comes with its public
 * URL (`image_.fullSizePublicUrl`).
 */
/** A session read the agent server answered with an error status (after any retries). */
export class RepositoryReadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RepositoryReadError';
  }
}

/**
 * The session can no longer read its repository: the server could not reach it even after the
 * retries. Seen when a long-lived session's read access has run out (the agent server mints it
 * for one hour and does not renew it yet); starting the session over gives it new access.
 */
export function isUnreachableRead(err: unknown): boolean {
  return err instanceof RepositoryReadError && TRANSIENT.has(err.status);
}

/** Statuses that say the repository could not be reached right now, not that the read is wrong. */
const TRANSIENT = new Set([502, 503, 504]);
/** How long to wait before asking again after such a status: twice, then the error stands. */
export const RETRY_DELAYS_MS = [400, 1200];

@Injectable({ providedIn: 'root' })
export class RepositoryResourcesService {
  private readonly config = inject(LEANSCOPE_CONFIG);
  private readonly fetch = inject(LEANSCOPE_FETCH);
  private readonly auth = inject(LeanScopeAuthService);
  private readonly launch = inject(LeanScopeLaunch);
  /** `choreo/resources` by session, so one session lists its resources once. */
  private readonly listed = new Map<string, Promise<LinkedResource[]>>();

  /** True when a session is there to read through, or one is coming (signed in, with a choreo). */
  get available(): boolean {
    if (!this.config.agentServerUrl.trim()) return false;
    if (this.launch.sessionUrl() || this.launch.sessionToken()) return true;
    return this.auth.signedIn() && (!!this.launch.app() || !!this.launch.choreoScenarioGuid());
  }

  /** What the session may read: the resources its choreo links. */
  async linked(): Promise<LinkedResource[]> {
    const url = await this.launch.session();
    let listing = this.listed.get(url);
    if (!listing) {
      listing = this.call(url, 'choreo/resources').then(
        async (res) => ((await res.json()) as { resources?: LinkedResource[] }).resources ?? [],
      );
      listing.catch(() => this.listed.delete(url));
      this.listed.set(url, listing);
    }
    return listing;
  }

  /**
   * The guids of the linked resources named by `keys` (`{ name: key }` → `{ name: guid }`), by
   * their `key`, case ignored. Throws naming every key the session does not link.
   */
  async guidsOf<K extends string>(keys: Readonly<Record<K, string>>): Promise<Record<K, string>> {
    return guidsByKey(await this.linked(), keys);
  }

  async run<T = unknown>(queryGuid: string, variables: Record<string, unknown> = {}): Promise<T> {
    const url = await this.launch.session();
    const res = await this.call(url, `queries/${encodeURIComponent(queryGuid.trim())}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ variables }),
    });
    const body = (await res.json()) as { data?: T; errors?: { message?: string }[] };
    if (body.errors?.length) throw new Error(body.errors.map((e) => e.message ?? 'unknown error').join('; '));
    return body.data as T;
  }

  /**
   * A route of the session: its token in the URL authorizes it. Every route here only reads, so
   * an answer that says the server could not reach the repository right now (`502`, `503`,
   * `504`) is asked again, after `RETRY_DELAYS_MS`.
   */
  private async call(controllerUrl: string, path: string, init: RequestInit = {}): Promise<Response> {
    let res = await this.fetch(`${controllerUrl}/${path}`, init);
    for (const delay of RETRY_DELAYS_MS) {
      if (!TRANSIENT.has(res.status)) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      res = await this.fetch(`${controllerUrl}/${path}`, init);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new RepositoryReadError(res.status, `The repository did not answer (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    return res;
  }
}

/**
 * Finds linked resources by `key` (case ignored): `{ name: key }` → `{ name: guid }`. Throws naming
 * the keys that are missing: the resource is not linked to the choreo, or carries no such `key`.
 */
export function guidsByKey<K extends string>(
  resources: readonly LinkedResource[],
  keys: Readonly<Record<K, string>>,
): Record<K, string> {
  const byKey = new Map<string, string>();
  for (const r of resources) {
    const key = r.key?.trim().toLowerCase();
    if (key && r.guid && !byKey.has(key)) byKey.set(key, r.guid);
  }
  const found = {} as Record<K, string>;
  const missing: string[] = [];
  for (const name of Object.keys(keys) as K[]) {
    const guid = byKey.get(keys[name].trim().toLowerCase());
    if (guid) found[name] = guid;
    else missing.push(keys[name]);
  }
  if (missing.length) {
    throw new Error(
      `The choreo links no resource with the key ${missing.map((k) => `"${k}"`).join(', ')} ` +
        '(link it, and set that `key` on its IS edge to its type).',
    );
  }
  return found;
}
