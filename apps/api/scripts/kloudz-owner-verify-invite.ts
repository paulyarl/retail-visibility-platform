import { prisma } from "../src/prisma";
import DirectoryPresenceSeedService from "../src/services/DirectoryPresenceSeedService";
import { computeAndStoreSeedFidelity } from "../src/services/seed-fidelity";

/**
 * Kloudz Smoke Shop (Blaze Core LLC) — owner email 2026-12-27.
 *
 * The owner replied to the claim invite asking to manage BOTH locations
 * (East Lansing 420 Albert Ave + Livonia 14932 Middlebelt Rd) from the
 * shop email, reported a 404 invite (dup-resolve revoked the suppressed
 * dps-6S96 token) and a "Listing Under Review" gate on Livonia
 * (seed_fidelity 'misaligned' — stale phone on the listing).
 *
 * This script is the §7.2 volunteered-group path executed service-side:
 *   1. resolveVerification on each seed — owner-attested NAP corrections
 *      (writes listing + provenance + nap_verified stamps + fidelity
 *      recompute + outreach touch), owner contact lands on dps.owner_*
 *      which qualifies the chain group as volunteered.
 *   2. Explicit fidelity recompute + print (verify the gate cleared).
 *   3. inviteSeedGroupAware — mints relaxed-verification tokens for both
 *      members and sends ONE grouped claim email to the shared bound_email.
 *
 * Usage:
 *   cd apps/api && doppler run --config prd -- npx tsx scripts/kloudz-owner-verify-invite.ts
 */

const EAST_LANSING = "dps-Z5PK-d0r9l67r";
const LIVONIA = "dps-GGML-0qfoyqlx";

const ctx = {
  actorType: "user",
  actorId: "uid-li9gr",
  ip: null,
  userAgent: "ops-script/kloudz-owner-verify-invite",
} as any;

async function main() {
  console.log("— East Lansing verification (name fix + owner contact) —");
  await DirectoryPresenceSeedService.resolveVerification(EAST_LANSING, {
    outcome: "operational",
    channel: "email",
    verifiedName: "Kloudz Smoke Shop",
    verifiedPhone: "(517) 708-0200",
    verifiedAddress: "420 Albert Ave",
    verifiedCity: "East Lansing",
    verifiedState: "MI",
    verifiedWebsite: "https://smokysupplies.com/pages/east-lansing",
    verifiedDirectoryProfiles: [
      { platform: "official_site", url: "https://smokysupplies.com/pages/east-lansing" },
    ],
    verifiedOwnerName: "Blaze Core LLC",
    verifiedOwnerEmail: "smokysupplies@gmail.com",
    callNotes:
      "Owner email 2026-12-27: storefront name is Kloudz Smoke Shop (listing carried the " +
      "'(Smoky Supplies)' suffix); (517) 708-0200 and current hours confirmed; official " +
      "store page smokysupplies.com/pages/east-lansing.",
    reason: "Owner reply to claim invite — NAP confirmation + name correction",
  });
  console.log("  ok");

  console.log("— Livonia verification (phone fix + owner contact) —");
  await DirectoryPresenceSeedService.resolveVerification(LIVONIA, {
    outcome: "operational",
    channel: "email",
    verifiedName: "Kloudz Smoke Shop",
    verifiedPhone: "(734) 278-8606",
    verifiedAddress: "14932 Middlebelt Rd",
    verifiedCity: "Livonia",
    verifiedState: "MI",
    verifiedWebsite: "https://smokysupplies.com/pages/livonia",
    verifiedDirectoryProfiles: [
      { platform: "official_site", url: "https://smokysupplies.com/pages/livonia" },
    ],
    verifiedOwnerName: "Blaze Core LLC",
    verifiedOwnerEmail: "smokysupplies@gmail.com",
    callNotes:
      "Owner email 2026-12-27: correct number is (734) 278-8606 (listing carried the old " +
      "(313) 614-0622); closes midnight Thu–Sat and 10 PM Sun–Wed, opens 10 AM daily; " +
      "official store page smokysupplies.com/pages/livonia.",
    reason: "Owner reply to claim invite — NAP correction (phone)",
  });
  console.log("  ok");

  console.log("— Fidelity recompute —");
  for (const id of [EAST_LANSING, LIVONIA]) {
    const verdict = await computeAndStoreSeedFidelity(id);
    console.log(`  ${id}: ${verdict}`);
  }

  console.log("— Grouped invite —");
  const grouped = await DirectoryPresenceSeedService.inviteSeedGroupAware(EAST_LANSING, 90, ctx);
  console.log(JSON.stringify(grouped, null, 2));
}

main()
  .catch((err) => {
    console.error("FAILED:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
