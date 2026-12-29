import { opensAt } from './leanscope-apps.service';

describe('opensAt', () => {
  const HERE = 'http://localhost:4201/';

  it.each(['http://localhost:4201/', 'http://localhost:4201', 'http://localhost:4201/?x=1#top'])('knows %s as this address', (uiBaseUrl) => {
    expect(opensAt({ uiBaseUrl }, HERE)).toBe(true);
  });

  it.each([
    'http://localhost:4202/',
    'https://localhost:4201/',
    'http://localhost:4201/other/',
    'https://apps.example/',
    'none',
    '',
    null,
    undefined,
  ])('knows %s as another one, or none', (uiBaseUrl) => {
    expect(opensAt({ uiBaseUrl }, HERE)).toBe(false);
  });

  it('tells apps under one domain apart by their path', () => {
    expect(opensAt({ uiBaseUrl: 'https://apps.example/one' }, 'https://apps.example/one/')).toBe(true);
    expect(opensAt({ uiBaseUrl: 'https://apps.example/two' }, 'https://apps.example/one/')).toBe(false);
  });
});
