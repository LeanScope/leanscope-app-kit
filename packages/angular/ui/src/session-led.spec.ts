import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { LeanScopeSessionService } from '@leanscope/app-kit-angular';
import * as QRCode from 'qrcode';
import { SessionLed, qrLibraryOf } from './session-led';

describe('qrLibraryOf', () => {
  const library = { toString: QRCode.toString };

  it('finds the library whether the bundler names its exports or puts them on `default` only', async () => {
    for (const module of [library, { default: library }]) {
      expect(await qrLibraryOf(module).toString('https://example.com', { type: 'svg' })).toContain('<svg');
    }
  });

  it('finds it in what `import()` gives here', async () => {
    expect(await qrLibraryOf(await import('qrcode')).toString('https://example.com', { type: 'svg' })).toContain('<svg');
  });
});

describe('SessionLed', () => {
  const session = {
    session: signal({ sessionToken: 'tok' }),
    state: signal('working'),
    expiresAt: signal<string | null>(null),
    startedAt: signal<string | null>(null),
    deadlineKnown: signal(true),
    diagnosticsUrl: signal(null),
    serverVersion: signal(null),
  };

  @Component({ imports: [SessionLed], template: `<span lsSessionLed note="Bereit" [session]="session"></span>` })
  class Host {
    session = session as unknown as LeanScopeSessionService;
  }

  it('counts down only to a known deadline of a running session', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const led = fixture.nativeElement.querySelector('[lsSessionLed]') as HTMLElement;
    led.dispatchEvent(new MouseEvent('mouseenter'));
    const countdown = async () => {
      await fixture.whenStable();
      expect(led.textContent).toContain('Bereit');
      return led.querySelector('.countdown')?.textContent?.trim() ?? null;
    };

    expect(await countdown()).toBe('Session without a time limit');
    session.expiresAt.set(new Date(Date.now() + 90_500).toISOString());
    expect(await countdown()).toMatch(/^Session ends in 1:\d\d min$/);
    session.state.set('ended');
    expect(await countdown()).toBeNull();
    session.state.set('working');
    session.expiresAt.set(null);
    session.deadlineKnown.set(false);
    expect(await countdown()).toBeNull();
    fixture.destroy();
  });
});
