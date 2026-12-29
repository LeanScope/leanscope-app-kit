import { APP_URL_PARAMS, SESSION_TOKEN_PARAM, entryVariantOf } from './app-address';

/**
 * The link that opens this app on another device (e.g. a phone, via QR code) attached to the same
 * session: the current page with `?sessionToken=…`. Session routes are authorized by the token
 * alone, so whoever has the link can follow and answer the session (an app with `loginRequired` asks
 * for the login first). An entry variant would show another screen than this session, so it goes.
 * Null without a token.
 */
export function sessionHandoffUrl(token: string, win: Window | undefined = globalThis.window): string | null {
  const value = token.trim();
  if (!value || !win) return null;
  const url = new URL(win.location.href);
  if (entryVariantOf(url.search)) url.searchParams.delete(APP_URL_PARAMS.variant);
  url.searchParams.set(SESSION_TOKEN_PARAM, value);
  return url.toString();
}

/** Whether `url` points at this machine only, so another device can't open it. */
export function isLoopbackUrl(url: string): boolean {
  const host = new URL(url).hostname;
  return host === 'localhost' || host === '[::1]' || host.startsWith('127.') || host.endsWith('.localhost');
}
