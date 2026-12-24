import { isLoopbackUrl, sessionHandoffUrl } from './session-handoff';

const windowAt = (href: string) => ({ location: { href } }) as unknown as Window;

describe('sessionHandoffUrl', () => {
  it('is the current page with the session token', () => {
    expect(sessionHandoffUrl(' tok ', windowAt('http://app.example/analyse?x=1#top'))).toBe(
      'http://app.example/analyse?x=1&sessionToken=tok#top',
    );
  });

  it('replaces a token the address already has', () => {
    expect(sessionHandoffUrl('new', windowAt('http://app.example/?repo=7&sessionToken=old'))).toBe(
      'http://app.example/?repo=7&sessionToken=new',
    );
  });

  it('is null without a token', () => {
    expect(sessionHandoffUrl('', windowAt('http://app.example/'))).toBeNull();
  });
});

describe('isLoopbackUrl', () => {
  it('tells this-machine-only hosts apart', () => {
    expect(isLoopbackUrl('http://localhost:4200/?sessionToken=t')).toBe(true);
    expect(isLoopbackUrl('http://127.0.0.1:4200/')).toBe(true);
    expect(isLoopbackUrl('http://192.168.1.20:4200/')).toBe(false);
    expect(isLoopbackUrl('https://dashboard.example/')).toBe(false);
  });
});
