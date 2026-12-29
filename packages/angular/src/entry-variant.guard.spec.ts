import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { entryVariantOf } from './app-address';
import { entryVariantGuard } from './entry-variant.guard';

@Component({ template: 'connect' })
class Connect {}
@Component({ template: 'start' })
class Start {}

describe('entryVariantOf', () => {
  it('knows token, login and apps, and nothing else', () => {
    expect(entryVariantOf('?repo=7&variant=token')).toBe('token');
    expect(entryVariantOf('?variant=login')).toBe('login');
    expect(entryVariantOf('?variant=apps')).toBe('apps');
    expect(entryVariantOf('?variant=report')).toBeNull();
    expect(entryVariantOf('?variant=')).toBeNull();
    expect(entryVariantOf('')).toBeNull();
  });
});

describe('entryVariantGuard', () => {
  it('shows the variant’s screen on the start page’s own address, and leaves it again', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: '',
            pathMatch: 'full',
            canMatch: [entryVariantGuard('token')],
            component: Connect,
          },
          { path: '', pathMatch: 'full', component: Start },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    const shown = async (url: string) => {
      await harness.navigateByUrl(url);
      return harness.routeNativeElement?.textContent;
    };
    expect(await shown('/')).toBe('start');
    expect(await shown('/?repo=7&app=x&variant=token#top')).toBe('connect');
    expect(await shown('/?repo=7&app=x')).toBe('start');
    expect(await shown('/?variant=login')).toBe('start');
    expect(await shown('/?variant=report')).toBe('start');
  });
});
