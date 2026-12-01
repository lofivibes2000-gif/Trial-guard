#!/usr/bin/env node
/**
 * Runs the API and the web app together for local development.
 *   npm run dev
 */
import { spawn } from 'node:child_process';

const targets = [
  { name: 'api', args: ['run', 'dev', '-w', '@trialguard/api'] },
  { name: 'web', args: ['run', 'dev', '-w', '@trialguard/web'] },
];

const children = targets.map((target) => {
  const child = spawn('npm', target.args, { stdio: 'inherit', env: process.env });
  child.on('exit', (code) => {
    console.log(`[dev] ${target.name} exited with code ${code}`);
    shutdown();
  });
  return child;
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
