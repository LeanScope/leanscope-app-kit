import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, type LeanScopeConfig } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { RepositoryResourcesService } from './repository-resources.service';
import { LeanScopeAppsService } from './leanscope-apps.service';

const SERVER = 'https://agents.example';
const LAUNCHED = `${SERVER}/api/v1/sessions/launched`;

const config: LeanScopeConfig = {
  agentServerUrl: SERVER,
  choreoScenarioGuid: 'dev-choreo',
  repositoryId: '42',
  supabaseUrl: 'https://login.example',
  supabaseAnonKey: 'anon',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function setup(jwt: string | null = null) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === `${SERVER}/api/v1/sessions/gone/config`) {
      return json({ error: { code: 'session-ended' } }, 410);
    }
    if (url === `${SERVER}/api/v1/sessions/flaky/config`) return new Response('busy', { status: 503 });
    if (url === `${LAUNCHED}/config`) {
      return json({ choreoScenarioGuid: 'entry-1', choreoRepositoryId: 7, app: { _guid: 'app-1', title: 'Gruppendiskussion' } });
    }
    if (/\/queries\/q-1(\?|$)/.test(url)) return json({ data: { ok: true } });
    if (url.endsWith('/choreo/resources')) {
      return json({
        resources: [
          { guid: 'q-steps', name: '❓Steps', key: 'Recording-Steps', types: ['Query'] },
          { guid: 'q-personas', name: '❓Personas', key: 'recording-personas', types: ['Query'] },
          { guid: 'no-key', name: '❓Other', key: '', types: ['Query'] },
        ],
      });
    }
    if (url === `${SERVER}/api/v1/apps`) {
      return json({
        apps: [
          { _guid: 'b', name: 'group-discussion', title: 'Zweite', repositoryId: 7, repositoryName: 'Stadtwerke' },
          { _guid: 'a', name: 'group-discussion', title: 'Erste', repositoryId: 7, repositoryName: 'Stadtwerke' },
          { _guid: 'c', name: 'group-discussion', title: 'Andere', repositoryId: 3, repositoryName: 'Agentur' },
        ],
      });
    }
    return new Response('not found', { status: 404 });
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: LEANSCOPE_CONFIG, useValue: config },
      { provide: LEANSCOPE_FETCH, useValue: fetchFn },
      {
        provide: LeanScopeAuthService,
        useValue: { signedIn: () => jwt !== null, bearer: async () => jwt ?? '' },
      },
    ],
  });
  return { calls, launch: TestBed.inject(LeanScopeLaunch) };
}

const history = () => ({ state: { kept: true }, replaceState: vi.fn() });

describe('LeanScopeLaunch', () => {
  afterEach(() => sessionStorage.clear());

  it('takes the session token off the app address and reads the session config', async () => {
    const { launch } = setup();
    const h = history();
    await launch.capture(
      { href: 'https://apps.example/group-discussion/?repo=7&app=reviews&choreo=main&sessionToken=launched#x' },
      h,
    );

    expect(h.replaceState).toHaveBeenCalledWith({ kept: true }, '', '/group-discussion/?repo=7&app=reviews&choreo=main#x');
    expect(launch.sessionToken()).toBe('launched');
    expect(launch.mode()).toBe('session');
    expect(launch.address()).toEqual({ repositoryId: 7, app: 'reviews', choreo: 'main' });
    expect(launch.repositoryId()).toBe('7');
    expect(launch.choreoScenarioGuid()).toBe('entry-1');
    expect(launch.app()).toEqual({ ref: 'reviews', _guid: 'app-1', title: 'Gruppendiskussion' });
    expect(JSON.parse(sessionStorage.getItem('leanscope.sessionToken')!)).toEqual({ token: 'launched', appKey: '7/reviews' });
  });

  it('keeps the token for the app it came with only', async () => {
    setup();
    await TestBed.inject(LeanScopeLaunch).capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=launched' }, history());

    // A reload, also in another task of the same app.
    TestBed.resetTestingModule();
    const reload = setup().launch;
    await reload.capture({ href: 'https://apps.example/?repo=7&app=reviews&choreo=play-recording' }, history());
    expect(reload.sessionToken()).toBe('launched');

    // Another app: the token is forgotten for good.
    TestBed.resetTestingModule();
    const other = setup().launch;
    await other.capture({ href: 'https://apps.example/?repo=7&app=recordings' }, history());
    expect(other.sessionToken()).toBeNull();
    expect(sessionStorage.getItem('leanscope.sessionToken')).toBeNull();
  });

  it('forgets the token when the app navigates to another app', async () => {
    const { launch } = setup();
    await launch.capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=launched' }, history());
    launch.locate('?repo=7&app=reviews&choreo=comment-recording');
    expect(launch.sessionToken()).toBe('launched');
    launch.locate('?repo=7&app=other');
    expect(launch.sessionToken()).toBeNull();
    expect(launch.app()).toEqual({ ref: 'other' });
    expect(launch.repositoryId()).toBe('7');
  });

  it('forgets a token whose session is gone, so the app launches again', async () => {
    const { launch } = setup('jwt');
    await launch.capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=gone' }, history());
    expect(launch.sessionToken()).toBeNull();
    expect(launch.expired()).toBe(true);
    expect(launch.address()).toEqual({ repositoryId: 7, app: 'reviews' });
    expect(sessionStorage.getItem('leanscope.sessionToken')).toBeNull();
  });

  it('keeps a token when the config cannot be read for another reason', async () => {
    const { launch } = setup();
    await launch.capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=flaky' }, history());
    expect(launch.sessionToken()).toBe('flaky');
    expect(launch.expired()).toBe(false);
  });

  describe('entry variant', () => {
    const at = (query: string) => ({ href: `https://app.example/${query}` });
    const APP = '?repo=7&app=presentation&choreo=entry-1';

    it('token: takes the token off the address, but does not follow its session', async () => {
      const { launch, calls } = setup();
      const h = history();
      await launch.capture(at(`${APP}&variant=token&sessionToken=launched`), h);
      expect(h.replaceState).toHaveBeenCalledWith({ kept: true }, '', `/${APP}&variant=token`);
      expect(launch.sessionToken()).toBeNull();
      expect(sessionStorage.getItem('leanscope.sessionToken')).toBeNull();
      expect(calls).toEqual([]);
    });

    it('token: a session joined there is the one the start page continues', async () => {
      const { launch } = setup();
      await launch.capture(at(`${APP}&variant=token&sessionToken=other`), history());
      expect(await launch.connect('launched')).toBe('connected');
      await launch.capture(at(''), history());
      expect(launch.sessionToken()).toBe('launched');
    });

    it('login: leaves a handed over and a kept token aside while nobody is signed in', async () => {
      const { launch } = setup();
      await launch.capture(at(`${APP}&sessionToken=launched`), history());
      expect(launch.sessionToken()).toBe('launched');

      TestBed.resetTestingModule();
      const again = setup().launch;
      await again.capture(at(`${APP}&variant=login&sessionToken=launched`), history());
      expect(again.sessionToken()).toBeNull();
      expect(sessionStorage.getItem('leanscope.sessionToken')).toBeNull();
    });

    it('login: signed in, the launched session opens', async () => {
      const { launch } = setup('jwt');
      await launch.capture(at(`${APP}&variant=login&sessionToken=launched`), history());
      expect(launch.sessionToken()).toBe('launched');
    });

    it("an app's own variant changes nothing here", async () => {
      const { launch } = setup();
      const h = history();
      await launch.capture(at(`${APP}&variant=report&sessionToken=launched`), h);
      expect(launch.sessionToken()).toBe('launched');
      expect(h.replaceState).toHaveBeenCalledWith({ kept: true }, '', `/${APP}&variant=report`);
    });
  });

  describe('connect', () => {
    const KEY = 'leanscope.sessionToken';
    const kept = () => JSON.parse(sessionStorage.getItem(KEY) ?? 'null');

    it('joins the session of a token or a pasted address, bound to no app', async () => {
      for (const input of [' launched ', 'https://host.example/?theme=x&sessionToken=launched']) {
        TestBed.resetTestingModule();
        sessionStorage.clear();
        const { launch, calls } = setup();
        expect(await launch.connect(input)).toBe('connected');
        expect(calls.map((c) => c.url)).toEqual([`${LAUNCHED}/config`]);
        expect(launch.sessionToken()).toBe('launched');
        expect(launch.repositoryId()).toBe('7');
        expect(launch.choreoScenarioGuid()).toBe('entry-1');
        expect(kept()).toEqual({ token: 'launched', appKey: '' });
      }

      // The start page, loaded afterwards, continues it.
      TestBed.resetTestingModule();
      const { launch } = setup('jwt');
      await launch.capture({ href: 'https://apps.example/' }, history());
      expect(launch.sessionToken()).toBe('launched');
    });

    it('asks nobody when the input names no token', async () => {
      const { launch, calls } = setup();
      expect(await launch.connect('  ')).toBe('invalid');
      expect(await launch.connect('https://host.example/')).toBe('invalid');
      expect(calls).toEqual([]);
    });

    it('keeps the current session when the other one cannot be joined', async () => {
      const { launch } = setup();
      await launch.capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=launched' }, history());
      expect(await launch.connect('gone')).toBe('gone');
      expect(await launch.connect('made-up')).toBe('gone');
      expect(await launch.connect('flaky')).toBe('unreachable');
      expect(launch.sessionToken()).toBe('launched');
      expect(launch.address()).toEqual({ repositoryId: 7, app: 'reviews' });
      expect(launch.expired()).toBe(false);
      expect(kept()).toEqual({ token: 'launched', appKey: '7/reviews' });
    });

    it('says when the server is not reached', async () => {
      const { launch } = setup();
      vi.mocked(TestBed.inject(LEANSCOPE_FETCH)).mockRejectedValueOnce(new TypeError('Failed to fetch'));
      expect(await launch.connect('launched')).toBe('unreachable');
      expect(launch.sessionToken()).toBeNull();
    });

    it('changes nothing when the browser blocks the storage', async () => {
      const { launch } = setup();
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      try {
        expect(await launch.connect('launched')).toBe('blocked');
        expect(launch.sessionToken()).toBeNull();
      } finally {
        setItem.mockRestore();
      }
    });

    it('leaves a dead session behind', async () => {
      const { launch } = setup();
      await launch.capture({ href: 'https://apps.example/?repo=7&app=reviews&sessionToken=gone' }, history());
      expect(launch.expired()).toBe(true);
      expect(await launch.connect('launched')).toBe('connected');
      expect(launch.expired()).toBe(false);
      expect(launch.address()).toBeNull();
    });

    it('is not undone by a late answer about the session before', async () => {
      const { launch } = setup();
      let answer!: (res: Response) => void;
      vi.mocked(TestBed.inject(LEANSCOPE_FETCH)).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const captured = launch.capture({ href: 'https://apps.example/?sessionToken=gone' }, history());
      expect(await launch.connect('launched')).toBe('connected');
      answer(json({}, 410));
      await captured;
      expect(launch.sessionToken()).toBe('launched');
      expect(launch.expired()).toBe(false);
      expect(kept()).toEqual({ token: 'launched', appKey: '' });
    });
  });

  it('falls back to the build-time repository and choreo', async () => {
    const { launch, calls } = setup('jwt');
    await launch.capture({ href: 'https://apps.example/' }, history());
    expect(calls).toEqual([]);
    expect(launch.mode()).toBe('login');
    expect(launch.repositoryId()).toBe('42');
    expect(launch.choreoScenarioGuid()).toBe('dev-choreo');

    launch.locate('?repo=7&app=app-1');
    expect(launch.repositoryId()).toBe('7');
    launch.forget();
    expect(launch.repositoryId()).toBe('42');
    expect(launch.app()).toBeNull();
  });
});

describe('RepositoryResourcesService', () => {
  afterEach(() => sessionStorage.clear());

  it('reads through the launched session without a login', async () => {
    const { launch, calls } = setup();
    await launch.capture({ href: 'https://apps.example/g/7/a?sessionToken=launched' }, history());
    const resources = TestBed.inject(RepositoryResourcesService);

    expect(resources.available).toBe(true);
    expect(await resources.run('q-1', { scenario: 's-1' })).toEqual({ ok: true });
    const read = calls.at(-1)!;
    expect(read.url).toBe(`${LAUNCHED}/queries/q-1`);
    expect(read.init?.method).toBe('POST');
    expect(read.init?.headers).not.toHaveProperty('Authorization');
    // Variables and nothing else: no document, no repository.
    expect(JSON.parse(String(read.init?.body))).toEqual({ variables: { scenario: 's-1' } });
  });

  it('reads through the entry session it adopted when signed in, never with the login', async () => {
    const { launch, calls } = setup('jwt');
    launch.locate('?repo=7&app=app-1');
    const resources = TestBed.inject(RepositoryResourcesService);
    expect(resources.available).toBe(true);

    // The entry session is still being created: the read waits for it.
    const reading = resources.run('q-1', { guids: ['a'] });
    await Promise.resolve();
    expect(calls).toEqual([]);
    launch.adopt(`${SERVER}/api/v1/sessions/entry`);
    expect(await reading).toEqual({ ok: true });

    const read = calls.at(-1)!;
    expect(read.url).toBe(`${SERVER}/api/v1/sessions/entry/queries/q-1`);
    expect(read.init?.headers).not.toHaveProperty('Authorization');
    expect(calls.some((c) => c.url.includes('/api/v1/queries'))).toBe(false);
  });

  it('tells a waiting read when no entry session comes', async () => {
    const { launch } = setup('jwt');
    const reading = TestBed.inject(RepositoryResourcesService).run('q-1');
    await Promise.resolve();
    launch.adopt(null, 'Could not create the session.');
    await expect(reading).rejects.toThrow('Could not create the session.');
  });

  it('finds linked resources by key, once per session', async () => {
    const { launch, calls } = setup();
    await launch.capture({ href: 'https://apps.example/g/7/a?sessionToken=launched' }, history());
    const resources = TestBed.inject(RepositoryResourcesService);

    expect(await resources.guidsOf({ steps: 'recording-steps', personas: 'RECORDING-PERSONAS' })).toEqual({
      steps: 'q-steps',
      personas: 'q-personas',
    });
    await expect(resources.guidsOf({ steps: 'recording-steps', scenario: 'recording-scenario' })).rejects.toThrow(
      '"recording-scenario"',
    );
    expect(calls.filter((c) => c.url === `${LAUNCHED}/choreo/resources`)).toHaveLength(1);
  });

  it('is not available without login or session', async () => {
    setup();
    const resources = TestBed.inject(RepositoryResourcesService);
    expect(resources.available).toBe(false);
    await expect(resources.run('q-1')).rejects.toThrow('No session to read through');
  });
});

describe('LeanScopeAppsService', () => {
  it('lists the app resources the login reaches, by repository and title', async () => {
    const { calls } = setup('jwt');
    const apps = await TestBed.inject(LeanScopeAppsService).list();

    // No `?name=`: the server answers it with 400 since 0.200.0.
    expect(calls[0].url).toBe(`${SERVER}/api/v1/apps`);
    expect((calls[0].init?.headers as Record<string, string>)['Authorization']).toBe('Bearer jwt');
    expect(apps.map((a) => a._guid)).toEqual(['c', 'a', 'b']);
  });

  it('refuses a repository id that is no number', async () => {
    setup('jwt');
    await expect(TestBed.inject(LeanScopeAppsService).launch('app-1', 'abc')).rejects.toThrow('repository id');
  });
});
