import { prisma } from "../src/prisma";
import DirectoryPresenceSeedService from "../src/services/DirectoryPresenceSeedService";

/**
 * Kloudz Livonia (dps-GGML-0qfoyqlx) — refresh the claim token.
 *
 * Same refresh as the East Lansing leg: the grouped invite reused the
 * pre-volunteered token TGKAP9 (bound, but verification_required=true →
 * OTP gate). §7.2 mints relaxed-verification tokens for volunteered
 * members — re-mint so both locations share the same direct-claim flow.
 * /qe/TGKAP9 resolves seed-scoped to the newest live token.
 *
 * Usage:
 *   cd apps/api && doppler run --config prd -- npx tsx scripts/kloudz-remint-livonia-token.ts
 */

const ctx = {
  actorType: "user",
  actorId: "uid-li9gr",
  ip: null,
  userAgent: "ops-script/kloudz-remint-livonia-token",
} as any;

async function main() {
  const mint = await DirectoryPresenceSeedService.inviteSeed("dps-GGML-0qfoyqlx", 90, ctx);
  console.log("minted:", mint);

  const resolved = await DirectoryPresenceSeedService.resolveClaimShortCode("TGKAP9");
  console.log("TGKAP9 resolves to:", resolved?.token, "(expected:", mint.token + ")");
  if (resolved?.token !== mint.token) {
    throw new Error("short code did not resolve to the fresh token");
  }
}

main()
  .catch((err) => {
    console.error("FAILED:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
