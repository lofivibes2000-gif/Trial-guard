#!/usr/bin/env node
// Copies the SQL migrations next to the compiled output so the built package
// can run migrations without the repository layout.
import { cp, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const from = resolve(root, 'migrations');
const to = resolve(root, 'dist', 'migrations');

await mkdir(to, { recursive: true });
await cp(from, to, { recursive: true });
console.log(`copied migrations → ${to}`);
