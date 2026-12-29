import { TestBed } from '@angular/core/testing';
import {
  LEANSCOPE_CONFIG,
  LEANSCOPE_FETCH,
  LEANSCOPE_REDIRECT,
  LeanScopeAuthService,
  LeanScopeLaunch,
} from '@leanscope/app-kit-angular';
import { SessionConnectPage } from './session-connect-page';

const TOKEN = 'secret-token';

describe('SessionConnectPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  async function setup(answer: () => Promise<Response>, locale = 'de', { signedIn = false, search = '' } = {}) {
    const redirect = vi.fn();
    const fetchFn = vi.fn(answer);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LEANSCOPE_CONFIG,
          useValue: { agentServerUrl: 'https://agents.example', choreoScenarioGuid: '', repositoryId: '', locale },
        },
        { provide: LEANSCOPE_FETCH, useValue: fetchFn },
        { provide: LEANSCOPE_REDIRECT, useValue: redirect },
        { provide: LeanScopeAuthService, useValue: { signedIn: () => signedIn, email: () => 'anna.berg@example.com' } },
      ],
    });
    TestBed.inject(LeanScopeLaunch).locate(search);
    const fixture = TestBed.createComponent(SessionConnectPage);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const field = el.querySelector('input')!;
    const submit = async (value: string) => {
      field.value = value;
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(redirect.mock.calls.length || el.querySelector('[role=alert]')).toBeTruthy();
      });
    };
    return { fixture, el, field, submit, redirect, fetchFn };
  }

  const status = (code: number) => async () => new Response('{}', { status: code });

  it('joins the session and loads the start page without the token', async () => {
    const { submit, redirect, el } = await setup(status(200));
    await submit(`https://host.example/?sessionToken=${TOKEN}`);
    expect(redirect).toHaveBeenCalledExactlyOnceWith(document.baseURI);
    expect(redirect.mock.calls[0][0]).not.toContain(TOKEN);
    expect(sessionStorage.getItem('leanscope.sessionToken')).toContain(TOKEN);
    expect(el.textContent).not.toContain(TOKEN);
  });

  it.each([
    [404, 'Session nicht gefunden'],
    [410, 'Session nicht gefunden'],
    [503, 'nicht erreichbar'],
  ])('says why a %i did not connect, and keeps the input', async (code, message) => {
    const { submit, redirect, el, field } = await setup(status(code));
    await submit(TOKEN);
    expect(el.querySelector('[role=alert]')!.textContent).toContain(message);
    expect(field.value).toBe(TOKEN);
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('says where apps are normally opened, unless it was opened for an app', async () => {
    const { el } = await setup(status(200));
    expect(el.querySelector('.direct')!.textContent).toContain('aus LeanScope heraus geöffnet');
    TestBed.resetTestingModule();
    const launched = await setup(status(200), 'de', { search: '?repo=7&app=an-app&variant=token' });
    expect(launched.el.querySelector('.direct')).toBeNull();
  });

  it('lets a signed-in user sign out', async () => {
    const { el } = await setup(status(200), 'de', { signedIn: true });
    expect(el.querySelector('ls-account-menu .sign-out')).not.toBeNull();
  });

  it('asks for a token when there is none', async () => {
    const { submit, el, fetchFn } = await setup(status(200));
    await submit('  ');
    expect(el.querySelector('[role=alert]')!.textContent).toContain('keinen Session-Token');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('stays when the browser blocks the storage', async () => {
    const { submit, redirect, el } = await setup(status(200));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await submit(TOKEN);
    expect(el.querySelector('[role=alert]')!.textContent).toContain('blockiert');
    expect(redirect).not.toHaveBeenCalled();
  });

  it('masks the field until asked to show it, and gives it no name', async () => {
    const { fixture, el, field } = await setup(status(200));
    expect(field.type).toBe('password');
    expect(field.name).toBe('');
    const toggle = el.querySelector<HTMLButtonElement>('.toggle')!;
    toggle.click();
    await fixture.whenStable();
    expect(field.type).toBe('text');
    expect(toggle.getAttribute('aria-label')).toBe('Eingabe verbergen');
    toggle.click();
    await fixture.whenStable();
    expect(field.type).toBe('password');
  });

  it('speaks the language of the locale, unless told otherwise', async () => {
    const { fixture, el } = await setup(status(200), 'en-GB');
    expect(el.querySelector('h1')!.textContent).toBe('Connect to a running session');
    fixture.componentRef.setInput('language', 'de');
    await fixture.whenStable();
    expect(el.querySelector('h1')!.textContent).toBe('Mit laufender Session verbinden');
  });
});
