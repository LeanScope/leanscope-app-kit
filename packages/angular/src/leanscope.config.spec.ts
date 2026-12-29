import { missingConfig, missingSessionConfig, type LeanScopeConfig } from './leanscope.config';

const ready: LeanScopeConfig = {
  agentServerUrl: 'https://agents.example',
  choreoScenarioGuid: '',
  repositoryId: '',
  supabaseUrl: 'https://login.example',
  supabaseAnonKey: 'anon',
};

describe('missingConfig', () => {
  it('asks for the agent server and the login only: the session names repository and choreo', () => {
    expect(missingConfig(ready)).toEqual([]);
    expect(missingConfig({ ...ready, supabaseUrl: '', supabaseAnonKey: ' ' })).toEqual([
      'LEANSCOPE_SUPABASE_URL in .env',
      'LEANSCOPE_SUPABASE_ANON_KEY in .env',
    ]);
  });

  it('a session the app starts by itself needs choreo and repository too', () => {
    expect(missingSessionConfig(ready)).toEqual([
      'LEANSCOPE_CHOREO_SCENARIO_GUID in .env',
      'LEANSCOPE_REPOSITORY_ID in .env',
    ]);
    expect(missingSessionConfig({ ...ready, choreoScenarioGuid: 'c', repositoryId: '7' })).toEqual([]);
  });
});
