import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type AppAddress,
  LEANSCOPE_CONFIG,
  LEANSCOPE_FRAMED,
  LEANSCOPE_REDIRECT,
  LeanScopeAuthService,
  LeanScopeLaunch,
  LeanScopeSessionService,
} from '@leanscope/app-kit-angular';
import { AppShell } from './app-shell';
import { NavTabs } from './nav-tabs';
import { PanelToggle } from './panel-toggle';
import { ShellContext } from './shell-context';
import { gravatarUrl, initialsOf } from './user-avatar';

const sessionOf = (token: string | null, version: string) =>
  ({
    session: signal(token ? { sessionToken: token } : null),
    diagnosticsUrl: signal(null),
    serverVersion: signal(version),
    expiresAt: signal(null),
    deadlineKnown: signal(true),
    state: signal('working'),
    startedAt: signal(null),
  }) as unknown as LeanScopeSessionService;

function setup({ framed = false, email = 'anna.berg@example.com' as string | null } = {}) {
  const auth = {
    signedIn: () => email !== null,
    email: () => email ?? '',
    signOut: vi.fn(),
  };
  const launch = { forget: vi.fn(), address: signal<AppAddress | null>(null) };
  const redirect = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: LEANSCOPE_CONFIG, useValue: { agentServerUrl: '', choreoScenarioGuid: '', repositoryId: '', locale: 'de' } },
      { provide: LEANSCOPE_FRAMED, useValue: framed },
      { provide: LEANSCOPE_REDIRECT, useValue: redirect },
      { provide: LeanScopeAuthService, useValue: auth },
      { provide: LeanScopeLaunch, useValue: launch },
      { provide: LeanScopeSessionService, useValue: sessionOf('root-token', '1.0.0') },
    ],
  });
  return { auth, launch, redirect, context: TestBed.inject(ShellContext) };
}

async function render() {
  const fixture = TestBed.createComponent(AppShell);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('AppShell', () => {
  it('shows logo, breadcrumb, and at its right end the light, LeanScope and the account', async () => {
    const { context } = setup();
    context.crumbs.set([{ label: 'Gruppendiskussion', link: '/' }, { label: 'Leitfaden' }]);
    context.status.set({ state: 'ready', label: 'Bereit' });
    const { el } = await render();
    const crumbs = [...el.querySelectorAll('.breadcrumb a, .breadcrumb .current')].map((c) => c.textContent?.trim());
    expect(crumbs).toEqual(['Home', 'Gruppendiskussion', 'Leitfaden']);
    expect([...el.querySelector('.end')!.children].map((c) => c.localName)).toEqual([
      'ls-session-light',
      'a',
      'ls-account-menu',
    ]);
    const link = el.querySelector<HTMLAnchorElement>('a.leanscope')!;
    expect(link.href).toBe('https://www.leanscope.ai/');
    expect([link.target, link.rel]).toEqual(['_blank', 'noopener']);
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });

  it('runs the action of a crumb, and its "×" takes away what it names', async () => {
    const { context } = setup();
    const calls: string[] = [];
    context.crumbs.set([
      { label: 'Gruppendiskussion', action: () => calls.push('up') },
      { label: 'Sitzung 3', remove: { label: 'Aufzeichnung schließen', action: () => calls.push('remove') } },
    ]);
    const { el } = await render();
    el.querySelector<HTMLButtonElement>('.crumb-action')!.click();
    el.querySelector<HTMLButtonElement>('[aria-label="Aufzeichnung schließen"]')!.click();
    expect(calls).toEqual(['up', 'remove']);
    expect(el.querySelector('[aria-current=page]')?.textContent).toContain('Sitzung 3');
  });

  it('Home, the logo and a crumb to the start keep the open app, and Home does what the page says', async () => {
    const { context, launch } = setup();
    context.crumbs.set([{ label: 'Gruppendiskussion', link: '/' }, { label: 'Leitfaden' }]);
    const { fixture, el } = await render();
    const links = () => [...el.querySelectorAll<HTMLAnchorElement>('.logo, .breadcrumb a')].map((a) => a.getAttribute('href'));
    expect(links()).toEqual(['/', '/', '/']);
    launch.address.set({ repositoryId: 7, app: 'an-app', choreo: 'a-task', supportMode: 'dev' });
    await fixture.whenStable();
    expect(new Set(links())).toEqual(new Set(['/?repo=7&app=an-app&supportMode=dev']));

    const home = vi.fn();
    context.home.set(home);
    el.querySelector<HTMLAnchorElement>('.breadcrumb a')!.click();
    expect(home).toHaveBeenCalledOnce();
  });

  it('steps aside inside a host’s iframe: only the page', async () => {
    setup({ framed: true });
    const { el } = await render();
    expect(el.querySelector('.header')).toBeNull();
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });
});

describe('ls-session-light', () => {
  it('has no visible text: the state is read out and stands in the tip', async () => {
    const { context } = setup();
    context.status.set({ state: 'ready', label: 'Bereit' });
    const { fixture, el } = await render();
    const light = el.querySelector<HTMLElement>('[lsSessionLed]')!;
    expect(light.dataset['state']).toBe('ready');
    expect(light.querySelector('[role=status]')!.className).toBe('sr-only');
    expect(light.textContent).toBe('Bereit');
    light.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(el.querySelector('[role=tooltip]')!.textContent).toContain('Bereit');
    expect(el.querySelector('[role=tooltip]')!.textContent).toContain('Sitzung ohne Zeitlimit');
    light.dispatchEvent(new MouseEvent('mouseleave'));
  });

  it('is about the session it is given, not the app’s own', async () => {
    const { context } = setup();
    context.status.set({ state: 'ready', label: 'Bereit', session: sessionOf('child', '2.0.0'), appName: 'Gruppe', appVersion: '0.28.0' });
    const { fixture, el } = await render();
    el.querySelector('[lsSessionLed]')!.dispatchEvent(new MouseEvent('mouseenter', { shiftKey: true }));
    await fixture.whenStable();
    expect(el.querySelector('[role=tooltip]')!.textContent).toBe('Gruppe v0.28.0 · Agent Server v2.0.0');
    el.querySelector('[lsSessionLed]')!.dispatchEvent(new MouseEvent('mouseleave'));
  });

  it('without a running session the tip says the state only', async () => {
    const { context } = setup();
    context.status.set({ state: 'demo', label: 'Demo', title: 'Beispieldaten', session: sessionOf(null, '') });
    const { fixture, el } = await render();
    el.querySelector('[lsSessionLed]')!.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(el.querySelector('[role=tooltip]')!.textContent!.trim()).toBe('Beispieldaten');
    el.querySelector('[lsSessionLed]')!.dispatchEvent(new MouseEvent('mouseleave'));
  });
});

describe('ls-account-menu', () => {
  it('asks Gravatar with the hash of the address only, and falls back to the initials', async () => {
    setup();
    const { fixture, el } = await render();
    const image = await vi.waitFor(() => {
      const found = el.querySelector<HTMLImageElement>('.avatar img');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(image.src).toMatch(/^https:\/\/gravatar\.com\/avatar\/[0-9a-f]{64}\?d=404&s=72$/);
    expect(image.referrerPolicy || image.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(el.querySelector('.initials')!.textContent).toBe('AB');
    image.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(el.querySelector('.avatar img')).toBeNull();
  });

  it('hashes the trimmed, lowercase address, and works without one', async () => {
    expect(await gravatarUrl(' Anna@Example.com ')).toBe(await gravatarUrl('anna@example.com'));
    expect(await gravatarUrl('')).toBeNull();
    expect([initialsOf('anna@x.de'), initialsOf('a.b.c@x.de'), initialsOf('')]).toEqual(['A', 'AC', '']);
  });

  it('signs out, leaves the session and loads the login', async () => {
    const { auth, launch, redirect } = setup();
    const { fixture, el } = await render();
    const avatar = el.querySelector<HTMLButtonElement>('.avatar')!;
    const menu = el.querySelector<HTMLElement>('.menu')!;
    expect(menu.hidden).toBe(true);
    avatar.click();
    await fixture.whenStable();
    expect(menu.hidden).toBe(false);
    expect(menu.textContent).toContain('anna.berg@example.com');
    menu.querySelector('button')!.click();
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(launch.forget).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(new URL('?variant=login', document.baseURI).toString());
  });

  it('closes on Esc and on a click elsewhere', async () => {
    setup();
    const { fixture, el } = await render();
    const avatar = el.querySelector<HTMLButtonElement>('.avatar')!;
    for (const close of [
      () => avatar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
    ]) {
      avatar.click();
      await fixture.whenStable();
      expect(avatar.getAttribute('aria-expanded')).toBe('true');
      close();
      await fixture.whenStable();
      expect(avatar.getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('shows nothing while nobody is signed in', async () => {
    setup({ email: null });
    const { el } = await render();
    expect(el.querySelector('ls-account-menu')!.children.length).toBe(0);
  });
});

describe('ls-panel-toggle', () => {
  it('folds its panel, and is invisible and out of reach, not gone, where there is none', async () => {
    const fixture = TestBed.createComponent(PanelToggle);
    const inputs = { side: 'left', open: true, controls: 'guide', showLabel: 'Einblenden', hideLabel: 'Ausblenden' };
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector('button')!;
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-expanded')]).toEqual(['Ausblenden', 'true']);
    button.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
    expect([button.getAttribute('aria-label'), button.getAttribute('aria-expanded')]).toEqual(['Einblenden', 'false']);
    fixture.componentRef.setInput('available', false);
    await fixture.whenStable();
    expect(el.querySelector('button')).toBe(button);
    expect([el.style.visibility, el.hasAttribute('inert')]).toEqual(['hidden', true]);
  });
});

@Component({
  imports: [NavTabs],
  template: `<nav lsNavTabs>
    @for (tab of tabs; track tab) {
      <button [attr.aria-current]="current() === tab ? 'page' : null">{{ tab }}</button>
    }
  </nav>`,
})
class TabsHost {
  readonly tabs = ['a', 'b'];
  readonly current = signal<string | null>('a');
}

describe('nav[lsNavTabs]', () => {
  it('lays one pill behind the marked tab and slides it, but not on the first paint', async () => {
    // jsdom has no layout: the second tab lies 50px right of the first.
    const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.textContent === 'b' ? 54 : 4;
    });
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(48);
    const fixture = TestBed.createComponent(TabsHost);
    await fixture.whenStable();
    const pill = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ls-nav-pill')!;
    expect(pill.style.transform).toBe('translateX(4px)');
    expect(pill.style.width).toBe('48px');
    expect(pill.className).toBe('ls-nav-pill placed');

    fixture.componentInstance.current.set('b');
    await fixture.whenStable();
    await vi.waitFor(() => expect(pill.style.transform).toBe('translateX(54px)'));
    expect(pill.classList.contains('slides')).toBe(true);

    fixture.componentInstance.current.set(null);
    await fixture.whenStable();
    await vi.waitFor(() => expect(pill.classList.contains('placed')).toBe(false));
    fixture.componentInstance.current.set('a');
    await fixture.whenStable();
    await vi.waitFor(() => expect(pill.classList.contains('placed')).toBe(true));
    expect(pill.classList.contains('slides')).toBe(false);
    left.mockRestore();
    width.mockRestore();
  });
});
