import { TestBed } from '@angular/core/testing';
import { AppLauncher } from './app-launcher.service';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, LEANSCOPE_REDIRECT, type LeanScopeConfig } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

const SERVER = 'https://agents.example';
const ADDRESS = 'https://apps.example/?repo=2449&app=reviews&choreo=pick-recording&sessionToken=fresh';

const config: LeanScopeConfig = {
  agentServerUrl: SERVER,
  choreoScenarioGuid: '',
  repositoryId: '',
  supabaseUrl: 'https://login.example',
  supabaseAnonKey: 'anon',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const refused = (status: number, code: string) => json({ error: { code, message: `refused: ${code}` } }, status);

/**
 * The agent server's apps routes for app `reviews` in 2449: `choreo=nope` is no epic of its entry,
 * `ghost` is no app, `twins` has two choreos with one ref, `keyless` needs API keys.
 */
function setup(opts: { signedIn?: boolean; reset?: () => Response; address?: string } = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === 'DELETE' && url === `${SERVER}/api/v1/apps/reviews/session?repositoryId=2449`) {
      return opts.reset?.() ?? json({ sessionScenarioGuid: 's-1', deleted: true });
    }
    const app = url.match(/\/api\/v1\/apps\/([^/]+)\/launch$/)?.[1];
    if (method === 'POST' && app) {
      const body = JSON.parse(String(init?.body)) as { overrides?: { choreo?: string } };
      if (app === 'ghost') return refused(404, 'unknown-app');
      if (app === 'twins') return refused(409, 'ambiguous-ref');
      if (app === 'keyless') return refused(422, 'api-keys-required');
      if (body.overrides?.choreo === 'nope') return refused(400, 'not-offered-by-entry');
      return json({ sessionToken: 'fresh', controllerUrl: `${SERVER}/api/v1/sessions/fresh`, url: opts.address ?? ADDRESS, joined: true });
    }
    return new Response('not found', { status: 404 });
  });
  const redirect = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: LEANSCOPE_CONFIG, useValue: config },
      { provide: LEANSCOPE_FETCH, useValue: fetchFn },
      { provide: LEANSCOPE_REDIRECT, useValue: redirect },
      {
        provide: LeanScopeAuthService,
        useValue: { signedIn: () => opts.signedIn ?? true, bearer: async () => 'jwt' },
      },
    ],
  });
  return { calls, redirect, launcher: TestBed.inject(AppLauncher), launch: TestBed.inject(LeanScopeLaunch) };
}

describe('AppLauncher', () => {
  it('launches the app the address names and goes to the address the server answers', async () => {
    const { calls, redirect, launcher, launch } = setup();
    launch.locate('?repo=2449&app=reviews&choreo=play-recording');

    expect(await launcher.open()).toBe(true);
    expect(calls).toEqual([
      {
        method: 'POST',
        url: `${SERVER}/api/v1/apps/reviews/launch`,
        body: { repositoryId: 2449, overrides: { choreo: 'play-recording' } },
      },
    ]);
    // Resumed (`joined`) or not, the same: the page goes where the server says.
    expect(redirect).toHaveBeenCalledWith(ADDRESS);
    expect(launcher.status()).toBe('leaving');
  });

  it('keeps the page’s supportMode on the address the server answers', async () => {
    const { calls, redirect, launcher, launch } = setup();
    launch.locate('?repo=2449&app=reviews&supportMode=reactive');

    expect(await launcher.open()).toBe(true);
    // The server is not told: support is the page's business.
    expect(calls[0]!.body).toEqual({ repositoryId: 2449 });
    expect(redirect).toHaveBeenCalledWith(`${ADDRESS}&supportMode=reactive`);
  });

  it('keeps the app resource’s supportMode the server answers with, when the page names none', async () => {
    const answered = `${ADDRESS}&supportMode=reactive`;
    const { redirect, launcher, launch } = setup({ address: answered });
    launch.locate('?repo=2449&app=reviews');
    expect(await launcher.open()).toBe(true);
    expect(redirect).toHaveBeenCalledWith(answered);
  });

  it('lets the page’s own supportMode replace the app resource’s', async () => {
    const { redirect, launcher, launch } = setup({ address: `${ADDRESS}&supportMode=reactive` });
    launch.locate('?repo=2449&app=reviews&supportMode=dev');
    expect(await launcher.open()).toBe(true);
    expect(redirect).toHaveBeenCalledWith(`${ADDRESS}&supportMode=dev`);
  });

  it('leaves `overrides` out when the address names no choreo', async () => {
    const { calls, launcher, launch } = setup();
    launch.locate('?repo=2449&app=reviews');
    await launcher.open();
    expect(calls[0].body).toEqual({ repositoryId: 2449 });
  });

  it('starts over first when the address asks for it', async () => {
    const { calls, redirect, launcher, launch } = setup();
    launch.locate('?repo=2449&app=reviews&resetSession=1');
    expect(await launcher.open()).toBe(true);
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `DELETE ${SERVER}/api/v1/apps/reviews/session?repositoryId=2449`,
      `POST ${SERVER}/api/v1/apps/reviews/launch`,
    ]);
    expect(redirect).toHaveBeenCalled();
  });

  it('launches anyway when there is nothing to start over', async () => {
    for (const reset of [() => refused(403, 'no-account-session'), () => refused(409, 'not-account-scoped')]) {
      TestBed.resetTestingModule();
      const { redirect, launcher, launch } = setup({ reset });
      launch.locate('?repo=2449&app=reviews&resetSession=1');
      expect(await launcher.open()).toBe(true);
      expect(redirect).toHaveBeenCalledWith(ADDRESS);
    }
  });

  it('deletes again while the session record is only partly deleted', async () => {
    let left = 2;
    const { calls, redirect, launcher, launch } = setup({
      reset: () => (left-- > 0 ? refused(502, 'reset-incomplete') : json({ sessionScenarioGuid: 's-1', deleted: true })),
    });
    launch.locate('?repo=2449&app=reviews&resetSession=1');
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await launcher.open()).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(['DELETE', 'DELETE', 'DELETE', 'POST']);
    expect(redirect).toHaveBeenCalledWith(ADDRESS);
  });

  it('does not launch when starting over failed', async () => {
    const { calls, redirect, launcher, launch } = setup({ reset: () => refused(502, 'reset-incomplete') });
    launch.locate('?repo=2449&app=reviews&resetSession=1');
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    expect(await launcher.open()).toBe(false);
    expect(calls).toHaveLength(3);
    expect(redirect).not.toHaveBeenCalled();
    expect(launcher.error()).toContain('502');
  });

  it('says what the server refused, and stays on the page', async () => {
    const cases: [string, string][] = [
      ['?repo=2449&app=reviews&choreo=nope', 'does not offer the choreo'],
      ['?repo=2449&app=ghost', 'There is no app "ghost"'],
      ['?repo=2449&app=twins', 'share the ref'],
      ['?repo=2449&app=keyless', 'needs API keys'],
    ];
    for (const [address, message] of cases) {
      TestBed.resetTestingModule();
      const { redirect, launcher, launch } = setup();
      launch.locate(address);
      expect(await launcher.open()).toBe(false);
      expect(launcher.status()).toBe('error');
      expect(launcher.error()).toContain(message);
      expect(redirect).not.toHaveBeenCalled();
    }
  });

  it('needs a login and an app address', async () => {
    const { calls, launcher, launch } = setup({ signedIn: false });
    expect(await launcher.open()).toBe(false);
    expect(launcher.error()).toContain('names no app');
    launch.locate('?repo=2449&app=reviews');
    expect(await launcher.open()).toBe(false);
    expect(launcher.error()).toContain('Sign in');
    expect(calls).toEqual([]);
  });
});
