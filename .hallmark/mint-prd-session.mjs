// Mints a session cookie for the staging/prd deployment using the deployment's own
// AUTH0_SECRET (doppler prd config), for read-only redesign verification.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const secret = process.env.AUTH0_SECRET;
if (!secret) { console.error('AUTH0_SECRET missing'); process.exit(1); }
const req = createRequire(join(resolve(process.cwd(), 'apps/web'), 'noop.js'));
const { generateSessionCookie } = await import(pathToFileURL(req.resolve('@auth0/nextjs-auth0/testing')).href);
const cookie = await generateSessionCookie({
  user: {
    sub: 'google-oauth2|101197082777619041667',
    email: 'yarlmoment@gmail.com',
    name: 'Paul Y',
    email_verified: true,
  },
}, { secret });
writeFileSync('.hallmark/prd-session-cookie.txt', cookie);
console.log('minted len:', cookie.length);
