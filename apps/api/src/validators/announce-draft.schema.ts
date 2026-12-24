/**
 * Announce Draft Output Schema — the analyst-touch announce email artifact.
 *
 * Spec: docs/LocalBiz/PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC.md §5.4 —
 * converts SeedAnnounceService's compute-on-read announce draft into the
 * standard render→execute/import lane. Imports land in mkt_audits_list with
 * platform='announce_draft' (auditPlatform in OUTPUT_SCHEMA_REGISTRY); the
 * compose read prefers the latest artifact row and falls back to
 * SeedAnnounceService.getAnnounceEmailDraft (mint:false — token minting
 * stays in the service; the analyst writes copy, not tokens).
 *
 * Lanes: bronze only (F3) — this draft is business-facing. Weakness keys
 * never reach it: the prompt renders prospect_origin with lanes:'bronze',
 * the leads block's weakness section is suppressed, and `provenance_refs`
 * is enum-validated against bronze catalog reason_keys only.
 */

import { z } from 'zod';

export const ANNOUNCE_DRAFT_SCHEMA_NAME = 'announce_draft' as const;

/**
 * The bronze reason catalog, mirrored from mkt_bronze_reason_catalog
 * (migration 291 seed + out-of-band catalog-service additions at
 * revisions 2–8 + migration 363 at revision 9). The catalog is
 * additive-only (BRONZE_STANDARD_SPEC §3.4/§3.5.6) — when a migration or
 * BronzeReasonCatalogService.addReason lands a key, extend this list.
 * Schema-level enum: provenance_refs may cite catalog reason_keys only —
 * never weakness keys or improvised model keys (discovery-verdict.ts
 * BRONZE_REASON_ALIASES documents the improvised-key phenomenon this
 * guards against; three aliased keys — aggregator_shadow_presence_only,
 * community_directory_only_presence, permit_or_trade_manifest_trace_only —
 * have since joined the catalog itself and are listed here).
 */
export const BRONZE_REASON_KEYS = [
  // revision 1 — migration 291 seed
  'misaligned_platform_category',
  'no_category_token_in_name',
  'trade_manifest_only',
  'no_mainstream_profile',
  'hosted_storefront_only',
  'alternate_identity',
  'corridor_absent_from_guides',
  'wholesale_or_hybrid_role',
  'community_only_no_reviews',
  'non_english_signage_only',
  'absent_from_platform',
  'unclaimed_profile',
  'stale_or_missing_hours',
  'no_website_or_contact',
  'zero_or_floor_reviews',
  'thin_photo_surface',
  'low_rating_floor',
  // revisions 2–8 — BronzeReasonCatalogService.addReason (out-of-band)
  'aggregator_shadow_presence_only',
  'permit_or_trade_manifest_trace_only',
  'stall_tenancy_inside_an_ethnic_marketplace_mall',
  'fractional_unit_address_breaks_nap_consolidation',
  'community_directory_only_presence',
  'rename_residue_splits_the_discovery_trace',
  'unofficial_third_party_site_shadows_the_business',
  // revision 9 — migration 363
  'intersection_only_address',
  'premises_relocation_splits_the_trace',
] as const;

export type BronzeReasonKey = (typeof BRONZE_REASON_KEYS)[number];

const BRONZE_REASON_KEY_SET: ReadonlySet<string> = new Set(BRONZE_REASON_KEYS);

export function isBronzeReasonKey(s: string): s is BronzeReasonKey {
  return BRONZE_REASON_KEY_SET.has(s);
}

export const announceDraftSchema = z
  .object({
    subject: z.string().min(1),
    body: z.string().min(1),
    provenance_refs: z
      .array(z.string().refine(isBronzeReasonKey, {
        message:
          'provenance_refs entries must be bronze catalog reason_keys ' +
          '(mkt_bronze_reason_catalog) — weakness keys are not permitted on ' +
          'this business-facing artifact',
      }))
      .default([]),
  })
  .passthrough();

export type AnnounceDraftOutput = z.infer<typeof announceDraftSchema>;

export const ANNOUNCE_DRAFT_PROMPT_SUFFIX = `

OUTPUT FORMAT — Return ONLY valid JSON matching this schema (no markdown fences, no commentary):

{
  "subject": "<email subject line — merchant voice>",
  "body": "<full email body — merchant voice, the owner reads this verbatim>",
  "provenance_refs": ["<bronze catalog reason_key the copy leaned on>"]
}

subject and body are business-facing — plain words, second person, no internal or technical vocabulary, no weakness claims. provenance_refs may cite bronze catalog reason_keys only.
`;
