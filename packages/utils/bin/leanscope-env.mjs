#!/usr/bin/env node
// Lists which names of `.env` are set (never a value). `--claude` stores the coding agent's
// secrets in the Agent Kit plugin's settings in Claude Code. See ../lib/env.mjs.
import { envCommand } from '../lib/env.mjs';

process.exit(envCommand());
