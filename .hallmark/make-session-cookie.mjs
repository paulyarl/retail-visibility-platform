#!/usr/bin/env node
// Mints a local Auth0 __session cookie for redesign verification captures.
// Uses the SDK's own testing helper (@auth0/nextjs-auth0/testing) with the
// same AUTH0_SECRET the dev server uses (run under `doppler run --config local`).
// Cookie is valid for 1 hour. Local verification tooling only.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const secret = process.env.AUTH0_SECRET;
if (!secret) { console.error('AUTH0_SECRET missing — run under doppler'); process.exit(1); }

const webRoot = resolve(process.cwd(), 'apps/web');
const req = createRequire(join(webRoot, 'noop.js'));
const modPath = req.resolve('@auth0/nextjs-auth0/testing');
const { generateSessionCookie } = await import(pathToFileURL(modPath).href);

const email = process.env.SESSION_EMAIL || 'owner@demo.local';
const cookie = await generateSessionCookie({
  user: {
    sub: process.env.SESSION_SUB || 'auth0|demo-local-verify',
    email,
    name: 'Demo Owner',
    given_name: 'Demo',
    family_name: 'Owner',
    email_verified: true,
  },
}, { secret });

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(repoRoot, '.hallmark', 'session-cookie.txt'), cookie);
console.log('cookie-len:', cookie.length);
