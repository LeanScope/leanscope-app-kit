import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { authGuard } from './auth.guard';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, LEANSCOPE_FRAMED } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

@Component({ template: 'page' })
class Page {}
@Component({ template: 'login' })
class Login {}

const APP = '?repo=7&app=reviews';
const LOGIN = { accessToken: 'jwt', email: 'a@b.de', expiresAt: Date.now() + 3_600_000 };

/** Opens the app at `query` the way a page load does: capture first, then the first navigation. */
async function open(
  query: string,
  options: { loginRequired?: boolean; framed?: boolean; exchange?: () => Promise<Response>; path?: string } = {},
) {
  const calls: { url: string; body: unknown }[] = [];
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith('/apps/login-code')) return new Response('{}');
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return (options.exchange ?? (async () => new Response(JSON.stringify(LOGIN))))();
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'login', component: Login },
        { path: '', pathMatch: 'full', canActivate: [authGuard], component: Page },
      ]),
      {
        provide: LEANSCOPE_CONFIG,
        useValue: {
          agentServerUrl: 'https://agents.example',
          choreoScenarioGuid: '',
          repositoryId: '',
          loginRequired: options.loginRequired ?? true,
        },
      },
      { provide: LEANSCOPE_FETCH, useValue: fetchFn },
      { provide: LEANSCOPE_FRAMED, useValue: options.framed ?? false },
    ],
  });
  const launch = TestBed.inject(LeanScopeLaunch);
  const auth = TestBed.inject(LeanScopeAuthService);
  let address = `https://app.example${options.path ?? '/'}${query}`;
  const history = { state: null, replaceState: (_: unknown, __: string, url?: string | URL | null) => void (address = String(url)) };
  const captured = launch.capture({ href: address }, history);
  const harness = await RouterTestingHarness.create();
  const { pathname, search } = new URL(address, 'https://app.example');
  await harness.navigateByUrl(`${pathname}${search}`);
  await captured;
  return {
    shown: harness.routeNativeElement?.textContent,
    url: TestBed.inject(Router).url,
    returnUrl: TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParamMap.get('returnUrl'),
    launch,
    auth,
    calls,
    harness,
  };
}

describe('authGuard', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('lets a session token in without a login, unless the app requires one', async () => {
    expect((await open(`${APP}&sessionToken=t`, { loginRequired: false })).shown).toBe('page');
  });

  it('asks for the login without a token', async () => {
    const { shown, returnUrl } = await open(APP);
    expect(shown).toBe('login');
    expect(returnUrl).toBe(`/${APP}`);
  });

  it('login required: the token waits in the tab, off the address, until the login', async () => {
    const { shown, url, returnUrl, launch, auth, harness } = await open(`${APP}&sessionToken=secret`);
    expect(shown).toBe('login');
    expect(url).not.toContain('secret');
    expect(launch.sessionToken()).toBe('secret');
    auth.acceptLogin(LOGIN);
    await harness.navigateByUrl(returnUrl!);
    expect(harness.routeNativeElement?.textContent).toBe('page');
    expect(launch.sessionToken()).toBe('secret');
  });

  it('login required: a reload of the login page keeps the waiting token', async () => {
    await open(`${APP}&sessionToken=secret`);
    TestBed.resetTestingModule();
    const { launch, shown } = await open(`?returnUrl=${encodeURIComponent(`/${APP}`)}`, { path: '/login' });
    expect(shown).toBe('login');
    expect(launch.sessionToken()).toBe('secret');
  });

  it('login required: inside a host’s iframe the token is enough', async () => {
    expect((await open(`${APP}&sessionToken=t`, { framed: true })).shown).toBe('page');
    TestBed.resetTestingModule();
    sessionStorage.clear();
    expect((await open(`${APP}&embedded&sessionToken=t`)).shown).toBe('login');
  });

  it('takes no token over that a navigation inside the app carries', async () => {
    const { harness } = await open(APP);
    await harness.navigateByUrl(`/${APP}&sessionToken=secret#x`);
    expect(TestBed.inject(Router).url).not.toContain('secret');
  });
});

describe('login code', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('signs the user in before the first page is decided, once and off the address', async () => {
    const { shown, url, auth, calls } = await open(`${APP}&sessionToken=t&loginCode=c`);
    expect(shown).toBe('page');
    expect(url).toBe(`/${APP}`);
    expect(auth.email()).toBe('a@b.de');
    expect(calls).toEqual([
      { url: 'https://agents.example/api/v1/apps/login-code', body: { sessionToken: 't', loginCode: 'c' } },
    ]);
  });

  it.each([
    ['used up or too old', async () => new Response('{"error":{"code":"unknown-login-code"}}', { status: 404 })],
    ['an older server', async () => new Response('Cannot POST', { status: 404 })],
    ['no server', async () => Promise.reject(new TypeError('network'))],
    ['an odd answer', async () => new Response('{}')],
  ])('%s: the app asks for the login and keeps the session', async (_, exchange) => {
    const { shown, launch, auth } = await open(`${APP}&sessionToken=t&loginCode=c`, { exchange });
    expect(shown).toBe('login');
    expect(auth.signedIn()).toBe(false);
    expect(launch.sessionToken()).toBe('t');
  });

  it('variant=login: the session opens with the handed-over login, and only then', async () => {
    const ok = await open(`${APP}&variant=login&sessionToken=t&loginCode=c`);
    expect(ok.shown).toBe('page');
    expect(ok.launch.sessionToken()).toBe('t');
    TestBed.resetTestingModule();
    sessionStorage.clear();
    const failed = await open(`${APP}&variant=login&sessionToken=t&loginCode=c`, {
      exchange: async () => new Response('', { status: 404 }),
    });
    expect(failed.shown).toBe('login');
    expect(failed.launch.sessionToken()).toBeNull();
  });

  it('a code without a token leaves the address and is not exchanged', async () => {
    const { url, calls } = await open(`${APP}&loginCode=c`);
    expect(url).not.toContain('loginCode');
    expect(calls).toEqual([]);
  });
});
