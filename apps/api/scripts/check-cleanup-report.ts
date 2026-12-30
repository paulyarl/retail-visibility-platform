import cleanupService from '../src/services/DirectorySeedCleanupService';

async function main() {
  const report = await cleanupService.getCleanupReport();
  console.log('batches:', report.batches.length);
  console.log('totalSeeds:', report.completeness.totalSeeds);
  console.log('thin:', report.completeness.thinSeeds.length);
  console.log('orphans:', report.orphanSeedTenants.length);
  console.log('sample batches:', report.batches.slice(0, 5).map((b) => b.seedBatch));
}

main().catch((e) => {
  console.error('FAILED:', e);
  process.exit(1);
});
