import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(new URL('../bin/leanscope-ng.mjs', import.meta.url));

test('build copies the finished app to dist/site and adds nothing for a host', () => {
  const app = mkdtempSync(join(tmpdir(), 'app-kit-build-'));
  const bin = join(app, 'node_modules', '@angular', 'cli', 'bin');
  const site = join(app, 'dist', 'site');
  mkdirSync(bin, { recursive: true });
  mkdirSync(site, { recursive: true });
  writeFileSync(join(site, 'old.js'), 'from the build before');
  writeFileSync(join(app, 'angular.json'), JSON.stringify({ projects: { shop: {} } }));
  // Stands in for the Angular CLI: writes the build output and the arguments it was given.
  writeFileSync(join(bin, 'package.json'), '{"type":"commonjs"}');
  writeFileSync(
    join(bin, 'ng.js'),
    `const fs = require('node:fs');
fs.mkdirSync('dist/shop/browser/media', { recursive: true });
fs.writeFileSync('dist/shop/browser/index.html', '<html></html>');
fs.writeFileSync('dist/shop/browser/media/a.svg', '<svg/>');
fs.writeFileSync('args.json', JSON.stringify(process.argv.slice(2)));`,
  );

  const run = spawnSync(process.execPath, [command, 'build', '--base-href', '/shop/'], {
    cwd: app,
    encoding: 'utf8',
    env: { ...process.env, APP_BASE_PATH: 'ignored' },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readdirSync(site, { recursive: true }).sort(), ['index.html', 'media', join('media', 'a.svg')]);
  const args = JSON.parse(readFileSync(join(app, 'args.json'), 'utf8'));
  assert.deepEqual(args.slice(0, 3), ['build', '--base-href', '/shop/']);
  assert.ok(!args.join(' ').includes('ignored'));
});
