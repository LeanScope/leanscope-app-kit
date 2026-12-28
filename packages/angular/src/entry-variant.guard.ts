import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import { entryVariantOf, type EntryVariant } from './app-address';

/**
 * Lets a route match only while the address names this entry variant (`?variant=…`). So one path,
 * the start page, can show another screen without another address: a host that serves only `/`
 * needs no rule for it, and a reload stays on it.
 *
 *   { path: '', pathMatch: 'full', canMatch: [entryVariantGuard('token')], loadComponent: … SessionConnectPage }
 *   { path: '', pathMatch: 'full', … }   // the usual start page, after it
 *
 * `login` needs no route of its own: `LeanScopeLaunch.capture()` leaves the session token aside
 * then, so `authGuard` asks for the login.
 */
export const entryVariantGuard =
  (variant: EntryVariant): CanMatchFn =>
  () => {
    const router = inject(Router);
    const url = router.currentNavigation()?.extractedUrl;
    if (!url) return false;
    const query = router.serializeUrl(url).split('#')[0].split('?')[1] ?? '';
    return entryVariantOf(query) === variant;
  };
