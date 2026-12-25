# @leanscope/app-kit-utils

The build scripts of an app on the LeanScope App Kit, as commands. They have no dependency on a UI
framework's code, only `leanscope-ng` runs the Angular CLI of the app it is used in.

| Command | What it does |
|---|---|
| `leanscope-ng serve\|build\|test …` | Runs the Angular CLI on a Node.js version it supports. For `serve` and `build` it passes the app settings from `.env` (or the environment) to Angular as the build-time constant `LEANSCOPE_ENV`; `build` lays the result out in `dist/site` (at `/`, or under `/<APP_BASE_PATH>/`). `--demo <name>` lays `demos/<name>/.env` over `.env`. |
| `leanscope-env` | Lists which names of `.env` are set. Never prints a value. `--claude` stores the coding agent's secrets in the Agent Kit plugin's settings in Claude Code. |
| `leanscope-check-brand [folders]` | Fails when component code (default `src/app/features`) holds a raw colour or font instead of a design token. |
| `leanscope-check-token` | Asks LeanScope whether the token in `.env` is accepted, and for which repository. Never prints the token. |
| `leanscope-update-plugin` | Pulls the newest LeanScope Agent Kit plugin into every coding agent that has it. |

Every command works on the folder it is run in: use them from npm scripts.

```json
{
  "scripts": {
    "start": "leanscope-ng serve --open",
    "build": "leanscope-ng build",
    "test": "leanscope-check-brand && leanscope-ng test",
    "connect:claude": "leanscope-env --claude",
    "check:token": "leanscope-check-token",
    "update:plugin": "leanscope-update-plugin"
  }
}
```

## Settings and secrets

`.env` in the app's folder holds two kinds of values, and they never mix:

- **App settings** end up in the browser bundle and are not secrets: `LEANSCOPE_CHOREO_SCENARIO_GUID`,
  `LEANSCOPE_REPOSITORY_ID`, `LEANSCOPE_SUPABASE_URL`, `LEANSCOPE_SUPABASE_ANON_KEY`,
  `LEANSCOPE_AGENT_SERVER_URL`, `APP_NAME`, `APP_BASE_PATH`, `APP_DEMO`, `APP_BRAND`. Only these
  names reach the app. A new one is a change to this package (`APP_SETTINGS` in `lib/env.mjs`),
  and it also goes into `SECRETS_SCAN_OMIT_KEYS` of an app's `netlify.toml`.
- **Secrets for the coding agent** (the LeanScope token, LLM keys) never reach the app.
  `leanscope-env --claude` hands them to the Agent Kit plugin.

An app's own script can read the settings: `import { readAppEnv } from '@leanscope/app-kit-utils/env'`.

## Install

Until the package is on npm, from the file of a GitHub release:

```sh
npm install -D https://github.com/LeanScope/leanscope-app-kit/releases/download/v1.0.0-rc.4/leanscope-app-kit-utils-1.0.0-rc.4.tgz
```
