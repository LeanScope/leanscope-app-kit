#!/usr/bin/env node
// Pulls the newest LeanScope Agent Kit plugin into every coding agent that has it.
// See ../lib/update-plugin.mjs.
import { updatePlugin } from '../lib/update-plugin.mjs';

process.exit(updatePlugin());
