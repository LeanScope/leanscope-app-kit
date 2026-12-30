import { TestBed } from '@angular/core/testing';
import type { Step } from './agent-server.types';
import { LEANSCOPE_CONFIG, LEANSCOPE_FETCH, LEANSCOPE_REDIRECT, type LeanScopeConfig } from './leanscope.config';
import { LeanScopeAuthService } from './leanscope-auth.service';
import { LeanScopeSessionService } from './leanscope-session.service';
import { LeanScopeLaunch } from './leanscope-launch.service';

const SERVER = 'https://agents.example';
const CONTROLLER = `${SERVER}/api/v1/sessions/tok`;

const config: LeanScopeConfig = {
  agentServerUrl: SERVER,
  choreoScenarioGuid: 'choreo-1',
  locale: 'en',
  repositoryId: '42',
  supabaseUrl: 'https://login.example',
  supabaseAnonKey: 'anon',
};

/** A signed-in user, or (with `null`) nobody. */
const authOf = (jwt: string | null) => ({
  signedIn: () => jwt !== null,
  bearer: async () => {
    if (jwt === null) throw new Error('Not signed in.');
    return jwt;
  },
});

const step = (guid: string, line: string, actorSymbolRef = 'agent', action = 'CREATE'): Step => ({
  action,
  guid,
  scenarioGuid: 'session-1',
  listIndex: null,
  title: null,
  line,
  actorSymbolRef,
  predecessorRefs: null,
  questions: null,
  actions: null,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fake agent server: answers by method + URL and lets the test push SSE frames. */
function fakeServer({ move = false, stepChanged = false }: { move?: boolean; stepChanged?: boolean } = {}) {
  const encoder = new TextEncoder();
  let events!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({ start: (c) => (events = c) });
  let pending: unknown = { status: 'working' };
  const calls: { method: string; url: string; init?: RequestInit }[] = [];

  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ method, url, init });
    if (method === 'POST' && url === `${SERVER}/api/v1/sessions`) {
      return json({
        sessionId: '1',
        sessionScenarioGuid: 'session-1',
        sessionToken: 'tok',
        controllerUrl: CONTROLLER,
        uiUrl: 'https://ui',
        markdown: '',
      });
    }
    if (method === 'POST' && url === `${SERVER}/api/v1/apps/app-1/launch`) {
      return json({
        sessionToken: 'tok',
        controllerUrl: CONTROLLER,
        url: 'https://apps.example/?repo=7&app=app-1&choreo=pick-recording&sessionToken=tok',
        openIn: 'tab',
      });
    }
    if (url === `${SERVER}/api/v1/sessions/launched/config`) {
      return json({ choreoScenarioGuid: 'entry-1', choreoRepositoryId: 7, app: { _guid: 'app-1', title: 'Gruppendiskussion' } });
    }
    if (url === `${CONTROLLER}/history`) return json({ steps: [step('a', 'Hello!')] });
    if (url === `${CONTROLLER}/theme`) return json({ name: 'mindline', variables: { '--ls-accent': '#c51a1b' }, revision: 1 });
    if (url === `${CONTROLLER}/events`) return new Response(stream, { status: 200 });
    if (url === `${CONTROLLER}/steps/pending`) return json(pending);
    if (stepChanged && method === 'POST' && url === `${CONTROLLER}/submit`)
      return json({ error: { code: 'step-changed', message: 'Another question is pending by now.' } }, 409);
    if (method === 'POST' && url === `${CONTROLLER}/submit`)
      return new Response(null, { status: 204 });
    if (move && method === 'POST' && url === `${CONTROLLER}/choreo`) {
      const { choreo } = JSON.parse(String(init?.body)) as { choreo: string };
      if (choreo === 'play-recording') {
        return json({ error: { code: 'precondition-open', message: 'no recording picked' } }, 409);
      }
      // 0.211.0 answers `{ accepted: true }`; `applied` is read for a server that says more.
      return json(choreo === 'later' ? { applied: false } : { accepted: true }, 202);
    }
    if (method === 'POST' && url === `${CONTROLLER}/speak`) {
      const { stepGuid, requestId } = JSON.parse(String(init?.body)) as { stepGuid: string; requestId?: string };
      if (stepGuid === 'silent') return json({ error: { code: 'voiceless', message: 'no voice' } }, 422);
      return json({ requestId: requestId ?? 'made-up' }, 202);
    }
    if (method === 'DELETE' && url === `${CONTROLLER}/speak`) return json({ cancelled: true }, 202);
    const comments = `${CONTROLLER}/steps/step-1/comments`;
    if (method === 'GET' && url === comments) return json({ comments: [{ guid: 'c1', stepGuid: 'step-1', text: 'plausibel' }] });
    if (method === 'POST' && url === comments) {
      const { text } = JSON.parse(String(init?.body)) as { text: string };
      return json({ guid: 'c2', stepGuid: 'step-1', text, status: 'pending' }, 201);
    }
    if (method === 'DELETE' && url === `${comments}/c1`) return new Response(null, { status: 204 });
    if (method === 'GET' && url === `${CONTROLLER}/recordings/rec-1/comments`) {
      return json({
        comments: [
          { guid: 'c1', stepGuid: 'step-1', text: 'plausibel' },
          { guid: 'c3', stepGuid: 'step-2', text: 'zu lang' },
        ],
      });
    }
    if (url.startsWith(`${CONTROLLER}/steps/hub-step/comments`)) {
      return json({ error: { code: 'no-write-credential', message: 'no credential' } }, 403);
    }
    return new Response('not found', { status: 404 });
  });

  return {
    fetchFn,
    calls,
    setPending: (value: unknown) => (pending = value),
    emit: (event: string, data: unknown) =>
      events.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
    close: () => events.close(),
  };
}

function setup(server = fakeServer(), cfg = config, jwt: string | null = 'login-jwt') {
  const redirect = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: LEANSCOPE_CONFIG, useValue: cfg },
      { provide: LeanScopeAuthService, useValue: authOf(jwt) },
      { provide: LEANSCOPE_FETCH, useValue: server.fetchFn },
      { provide: LEANSCOPE_REDIRECT, useValue: redirect },
    ],
  });
  return { server, redirect, service: TestBed.inject(LeanScopeSessionService) };
}

describe('LeanScopeSessionService', () => {
  it('creates the session with the login as bearer, the choreo and its repository, and no keys', async () => {
    const { server, service } = setup();
    await service.start();

    const create = server.calls[0];
    expect(create.url).toBe(`${SERVER}/api/v1/sessions`);
    expect((create.init?.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer login-jwt',
    );
    expect(JSON.parse(String(create.init?.body))).toEqual({
      choreoScenarioGuid: 'choreo-1',
      choreoRepositoryId: '42',
      autoStart: true,
      locale: 'en',
    });
    expect(service.session()?.sessionToken).toBe('tok');
    expect(service.steps().map((s) => s.guid)).toEqual(['a']);
    expect(service.state()).toBe('working');
    service.stop();
  });

  it('follows step frames, asks, submits and ends', async () => {
    const { server, service } = setup();
    await service.start();

    server.emit('step', step('a', 'Hello! How are you?', 'agent', 'UPDATE'));
    server.setPending({
      status: 'asking',
      step: { guid: 'h1', question: 'How are you?', fieldKeys: ['message'], required: ['message'] },
    });
    server.emit('step', { ...step('h1', '', 'human'), pending: true });

    await vi.waitFor(() => expect(service.state()).toBe('asking'));
    expect(service.pendingQuestion()?.guid).toBe('h1');
    expect(service.steps().map((s) => [s.guid, s.line])).toEqual([
      ['a', 'Hello! How are you?'],
      ['h1', ''],
    ]);

    server.setPending({ status: 'working' });
    expect(await service.submit({ message: 'Fine' })).toBe(true);
    const submit = server.calls.find((c) => c.url.endsWith('/submit'));
    expect(submit?.init?.body).toBe('{"message":"Fine"}');
    expect(service.state()).toBe('working');
    expect(service.pendingQuestion()).toBeNull();

    server.emit('session_ending', { reason: 'terminal' });
    await vi.waitFor(() => expect(service.state()).toBe('ended'));
    expect(service.endReason()).toBe('terminal');
  });

  it('names the facet a pending question asks for, from its step envelope', async () => {
    const { server, service } = setup();
    await service.start();

    server.setPending({
      status: 'asking',
      step: { guid: 'h2', fieldKeys: ['document'], required: [] },
    });
    server.emit('step', {
      ...step('h2', '', 'human'),
      pending: true,
      questions: JSON.stringify({ type: 'tool_input_schema', toolName: '__facet_doc-facet__' }),
    });

    await vi.waitFor(() => expect(service.pendingQuestion()?.facetGuid).toBe('doc-facet'));
    service.stop();
  });

  it('removes deleted steps and ends when the stream closes', async () => {
    const { server, service } = setup();
    await service.start();
    server.emit('step', step('a', '', 'agent', 'DELETE'));
    await vi.waitFor(() => expect(service.steps()).toEqual([]));
    server.close();
    await vi.waitFor(() => expect(service.state()).toBe('ended'));
  });

  it('explains a rejected token', async () => {
    const server = fakeServer();
    server.fetchFn.mockImplementationOnce(async () =>
      json({ error: { message: 'bad token' } }, 403),
    );
    const { service } = setup(server);
    await service.start();
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('did not accept your login');
    expect(service.error()).toContain('bad token');
  });

  it('does not call the server while configuration is missing', async () => {
    const { server, service } = setup(fakeServer(), { ...config, repositoryId: '' });
    await service.start();
    expect(server.fetchFn).not.toHaveBeenCalled();
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('LEANSCOPE_REPOSITORY_ID');
  });

  it('runs a choreo named by the caller without LEANSCOPE_CHOREO_SCENARIO_GUID', async () => {
    const { server, service } = setup(fakeServer(), { ...config, choreoScenarioGuid: '' });
    await service.start({ choreoScenarioGuid: 'player-1' });
    expect(JSON.parse(String(server.calls[0].init?.body)).choreoScenarioGuid).toBe('player-1');
    expect(service.state()).toBe('working');
    service.stop();
  });

  it('does not call the server while nobody is signed in', async () => {
    const { server, service } = setup(fakeServer(), config, null);
    await service.start();
    expect(server.fetchFn).not.toHaveBeenCalled();
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('Sign in');
  });

  it('launches the app resource the URL names with the login, then goes to its address', async () => {
    const { server, redirect, service } = setup();
    TestBed.inject(LeanScopeLaunch).locate('?repo=7&app=app-1&choreo=play-recording');
    await service.start();

    const launch = server.calls[0];
    expect(launch.url).toBe(`${SERVER}/api/v1/apps/app-1/launch`);
    expect((launch.init?.headers as Record<string, string>)['Authorization']).toBe('Bearer login-jwt');
    expect(JSON.parse(String(launch.init?.body))).toEqual({ repositoryId: 7, overrides: { choreo: 'play-recording' } });
    expect(server.calls).toHaveLength(1);
    // The page leaves for the session's address; it follows the session there.
    expect(redirect).toHaveBeenCalledWith('https://apps.example/?repo=7&app=app-1&choreo=pick-recording&sessionToken=tok');
    expect(service.state()).toBe('connecting');
  });

  it('says why an app could not be launched', async () => {
    const { service } = setup();
    TestBed.inject(LeanScopeLaunch).locate('?repo=7&app=nope');
    await service.start();
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('Could not launch the app "nope"');
  });

  it('runs a side choreo of a picked app in its repository, not through the apps route', async () => {
    const { server, service } = setup();
    TestBed.inject(LeanScopeLaunch).locate('?repo=7&app=app-1');
    await service.start({ choreoScenarioGuid: 'player-1' });

    expect(server.calls[0].url).toBe(`${SERVER}/api/v1/sessions`);
    expect(JSON.parse(String(server.calls[0].init?.body))).toMatchObject({
      choreoScenarioGuid: 'player-1',
      choreoRepositoryId: '7',
    });
    service.stop();
  });

  it('starts no other session on a session token alone', async () => {
    const { server, service } = setup(fakeServer(), { ...config, choreoScenarioGuid: '', repositoryId: '' }, null);
    const launch = TestBed.inject(LeanScopeLaunch);
    await launch.capture(
      { href: 'https://apps.example/?repo=7&app=app-1&sessionToken=launched' },
      { state: null, replaceState: () => undefined },
    );
    await service.start({ choreoScenarioGuid: 'player-1' });

    expect(server.calls.map((c) => c.url)).toEqual([`${SERVER}/api/v1/sessions/launched/config`]);
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('Sign in');
    launch.forget();
  });

  it('attaches to a session created elsewhere, without login or choreo', async () => {
    const { server, service } = setup(fakeServer(), {
      ...config,
      agentServerUrl: `${SERVER}/`,
      choreoScenarioGuid: '',
      repositoryId: '',
    }, null);
    expect(await service.attach(' tok ')).toBe(true);

    expect(server.calls.some((c) => c.url === `${SERVER}/api/v1/sessions`)).toBe(false);
    expect(service.session()?.controllerUrl).toBe(CONTROLLER);
    expect(service.state()).toBe('waiting');
    expect(service.steps().map((s) => s.line)).toEqual(['Hello!']);

    server.emit('gate', { state: 'open' });
    await vi.waitFor(() => expect(service.state()).toBe('working'));
  });

  it('keeps the choreo the address named when a resumed session runs another one, to be taken up once', async () => {
    const { server, service } = setup();
    await service.start();
    TestBed.inject(LeanScopeLaunch).locate('?repo=7&app=app-1&choreo=main');
    const hub = { scenarioGuid: 'hub-1', scenarioCustomId: 'main' };
    const ask = { scenarioGuid: 'task-4', scenarioCustomId: 'ask-recording' };

    server.emit('choreo', { stack: [hub, ask] });
    await vi.waitFor(() => expect(service.addressChoreo()).toBe('main'));
    expect(service.takeAddressChoreo()).toBe('main');
    expect(service.addressChoreo()).toBeNull();

    // Only the first frame is compared with the address: later ones are the session moving.
    server.emit('choreo', { stack: [hub] });
    await vi.waitFor(() => expect(service.choreoStack()).toEqual([hub]));
    expect(service.addressChoreo()).toBeNull();
  });

  it('follows the choreo stack from its frames, replacing it each time', async () => {
    const { server, service } = setup();
    await service.start();
    const hub = { scenarioGuid: 'hub-1', scenarioCustomId: 'main' };
    const browse = { scenarioGuid: 'task-1', scenarioCustomId: 'pick-recording', epicNeedGuid: 'need-1' };

    server.emit('choreo', { stack: [hub, browse] });
    await vi.waitFor(() => expect(service.runningChoreo()?.scenarioCustomId).toBe('pick-recording'));
    expect(service.choreoStack()).toEqual([hub, browse]);

    // Back at the hub: the whole stack again, never a delta.
    server.emit('choreo', { stack: [hub] });
    await vi.waitFor(() => expect(service.choreoStack()).toEqual([hub]));

    // A frame without a stack changes nothing.
    server.emit('choreo', { stack: [] });
    server.emit('choreo', null);
    server.emit('step', step('marker', 'All frames before this one are handled.'));
    await vi.waitFor(() => expect(service.steps().map((s) => s.guid)).toContain('marker'));
    expect(service.choreoStack()).toEqual([hub]);

    service.stop();
    expect(service.choreoStack()).toEqual([]);
    expect(service.runningChoreo()).toBeNull();
  });

  it('wears the session theme: read at start, then moved by newer theme frames', async () => {
    const { server, service } = setup();
    await service.start();
    await vi.waitFor(() => expect(service.theme()?.name).toBe('mindline'));
    expect(server.calls.find((c) => c.url === `${CONTROLLER}/theme`)?.init?.headers).toBeUndefined();

    server.emit('theme', { name: 'centigrade', variables: {}, revision: 3 });
    await vi.waitFor(() => expect(service.theme()).toEqual({ name: 'centigrade', variables: {}, revision: 3 }));
    // An older snapshot, and one without a name, never replace it.
    server.emit('theme', { name: 'mindline', variables: {}, revision: 2 });
    server.emit('theme', { variables: {}, revision: 9 });
    server.emit('step', step('marker', 'All frames before this one are handled.'));
    await vi.waitFor(() => expect(service.steps().map((s) => s.guid)).toContain('marker'));
    expect(service.theme()?.name).toBe('centigrade');
    service.stop();
    expect(service.theme()).toBeNull();
  });

  it('keeps the persona roster from the actors frame and drops it on stop', async () => {
    const { server, service } = setup();
    await service.start();
    expect(service.actors()).toEqual([]);

    server.emit('actors', {
      actors: [
        { guid: 'p1', name: 'Maren', imageUrl: 'https://img/maren.png' },
        { guid: 'p2', name: 'Tom' },
        { guid: '', name: 'nobody' },
      ],
    });
    await vi.waitFor(() => expect(service.actors().map((a) => a.name)).toEqual(['Maren', 'Tom']));
    expect(service.actors()[0].imageUrl).toBe('https://img/maren.png');

    service.stop();
    expect(service.actors()).toEqual([]);
  });

  it('explains an unknown session token', async () => {
    const { service } = setup();
    expect(await service.attach('unknown')).toBe(false);
    expect(service.state()).toBe('error');
    expect(service.error()).toContain('does not know this session');
  });

  it('uploads a parked file when a step announces it', async () => {
    const { server, service } = setup();
    await service.start();
    const ref = service.parkFile(new File(['x'], 'leitfaden.md'));
    expect(service.uploads()).toEqual([{ ref, name: 'leitfaden.md', status: 'parked' }]);

    server.emit('step', {
      ...step('u1', JSON.stringify({ kind: 'review', data: { files: [{ ref, destination: 'inventory' }] } })),
    });

    await vi.waitFor(() =>
      expect(server.calls.some((c) => c.url.startsWith(`${CONTROLLER}/files?`))).toBe(true),
    );
    // The fake server has no /files route: the failure is reported back to the step.
    await vi.waitFor(() => expect(service.uploads()[0]?.status).toBe('error'));
    service.stop();
    expect(service.uploads()).toEqual([]);
  });

  it('asks for a recorded step to be spoken, and tells a refusal by its reason', async () => {
    const { server, service } = setup();
    await service.start();

    expect(await service.speak('s1', { requestId: 'p-1', mode: 'queue' })).toEqual({ ok: true, requestId: 'p-1' });
    const ask = server.calls.find((c) => c.url === `${CONTROLLER}/speak`)!;
    expect(JSON.parse(String(ask.init?.body))).toEqual({ stepGuid: 's1', requestId: 'p-1', mode: 'queue' });
    expect(await service.speak('s2')).toEqual({ ok: true, requestId: 'made-up' });
    expect(await service.speak('silent')).toEqual({ ok: false, status: 422, reason: 'voiceless' });

    expect(await service.cancelSpeech()).toBe(true);
    expect(server.calls.at(-1)?.method).toBe('DELETE');
    service.stop();
  });

  it('keeps why a failed session ended', async () => {
    const { server, service } = setup();
    await service.start();
    server.emit('session_ending', { reason: 'error', error: { code: 'llm-billing', message: 'no credits' } });
    await vi.waitFor(() => expect(service.state()).toBe('ended'));
    expect(service.endReason()).toBe('error');
    expect(service.error()).toBe('no credits');
    expect(service.endError()).toEqual({ code: 'llm-billing', message: 'no credits' });
  });

  it('calls an end nobody announced a closed connection', async () => {
    const { server, service } = setup();
    await service.start();
    server.close();
    await vi.waitFor(() => expect(service.state()).toBe('ended'));
    expect(service.endReason()).toBe('connection-closed');
  });

  it('takes the cause of an unannounced end from the server when it still knows it', async () => {
    const { server, service } = setup();
    await service.start();
    await vi.waitFor(() => expect(server.calls.some((c) => c.url === `${CONTROLLER}/steps/pending`)).toBe(true));
    server.setPending({ status: 'ended', endReason: 'expired', endError: { code: 'x', message: 'y' } });
    server.close();
    await vi.waitFor(() => expect(service.state()).toBe('ended'));
    expect(service.endReason()).toBe('expired');
    expect(service.endError()).toEqual({ code: 'x', message: 'y' });
  });

  it('ends with the cause when the session it attaches to is gone (410 session-ended)', async () => {
    const server = fakeServer();
    const base = server.fetchFn.getMockImplementation()!;
    server.fetchFn.mockImplementation(async (input, init) =>
      String(input) === `${CONTROLLER}/history`
        ? json({ error: { code: 'session-ended', message: 'over', endReason: 'expired' } }, 410)
        : base(input, init),
    );
    const { service } = setup(server);
    expect(await service.attach('tok')).toBe(false);
    expect(service.state()).toBe('ended');
    expect(service.endReason()).toBe('expired');
  });

  it('reads the session deadline and the server version, and builds the log link', async () => {
    const server = fakeServer();
    const base = server.fetchFn.getMockImplementation()!;
    server.fetchFn.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === `${CONTROLLER}/config`) return json({ expiresAt: '2030-01-01T00:10:00Z', startedAt: '2030-01-01T00:00:00Z' });
      if (url === `${SERVER}/`) return json({ name: 'agent-server', version: '0.216.0' });
      return base(input, init);
    });
    const { service } = setup(server, { ...config, agentUiUrl: 'https://ui.example/' });
    await service.start();
    await vi.waitFor(() => expect(service.serverVersion()).toBe('0.216.0'));
    expect(service.expiresAt()).toBe('2030-01-01T00:10:00Z');
    expect(service.startedAt()).toBe('2030-01-01T00:00:00Z');
    expect(service.diagnosticsUrl()).toBe('https://ui.example/?sessionToken=tok&variant=diagnostics');
    service.stop();
    expect(service.expiresAt()).toBeNull();
  });

  describe('the deadline', () => {
    const NOW = Date.parse('2030-01-01T00:00:00Z');
    const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: NOW });
    });
    afterEach(() => vi.useRealTimers());

    /** A running session whose `/config` answers what `answer` gives, counted in `reads`. */
    async function running(answer: () => Response | Promise<Response>) {
      const server = fakeServer();
      const base = server.fetchFn.getMockImplementation()!;
      const config = vi.fn(answer);
      server.fetchFn.mockImplementation(async (input, init) =>
        String(input) === `${CONTROLLER}/config` ? config() : base(input, init),
      );
      const { service } = setup(server);
      await service.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(config).toHaveBeenCalledTimes(1);
      return { server, service, config };
    }

    it('follows a `deadline` frame, and does not ask at the old deadline', async () => {
      const { server, service, config } = await running(() => json({ expiresAt: at(10), startedAt: at(0) }));
      expect(service.deadlineKnown()).toBe(true);
      server.emit('deadline', { expiresAt: at(15), startedAt: at(5) });
      await vi.advanceTimersByTimeAsync(11 * 60_000);
      expect(service.expiresAt()).toBe(at(15));
      expect(service.startedAt()).toBe(at(5));
      expect(config).toHaveBeenCalledTimes(1);
      service.stop();
    });

    it('takes up a restarted deadline when the old one passes', async () => {
      let expiresAt = at(10);
      const { service } = await running(() => json({ expiresAt, startedAt: at(0) }));
      expiresAt = at(30);
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 3_000);
      expect(service.expiresAt()).toBe(at(30));
      expect(service.deadlineKnown()).toBe(true);
      expect(service.state()).toBe('working');
      service.stop();
    });

    it('notices an end it was not told about', async () => {
      let ended = false;
      const { service } = await running(() =>
        ended
          ? json({ error: { code: 'session-ended', message: 'over', endReason: 'expired' } }, 410)
          : json({ expiresAt: at(10) }),
      );
      ended = true;
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 3_000);
      expect(service.state()).toBe('ended');
      expect(service.endReason()).toBe('expired');
    });

    it('asks again when the server cannot be reached at first', async () => {
      let answer: () => Response = () => json({ expiresAt: at(10) });
      const { service } = await running(() => answer());
      answer = () => {
        throw new Error('offline');
      };
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 3_000);
      expect(service.state()).toBe('working');
      answer = () => json({ error: { code: 'session-ended', message: 'over', endReason: 'expired' } }, 410);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(service.state()).toBe('ended');
    });

    it('no longer knows a deadline the session outlives, and stops asking', async () => {
      const { service, config } = await running(() => json({ expiresAt: at(10) }));
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 3_000);
      expect(service.state()).toBe('working');
      expect(service.expiresAt()).toBeNull();
      expect(service.deadlineKnown()).toBe(false);
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(config).toHaveBeenCalledTimes(1 + 3);
      service.stop();
    });

    it('asks nothing once stopped', async () => {
      const { service, config } = await running(() => json({ expiresAt: at(10) }));
      service.stop();
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(config).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps an error frame as a notice the user can dismiss', async () => {
    const { server, service } = setup();
    await service.start();
    server.emit('error', { message: 'a tool failed' });
    await vi.waitFor(() => expect(service.notice()).toBe('a tool failed'));
    service.dismissNotice();
    expect(service.notice()).toBeNull();
    service.stop();
  });

  it('lists, adds and removes the comments on a recorded step, on the session token', async () => {
    const { server, service } = setup();
    await service.start();

    expect(await service.listComments('step-1')).toEqual({
      ok: true,
      value: [{ guid: 'c1', stepGuid: 'step-1', text: 'plausibel' }],
    });
    expect(await service.addComment('step-1', 'so reden Handwerker')).toEqual({
      ok: true,
      value: { guid: 'c2', stepGuid: 'step-1', text: 'so reden Handwerker', status: 'pending' },
    });
    const post = server.calls.find((c) => c.method === 'POST' && c.url.endsWith('/steps/step-1/comments'))!;
    expect(JSON.parse(String(post.init?.body))).toEqual({ text: 'so reden Handwerker' });
    // The login names the author of a new comment; the other comment calls need none.
    expect(new Headers(post.init?.headers).get('Authorization')).toBe('Bearer login-jwt');
    expect(await service.deleteComment('step-1', 'c1')).toEqual({ ok: true, value: undefined });
    service.stop();
  });

  it('comments without an author when nobody is signed in, but never when the login ran out', async () => {
    const { server, service } = setup();
    await service.start();
    const auth = TestBed.inject(LeanScopeAuthService);
    const posts = () => server.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/comments'));

    const bearer = vi.spyOn(auth, 'bearer').mockRejectedValue(new Error('The login ran out.'));
    expect(await service.addComment('step-1', 'x')).toEqual({
      ok: false,
      status: 401,
      code: 'login-expired',
      message: 'The login ran out.',
    });
    expect(posts()).toHaveLength(0);

    vi.spyOn(auth, 'signedIn').mockReturnValue(false);
    bearer.mockClear();
    expect(await service.addComment('step-1', 'x')).toMatchObject({ ok: true });
    expect(bearer).not.toHaveBeenCalled();
    expect(new Headers(posts()[0].init?.headers).get('Authorization')).toBeNull();
    service.stop();
  });

  it('reads the comments of a whole recording in one call', async () => {
    const { server, service } = setup();
    await service.start();
    const result = await service.listRecordingComments('rec-1');
    expect(result).toEqual({
      ok: true,
      value: [
        { guid: 'c1', stepGuid: 'step-1', text: 'plausibel' },
        { guid: 'c3', stepGuid: 'step-2', text: 'zu lang' },
      ],
    });
    expect(server.calls.filter((c) => c.url.includes('/comments'))).toHaveLength(1);
    service.stop();
  });

  it('tells why a comment was refused, and leaves the session error alone', async () => {
    const { service } = setup();
    await service.start();
    expect(await service.addComment('hub-step', 'x')).toEqual({
      ok: false,
      status: 403,
      code: 'no-write-credential',
      message: 'no credential',
    });
    expect(service.error()).toBeNull();
    service.stop();
  });

  it('holds what the session holds: its answers frames, else the answers in its steps', async () => {
    const { server, service } = setup();
    await service.start();
    expect(service.values()).toEqual({});

    // An older server sends no `answers` frame: the human steps say what was answered.
    server.emit('step', step('h1', JSON.stringify({ kind: 'review', data: { selectedRecording: 'rec-1' } }), 'human'));
    server.emit('step', step('h2', JSON.stringify({ selectedNeed: 'n1', needInput: { message: 'Warum?' } }), 'human'));
    await vi.waitFor(() => expect(service.values()).toEqual({ selectedRecording: 'rec-1', selectedNeed: 'n1', message: 'Warum?' }));

    // The frame is the session's own word (it follows undo), and replaces what the steps said.
    server.emit('answers', { values: { selectedRecording: 'rec-2' } });
    await vi.waitFor(() => expect(service.values()).toEqual({ selectedRecording: 'rec-2' }));
    service.stop();
    expect(service.values()).toEqual({});
  });

  it('moves the session by the server route, and tells a refusal from a missing route', async () => {
    const { server, service } = setup(fakeServer({ move: true }));
    await service.start();
    expect(service.moveSupported()).toBeNull();

    expect(await service.moveTo('ask-recording')).toEqual({ ok: true, applied: true });
    expect(await service.moveTo('later')).toEqual({ ok: true, applied: false });
    const sent = server.calls.find((c) => c.url === `${CONTROLLER}/choreo`);
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ choreo: 'ask-recording' });
    expect(service.moveSupported()).toBe(true);

    expect(await service.moveTo('play-recording')).toEqual({
      ok: false,
      unsupported: false,
      status: 409,
      code: 'precondition-open',
      message: 'no recording picked',
    });
    service.stop();
  });

  it('takes a refusal for another pending question as no error, and reads what is asked now', async () => {
    const { server, service } = setup(fakeServer({ stepChanged: true }));
    await service.start();
    const before = server.calls.filter((c) => c.url === `${CONTROLLER}/steps/pending`).length;
    expect(await service.submit({ back: true }, { submissionStep: 'step-9' })).toBe(false);
    expect(service.error()).toBeNull();
    expect(server.calls.filter((c) => c.url === `${CONTROLLER}/steps/pending`).length).toBe(before + 1);
    service.stop();
  });

  it('learns that an older server has no move route', async () => {
    const { service } = setup();
    await service.start();
    const result = await service.moveTo('ask-recording');
    expect(result).toMatchObject({ ok: false, unsupported: true, status: 404 });
    expect(service.moveSupported()).toBe(false);
    service.stop();
  });

  it('names the question an answer is for, when asked to', async () => {
    const { server, service } = setup();
    await service.start();
    await service.submit({ back: true }, { submissionStep: 'step-9' });
    const sent = server.calls.find((c) => c.url === `${CONTROLLER}/submit`);
    expect((sent?.init?.headers as Record<string, string>)['X-Submission-Step']).toBe('step-9');
    service.stop();
  });

  it('cannot speak without a session', async () => {
    const { service } = setup();
    expect(await service.speak('s1')).toEqual({ ok: false, status: 0 });
  });
});
