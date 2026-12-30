#!/usr/bin/env node
/**
 * Backfill: geocode published/invited seed listings that have no lat/lng.
 *
 * The write paths (createSeed/updateFields/publishSeed) now geocode on
 * address write, but seeds pushed before that hook exist stay map-invisible.
 * This runs the same geocode over the existing pool — one pass, idempotent
 * (only fills NULL coords, never stomps operator-set values).
 *
 * Geocoders: Google when a server-usable key exists (the NEXT_PUBLIC key is
 * referrer-restricted — REQUEST_DENIED server-side), else Nominatim at the
 * usage-policy pace of ~1 req/s.
 *
 * Usage:
 *   doppler run --config <local|prd> -- node scripts/geocode-unpinned-seeds.cjs [--dry-run]
 */
const { Client } = require('pg');
const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const googleKey = process.env.GOOGLE_MAPS_API_KEY; // server key only — NEXT_PUBLIC is referrer-restricted
const dryRun = process.argv.includes('--dry-run');

async function geocodeGoogle(address) {
  if (!googleKey) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${googleKey}`;
  const data = await (await fetch(url)).json();
  const loc = data.results?.[0]?.geometry?.location;
  return data.status === 'OK' && loc ? loc : null;
}

// Nominatim usage policy: max ~1 req/s. Enforce per-request (pass 2 makes two
// calls per row) and cool down when it serves the XML block page.
let lastNominatimAt = 0;
async function geocodeNominatim(address) {
  const wait = Math.max(0, 1200 - (Date.now() - lastNominatimAt));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastNominatimAt = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'retail-visibility-platform seed-geocode-backfill' },
  });
  const body = await res.text();
  if (!res.ok || body.trimStart().startsWith('<')) {
    // Blocked/throttled — cool down hard, then one retry.
    await new Promise((r) => setTimeout(r, 30000));
    lastNominatimAt = Date.now();
    const retry = await fetch(url, {
      headers: { 'User-Agent': 'retail-visibility-platform seed-geocode-backfill' },
    });
    const retryBody = await retry.text();
    if (!retry.ok || retryBody.trimStart().startsWith('<')) return null;
    const data = JSON.parse(retryBody);
    const hit = data?.[0];
    if (!hit) return null;
    const lat = parseFloat(hit.lat);
    const lng = parseFloat(hit.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }
  const data = JSON.parse(body);
  const hit = data?.[0];
  if (!hit) return null;
  const lat = parseFloat(hit.lat);
  const lng = parseFloat(hit.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

async function main() {
  // pg-connection-string parses ssl* URL params into ssl settings that
  // OVERRIDE the `ssl` option below — strip them (same as apply-sql-file.cjs).
  const SSL_PARAMS = /^(sslmode|sslcert|sslkey|sslrootcert|sslcrl|sslcompression|uselibpqcompat)=/;
  const [base, ...qs] = (dbUrl || '').split('?');
  const cleanUrl = qs.length
    ? `${base}?${qs.join('?').split('&').filter((p) => p && !SSL_PARAMS.test(p)).join('&')}`.replace(/\?$/, '')
    : base;
  const client = new Client({
    connectionString: cleanUrl,
    ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
  });
  await client.connect();

  const { rows } = await client.query(`
    SELECT dll.id, dll.business_name, dll.address, dll.city, dll.state, dll.zip_code
    FROM directory_presence_seeds dps
    JOIN directory_listings_list dll ON dll.id = dps.listing_id
    WHERE dps.status IN ('published','invited')
      AND dll.is_published = true
      AND (dll.latitude IS NULL OR dll.longitude IS NULL)
    ORDER BY dll.city, dll.business_name
  `);
  const engine = googleKey ? 'google' : 'nominatim';
  console.log(`${rows.length} seed listings missing coordinates — geocoder: ${engine}${dryRun ? ' (dry run)' : ''}`);

  let ok = 0, skipped = 0, failed = 0;
  for (const row of rows) {
    if (!row.zip_code && !(row.city && row.state)) {
      console.log(`  SKIP ${row.business_name} — no zip/city+state`);
      skipped++;
      continue;
    }
    const address = [
      /^address not available$/i.test(row.address || '') ? null : row.address,
      row.city, row.state, row.zip_code, 'USA',
    ].filter(Boolean).join(', ');
    try {
      // Pass 2 on miss: POI name search — Nominatim/Google resolve many
      // storefronts by name that the strict street syntax misses.
      const nameQuery = [row.business_name, row.city, row.state, 'USA'].filter(Boolean).join(', ');
      const loc = (await geocodeGoogle(address))
        || (await geocodeNominatim(address))
        || (await geocodeNominatim(nameQuery));
      if (!loc) {
        console.log(`  MISS ${row.business_name} (${row.city}, ${row.state})`);
        failed++;
        continue;
      }
      if (!dryRun) {
        await client.query(
          `UPDATE directory_listings_list
           SET latitude = $1, longitude = $2, updated_at = now()
           WHERE id = $3 AND (latitude IS NULL OR longitude IS NULL)`,
          [loc.lat, loc.lng, row.id],
        );
      }
      console.log(`  OK   ${row.business_name} (${row.city}, ${row.state}) -> ${loc.lat},${loc.lng}`);
      ok++;
    } catch (err) {
      console.log(`  ERR  ${row.business_name} — ${err.message}`);
      failed++;
    }
  }
  console.log(`done: ${ok} geocoded, ${skipped} skipped, ${failed} failed`);
  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
