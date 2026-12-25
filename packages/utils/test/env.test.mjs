import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// The module takes the project root from the folder it runs in.
const dir = mkdtempSync(join(tmpdir(), 'app-kit-utils-'));
process.chdir(dir);
writeFileSync(
  join(dir, '.env'),
  [
    '# a comment',
    'LEANSCOPE_CHOREO_SCENARIO_GUID="choreo-1"',
    'export LEANSCOPE_REPOSITORY_ID=42 # the repository',
    'APP_BRAND=acme',
    'LEANSCOPE_PERSONAL_TEAM_REPOS_ACCESS_TOKEN=very-secret-token',
    'LEANSCOPE_OPENAI_API_KEY=sk-secret',
    'SOMETHING_ELSE=x',
  ].join('\n'),
);
const { appValues, describeEnv, readAppEnv, readEnvFile } = await import('../lib/env.mjs');

test('reads quoted values, `export` and trailing comments', () => {
  const env = readEnvFile();
  assert.equal(env.LEANSCOPE_CHOREO_SCENARIO_GUID, 'choreo-1');
  assert.equal(env.LEANSCOPE_REPOSITORY_ID, '42');
});

test('only app settings reach the app: no token, no key, no unknown name', () => {
  const values = appValues(readAppEnv());
  assert.deepEqual(values, {
    choreoScenarioGuid: 'choreo-1',
    repositoryId: '42',
    supabaseUrl: '',
    supabaseAnonKey: '',
    agentServerUrl: '',
    app: { name: '', brand: 'acme', demo: '' },
  });
  const bundle = JSON.stringify(values);
  assert.ok(!bundle.includes('secret'));
  assert.ok(!bundle.includes('SOMETHING_ELSE'));
});

test('the listing names what is set and never shows a value', () => {
  const line = describeEnv(readEnvFile());
  assert.match(line, /LEANSCOPE_PERSONAL_TEAM_REPOS_ACCESS_TOKEN/);
  assert.match(line, /APP_BRAND/);
  for (const value of ['very-secret-token', 'sk-secret', 'choreo-1', 'acme']) assert.ok(!line.includes(value));
});

test('a build server\'s environment variables win over .env, for app settings only', () => {
  process.env.APP_BRAND = 'from-server';
  process.env.LEANSCOPE_OPENAI_API_KEY = 'from-server';
  try {
    const env = readAppEnv();
    assert.equal(env.APP_BRAND, 'from-server');
    assert.equal(env.LEANSCOPE_OPENAI_API_KEY, 'sk-secret');
  } finally {
    delete process.env.APP_BRAND;
    delete process.env.LEANSCOPE_OPENAI_API_KEY;
  }
});
