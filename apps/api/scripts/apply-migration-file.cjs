// Apply a database/migrations/*.sql file to the env DATABASE_URL points at.
// usage: doppler run --config <env> -- node scripts/apply-migration-file.cjs ../../database/migrations/NNN_name.sql
const fs = require('fs');
const { Client } = require('pg');

const file = process.argv[2];
if (!file) throw new Error('usage: apply-migration-file.cjs <path-to-sql>');
const sql = fs.readFileSync(file, 'utf8');

const SSL_PARAMS = /[?&](sslmode|sslcert|sslkey|sslrootcert|ssl)=?[^&]*/g;
const cleanUrl = (process.env.DATABASE_URL || '').replace(SSL_PARAMS, '');
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});

(async () => {
  await client.connect();
  try {
    await client.query(sql);
    console.log(`applied ${file}`);
  } finally {
    await client.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
