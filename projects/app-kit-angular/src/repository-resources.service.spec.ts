import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { RETRY_DELAYS_MS, RepositoryResourcesService, isUnreachableRead } from './repository-resources.service';

const SESSION = 'https://agents.example/api/v1/sessions/tok';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function setup(answers: Response[]) {
  const fetchFn = vi.fn(async () => answers.shift() ?? new Response('none left', { status: 500 }));
  TestBed.configureTestingModule({
    providers: [
      { provide: LEANSCOPE_CONFIG, useValue: { agentServerUrl: 'https://agents.example' } },
      { provide: LEANSCOPE_FETCH, useValue: fetchFn },
      { provide: LeanScopeAuthService, useValue: { signedIn: () => false } },
      { provide: LeanScopeLaunch, useValue: { session: async () => SESSION } },
    ],
  });
  return { fetchFn, resources: TestBed.inject(RepositoryResourcesService) };
}

describe('RepositoryResourcesService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('asks again when the server could not reach the repository right now', async () => {
    const { fetchFn, resources } = setup([
      json({ error: { message: "Could not read the choreo's linked resources." } }, 502),
      json({ resources: [{ guid: 'q-1', name: '❓Released', key: 'released-recordings', types: [] }] }),
    ]);
    const listed = resources.guidsOf({ released: 'released-recordings' });
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    expect(await listed).toEqual({ released: 'q-1' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('gives up after the last retry, and never retries a read that is wrong', async () => {
    const failing = setup([json({}, 503), json({}, 503), json({}, 503)]);
    const listed = failing.resources.linked().catch((err: Error) => err);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS.reduce((a, b) => a + b, 0));
    expect(String(await listed)).toMatch(/503/);
    expect(failing.fetchFn).toHaveBeenCalledTimes(3);
    // Still unreachable after the retries: the session can no longer read (its access ran out).
    expect(isUnreachableRead(await listed)).toBe(true);
  });

  it('does not retry a refused read', async () => {
    const { fetchFn, resources } = setup([json({ error: { code: 'resource-not-linked' } }, 403)]);
    const refused = await resources.run('q-1', {}).catch((err: unknown) => err);
    expect(String(refused)).toMatch(/403/);
    expect(isUnreachableRead(refused)).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
