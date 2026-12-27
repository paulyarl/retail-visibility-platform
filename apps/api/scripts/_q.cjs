const { Client } = require('pg');
const SSL_PARAMS = /[?&](sslmode|sslcert|sslkey|sslrootcert|ssl)=?[^&]*/g;
const cleanUrl = (process.env.DATABASE_URL || '').replace(SSL_PARAMS, '');
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});
(async () => {
  await client.connect();
  const r = await client.query(process.argv[2]);
  console.log(JSON.stringify(r.rows, null, 1));
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
