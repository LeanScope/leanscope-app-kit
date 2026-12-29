import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { withoutCredentials } from './app-address';
import { LEANSCOPE_CONFIG, LEANSCOPE_FRAMED } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

/**
 * Lets a signed-in user through and sends everyone else to `/login?returnUrl=…`.
 *
 * An app LeanScope opened with `?sessionToken=…` passes without a login: it then follows a
 * session LeanScope created, and that token authorizes the session's routes. `LeanScopeLaunch`
 * keeps the token once it has left the address bar.
 *
 * With `loginRequired` (see `LeanScopeConfig`) the token alone is enough only inside a host's
 * iframe. Elsewhere it waits in this tab's storage and opens its session after the login. A login
 * the launch handed over (`loginCode`) is waited for before anything is decided.
 */
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(LeanScopeAuthService);
  const launch = inject(LeanScopeLaunch);
  const router = inject(Router);
  const tokenIsEnough =
    !inject(LEANSCOPE_CONFIG, { optional: true })?.loginRequired || inject(LEANSCOPE_FRAMED);
  const decide = () => {
    if (auth.signedIn()) return true;
    const token = launch.sessionToken() || route.queryParamMap.get('sessionToken')?.trim();
    if (token && tokenIsEnough) return true;
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: withoutCredentials(state.url) },
    });
  };
  const handover = launch.loginHandover();
  return handover ? handover.then(decide) : decide();
};
