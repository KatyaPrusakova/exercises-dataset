#!/usr/bin/env node
// When called by `vercel dev` as an initial build step: just build and exit.
// When called directly by the user (npm run dev): build, then start vercel dev.
const { execSync, spawn } = require('node:child_process');

execSync('node scripts/build-api-data.mjs', { stdio: 'inherit' });

// VERCEL_ENV is set to 'development' when we're inside `vercel dev`
if (process.env.VERCEL_ENV) {
  process.exit(0);
}

// Started directly by the user — launch vercel dev
const child = spawn('vercel', ['dev', '--yes'], { stdio: 'inherit', shell: false });
child.on('exit', code => process.exit(code ?? 0));
