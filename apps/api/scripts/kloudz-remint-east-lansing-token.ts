import { prisma } from "../src/prisma";
import DirectoryPresenceSeedService from "../src/services/DirectoryPresenceSeedService";

/**
 * Kloudz East Lansing (dps-Z5PK-d0r9l67r) — refresh the claim token.
 *
 * The grouped invite reused the seed's existing live token T6AJWC, which
 * was minted BEFORE owner_email landed — unbound + operator_approval_required,
 * i.e. the emailed link would drop the owner on "Claim Submitted for
 * Review" instead of the volunteered-group relaxed claim. Now that
 * owner_email is stamped, inviteSeed mints the bound relaxed token the
 * group qualifies for; resolveClaimShortCode resolves the emailed short
 * code seed-scoped to the newest live token, so /qe/T6AJWC upgrades in
 * place — no second email needed.
 *
 * Usage:
 *   cd apps/api && doppler run --config prd -- npx tsx scripts/kloudz-remint-east-lansing-token.ts
 */

const ctx = {
  actorType: "user",
  actorId: "uid-li9gr",
  ip: null,
  userAgent: "ops-script/kloudz-remint-east-lansing-token",
} as any;

async function main() {
  const mint = await DirectoryPresenceSeedService.inviteSeed("dps-Z5PK-d0r9l67r", 90, ctx);
  console.log("minted:", mint);

  // Sanity: the emailed short code must now resolve to the fresh token.
  const resolved = await DirectoryPresenceSeedService.resolveClaimShortCode("T6AJWC");
  console.log("T6AJWC resolves to:", resolved?.token, "(expected:", mint.token + ")");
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
