import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  LEANSCOPE_CONFIG,
  LEANSCOPE_FETCH,
  LeanScopeAppsService,
  LeanScopeAuthService,
  type AppSummary,
} from '@leanscope/app-kit-angular';
import { AppsPage } from './apps-page';

describe('AppsPage', () => {
  const app = (guid: string, repositoryId: number, uiBaseUrl?: string): AppSummary => ({
    _guid: guid,
    name: '',
    title: `App ${guid}`,
    repositoryId,
    repositoryName: `Repo ${repositoryId}`,
    ...(uiBaseUrl ? { uiBaseUrl } : {}),
  });
  const HERE = document.baseURI;
  const ELSEWHERE = 'https://apps.example/';

  async function setup(list: () => Promise<AppSummary[]>, inputs: Record<string, unknown> = {}, { signedIn = true, url = '' } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: LEANSCOPE_CONFIG,
          useValue: { agentServerUrl: 'https://agents.example', choreoScenarioGuid: '', repositoryId: '', locale: 'de' },
        },
        { provide: LEANSCOPE_FETCH, useValue: vi.fn() },
        { provide: LeanScopeAuthService, useValue: { signedIn: () => signedIn, email: () => 'anna.berg@example.com' } },
        { provide: LeanScopeAppsService, useValue: { list } },
      ],
    });
    const router = TestBed.inject(Router);
    if (url) await router.navigateByUrl(url);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AppsPage);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const titles = () => [...el.querySelectorAll('.tile .title')].map((t) => t.textContent);
    return { fixture, el, titles, navigate };
  }

  it('shows only the apps that open at this address, by repository', async () => {
    const { el, titles } = await setup(async () => [app('a', 3, HERE), app('b', 7, ELSEWHERE), app('c', 7, HERE), app('d', 7)]);
    expect(titles()).toEqual(['App a', 'App c']);
    expect([...el.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Repo 3', 'Repo 7']);
    expect(el.querySelector('.here')!.textContent).toContain(HERE);
    expect(el.querySelector('.connect')).toBeNull();
  });

  it('waits for the click on an only app, then opens its address with the support mode', async () => {
    const { el, navigate } = await setup(async () => [app('only', 7, HERE)], {}, { url: '/?variant=apps&supportMode=dev' });
    expect(navigate).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('.tile')!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/'], { queryParams: { repo: '7', app: 'only', supportMode: 'dev' } });
  });

  it('shows the busy line only while the apps are read', async () => {
    let answer!: (apps: AppSummary[]) => void;
    const { fixture, el, titles } = await setup(() => new Promise<AppSummary[]>((resolve) => (answer = resolve)));
    expect(el.querySelector('[aria-live] ds-loading-line')).not.toBeNull();
    answer([app('a', 3, HERE)]);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(titles()).toEqual(['App a']);
    });
    expect(el.querySelector('ds-loading-line')).toBeNull();
  });

  it('says how an app gets here when none does, and shows all on request', async () => {
    const { fixture, el, titles } = await setup(async () => [app('b', 7, ELSEWHERE)]);
    expect(el.querySelector('.hint')!.textContent).toContain('uiBaseUrl');
    el.querySelector<HTMLButtonElement>('.show-all')!.click();
    await fixture.whenStable();
    expect(titles()).toEqual(['App b']);
    expect(el.querySelector('.here')).toBeNull();
  });

  it('says so when the user reaches no app at all', async () => {
    const { el } = await setup(async () => []);
    expect(el.querySelector('.hint')!.textContent).toContain('In keinem Ihrer Repositories');
    expect(el.querySelector('.show-all')).toBeNull();
  });

  it('lists the apps of every address with scope all, and opens an only one', async () => {
    const all = await setup(async () => [app('a', 3, HERE), app('b', 7, ELSEWHERE)], { scope: 'all', connectLink: true });
    expect(all.titles()).toEqual(['App a', 'App b']);
    expect(all.el.querySelector('.connect a')!.getAttribute('href')).toBe('/?variant=token');
    TestBed.resetTestingModule();
    const { navigate } = await setup(async () => [app('b', 7, ELSEWHERE)], { scope: 'all' });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/'], { queryParams: { repo: '7', app: 'b' } });
  });

  it('shows a failure, and asks for the login when it ran out', async () => {
    const fail = async () => {
      throw new Error('offline');
    };
    const { el } = await setup(fail);
    expect(el.querySelector('[role=alert]')!.textContent).toContain('offline');
    TestBed.resetTestingModule();
    const { navigate } = await setup(fail, {}, { signedIn: false });
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
  });
});
