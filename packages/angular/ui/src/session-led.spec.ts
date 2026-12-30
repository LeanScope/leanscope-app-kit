import * as QRCode from 'qrcode';
import { qrLibraryOf } from './session-led';

describe('qrLibraryOf', () => {
  const library = { toString: QRCode.toString };

  it('finds the library whether the bundler names its exports or puts them on `default` only', async () => {
    for (const module of [library, { default: library }]) {
      expect(await qrLibraryOf(module).toString('https://example.com', { type: 'svg' })).toContain('<svg');
    }
  });

  it('finds it in what `import()` gives here', async () => {
    expect(await qrLibraryOf(await import('qrcode')).toString('https://example.com', { type: 'svg' })).toContain('<svg');
  });
});
