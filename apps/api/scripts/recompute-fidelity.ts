import { computeAndStoreSeedFidelity } from '../src/services/seed-fidelity';

const seedId = process.argv[2];
computeAndStoreSeedFidelity(seedId)
  .then((v) => { console.log(JSON.stringify({ seedId, verdict: v })); process.exit(0); })
  .catch((e) => { console.error(e); process.exit(1); });
