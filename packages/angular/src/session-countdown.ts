/**
 * Time left until a session's `expiresAt`: `m:ss min`, or `h:mm:ss h` from one hour up.
 * Null when there is no deadline or it can't be parsed; `0:00 min` once it has passed.
 */
export function formatSessionCountdown(expiresAt: string | null | undefined, now: number): string | null {
  if (!expiresAt) return null;
  const deadline = Date.parse(expiresAt);
  if (Number.isNaN(deadline)) return null;
  const total = Math.max(0, Math.ceil((deadline - now) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss} h`;
  return `${minutes}:${ss} min`;
}

/**
 * How much of the session's lifetime is left, from 1 (just started) to 0 (deadline passed).
 * The span runs from `startedAt` to `expiresAt`; without `startedAt` (older agent server) the
 * ring has no "full" to drain from, so it stays full until the deadline, as on the agent server.
 * Null when there is no (valid) deadline.
 */
export function sessionRemainingFraction(
  expiresAt: string | null | undefined,
  startedAt: string | null | undefined,
  now: number,
): number | null {
  if (!expiresAt) return null;
  const deadline = Date.parse(expiresAt);
  if (Number.isNaN(deadline)) return null;
  if (now >= deadline) return 0;
  const start = startedAt ? Date.parse(startedAt) : Number.NaN;
  const total = deadline - start;
  if (Number.isNaN(start) || total <= 0) return 1;
  return Math.min(1, (deadline - now) / total);
}
