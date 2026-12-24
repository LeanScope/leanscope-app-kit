import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

/**
 * Lets a signed-in user through and sends everyone else to `/login?returnUrl=…`.
 *
 * An app LeanScope opened with `?sessionToken=…` passes without a login: it then follows a
 * session LeanScope created, and that token authorizes the session's routes. `LeanScopeLaunch`
 * keeps the token once it has left the address bar.
 */
export const authGuard: CanActivateFn = (route, state) => {
  if (
    inject(LeanScopeAuthService).signedIn() ||
    inject(LeanScopeLaunch).sessionToken() ||
    route.queryParamMap.get('sessionToken')?.trim()
  ) {
    return true;
  }
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
