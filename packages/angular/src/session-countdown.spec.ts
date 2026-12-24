import { formatSessionCountdown, sessionRemainingFraction } from './session-countdown';

describe('formatSessionCountdown', () => {
  const now = Date.parse('2026-11-06T12:00:00Z');

  it('is null without a (valid) deadline', () => {
    expect(formatSessionCountdown(null, now)).toBeNull();
    expect(formatSessionCountdown('not a date', now)).toBeNull();
  });

  it('shows minutes and seconds below an hour', () => {
    expect(formatSessionCountdown('2026-11-06T12:12:05Z', now)).toBe('12:05 min');
  });

  it('shows hours from one hour up', () => {
    expect(formatSessionCountdown('2026-11-06T13:02:03Z', now)).toBe('1:02:03 h');
  });

  it('stops at zero once the deadline passed', () => {
    expect(formatSessionCountdown('2026-11-06T11:00:00Z', now)).toBe('0:00 min');
  });
});

describe('sessionRemainingFraction', () => {
  const now = Date.parse('2026-11-06T12:00:00Z');

  it('is null without a (valid) deadline', () => {
    expect(sessionRemainingFraction(null, null, now)).toBeNull();
    expect(sessionRemainingFraction('not a date', null, now)).toBeNull();
  });

  it('is the share of the span still ahead', () => {
    expect(sessionRemainingFraction('2026-11-06T12:30:00Z', '2026-11-06T11:30:00Z', now)).toBe(0.5);
  });

  it('stays full without a start', () => {
    expect(sessionRemainingFraction('2026-11-06T12:30:00Z', null, now)).toBe(1);
  });

  it('is 0 once the deadline passed', () => {
    expect(sessionRemainingFraction('2026-11-06T11:59:00Z', '2026-11-06T11:00:00Z', now)).toBe(0);
  });
});
