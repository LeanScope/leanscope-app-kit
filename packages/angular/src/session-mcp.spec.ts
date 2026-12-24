import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LEANSCOPE_FETCH } from './leanscope.config';
import { LeanScopeLaunch } from './leanscope-launch.service';
import { LeanScopeSessionService } from './leanscope-session.service';
import { SessionMcpGateway } from './session-mcp';

const CONTROLLER = 'https://agents.example/api/v1/sessions/tok';

function setup(
  controllerUrl: string | null,
  respond: () => Response = () => Response.json({ servers: [] }),
  launched: string | null = null,
) {
  const urls: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: LeanScopeSessionService, useValue: { session: signal(controllerUrl ? { controllerUrl } : null) } },
      { provide: LeanScopeLaunch, useValue: { sessionUrl: signal(launched) } },
      { provide: LEANSCOPE_FETCH, useValue: async (url: string) => (urls.push(url), respond()) },
    ],
  });
  return { gateway: TestBed.inject(SessionMcpGateway), urls };
}

describe('SessionMcpGateway', () => {
  it('builds the gateway URLs from the session', () => {
    const { gateway } = setup(CONTROLLER);
    expect(gateway.baseUrl()).toBe(`${CONTROLLER}/mcp`);
    expect(gateway.serverUrl('url/abc')).toBe(`${CONTROLLER}/mcp/url%2Fabc`);
  });

  it('lists the servers', async () => {
    const servers = [{ id: 'g1', url: 'https://mcp.example/mcp', source: 'choreo', credential: 'mcp-token' }];
    const { gateway, urls } = setup(CONTROLLER, () => Response.json({ servers }));
    expect(await gateway.listServers()).toEqual(servers);
    expect(urls).toEqual([`${CONTROLLER}/mcp`]);
  });

  it('uses the session the app was opened for until it follows one', () => {
    const { gateway } = setup(null, undefined, CONTROLLER);
    expect(gateway.baseUrl()).toBe(`${CONTROLLER}/mcp`);
  });

  it('needs a session', async () => {
    const { gateway } = setup(null);
    expect(gateway.baseUrl()).toBe('');
    await expect(gateway.listServers()).rejects.toThrow(/No session/);
  });

  it('explains a 404', async () => {
    const { gateway } = setup(CONTROLLER, () => new Response('', { status: 404 }));
    await expect(gateway.listServers()).rejects.toThrow(/unknown or has ended/);
  });
});
