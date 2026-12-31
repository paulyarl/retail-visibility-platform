/**
 * Write-behind adapters for registry-driven intake submission.
 *
 * Each adapter is a whitelisted function that writes a specific field from
 * the evidence payload to its domain table(s). Adapters are tenant-aware:
 * if no tenant is linked to the campaign, the adapter falls back to
 * payload-only + logger.warn (the evidence_payload on the intake row is
 * always the system of record at intake time).
 *
 * Adding a new write target is the ONLY code change a novel write target
 * ever requires — new intake kinds become definition rows, new write
 * targets become adapter functions (plan §7.5).
 *
 * Intake Portal Generalization Sprint 1.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { isStubBusinessAnalysisAudit } from '../../lib/marketing-audits';
import type { RequestCtx } from '../../context';

// ====================
// TYPES
// ====================

export interface AdapterContext {
  intakeId: string;
  campaignId: string;
  tenantId: string | null;
  ctx?: RequestCtx;
}

export type WriteBehindAdapter = (
  value: any,
  adapterCtx: AdapterContext,
  config?: Record<string, any>,
) => Promise<void>;

// ====================
// ADAPTER REGISTRY
// ====================

const adapters: Record<string, WriteBehindAdapter> = {
  // ─── payload_only (explicit no-op) ────────────────────────────────
  payload_only: async () => {
    // No-op — evidence_payload is the system of record
  },

  // ─── business_hours_write ─────────────────────────────────────────
  // Writes confirmed_hours → business_hours_list.periods +
  // business_hours_special_list (tenant-linked only)
  business_hours_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) {
      logger.warn('business_hours_write: no tenant linked — payload only', adapterCtx.ctx, {
        intakeId: adapterCtx.intakeId,
        campaignId: adapterCtx.campaignId,
      });
      return;
    }

    if (!value || typeof value !== 'object') return;

    try {
      // Convert hours grid to periods array
      const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
      const periods: Array<{ day: string; open: string | null; close: string | null; closed: boolean }> = [];

      for (const day of days) {
        const dayHours = value[day];
        if (!dayHours) {
          periods.push({ day, open: null, close: null, closed: true });
          continue;
        }
        periods.push({
          day,
          open: dayHours.open || null,
          close: dayHours.close || null,
          closed: dayHours.closed ?? false,
        });
      }

      await prisma.business_hours_list.upsert({
        where: { tenant_id: adapterCtx.tenantId },
        create: {
          id: `bhl-${adapterCtx.tenantId}`,
          tenant_id: adapterCtx.tenantId,
          periods: periods as any,
          updated_at: new Date(),
        },
        update: {
          periods: periods as any,
          updated_at: new Date(),
        },
      });

      // Write special hours if provided
      if (Array.isArray(value.special_hours)) {
        for (const special of value.special_hours) {
          if (!special.date) continue;
          const date = new Date(special.date);
          if (isNaN(date.getTime())) continue;

          await prisma.business_hours_special_list.upsert({
            where: {
              // Migration 443 widened the unique to (tenant_id, date,
              // period_index); this adapter writes the single-period row.
              tenant_id_date_period_index: {
                tenant_id: adapterCtx.tenantId,
                date,
                period_index: 0,
              },
            },
            create: {
              id: `bhsl-${adapterCtx.tenantId}-${special.date}`,
              tenant_id: adapterCtx.tenantId,
              date,
              isClosed: special.closed ?? false,
              open: special.hours || null,
              close: null,
              note: special.hours || null,
              updated_at: new Date(),
            },
            update: {
              isClosed: special.closed ?? false,
              open: special.hours || null,
              updated_at: new Date(),
            },
          });
        }
      }

      const { invalidateBusinessHoursCaches, syncDirectoryListingHours } = await import('../../utils/business-hours-utils');
      await syncDirectoryListingHours(adapterCtx.tenantId);
      await invalidateBusinessHoursCaches(adapterCtx.tenantId);

      logger.info('business_hours_write: hours written', adapterCtx.ctx, {
        tenantId: adapterCtx.tenantId,
        campaignId: adapterCtx.campaignId,
      });
    } catch (error) {
      logger.error('business_hours_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        tenantId: adapterCtx.tenantId,
      });
    }
  },

  // ─── gbp_attributes_write ─────────────────────────────────────────
  // Writes attribute_confirmations → gbp_attributes upsert by
  // [tenant_id, attribute_id] (tenant-linked only)
  gbp_attributes_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) {
      logger.warn('gbp_attributes_write: no tenant linked — payload only', adapterCtx.ctx, {
        intakeId: adapterCtx.intakeId,
        campaignId: adapterCtx.campaignId,
      });
      return;
    }

    if (!value || typeof value !== 'object') return;

    try {
      for (const [attributeId, attrValue] of Object.entries(value)) {
        if (!attributeId) continue;

        // Determine value type from the value
        let valueType = 'enum';
        let valueBool: boolean | null = null;
        let valueEnum: string | null = null;
        let valueUrl: string | null = null;

        if (typeof attrValue === 'boolean') {
          valueType = 'bool';
          valueBool = attrValue;
        } else if (typeof attrValue === 'string') {
          if (attrValue.startsWith('http')) {
            valueType = 'url';
            valueUrl = attrValue;
          } else {
            valueEnum = attrValue;
          }
        }

        await prisma.gbp_attributes.upsert({
          where: {
            tenant_id_attribute_id: {
              tenant_id: adapterCtx.tenantId,
              attribute_id: attributeId,
            },
          },
          create: {
            id: `gba-${adapterCtx.tenantId}-${attributeId}`.substring(0, 50),
            tenant_id: adapterCtx.tenantId,
            attribute_id: attributeId,
            value_type: valueType,
            value_bool: valueBool,
            value_enum: valueEnum,
            value_url: valueUrl,
            is_synced: false,
          },
          update: {
            value_type: valueType,
            value_bool: valueBool,
            value_enum: valueEnum,
            value_url: valueUrl,
            is_synced: false,
            updated_at: new Date(),
          },
        });
      }

      logger.info('gbp_attributes_write: attributes written', adapterCtx.ctx, {
        tenantId: adapterCtx.tenantId,
        campaignId: adapterCtx.campaignId,
        count: Object.keys(value).length,
      });
    } catch (error) {
      logger.error('gbp_attributes_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        tenantId: adapterCtx.tenantId,
      });
    }
  },

  // ─── gbp_media_write ──────────────────────────────────────────────
  // Writes photo attachments → gbp_media rows (tenant-linked only)
  gbp_media_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) {
      logger.warn('gbp_media_write: no tenant linked — payload only', adapterCtx.ctx, {
        intakeId: adapterCtx.intakeId,
        campaignId: adapterCtx.campaignId,
      });
      return;
    }

    if (!Array.isArray(value) || value.length === 0) return;

    try {
      // Fetch attachment URLs from the intake's attachments
      const attachments = await prisma.mkt_dispute_attachments.findMany({
        where: {
          dispute_intake_id: adapterCtx.intakeId,
          id: { in: value },
        },
        select: { id: true, file_url: true, file_name: true },
      });

      for (const attachment of attachments) {
        const mediaId = `gbm-${adapterCtx.tenantId}-${attachment.id}`.substring(0, 50);
        await prisma.gbp_media.upsert({
          where: { id: mediaId },
          create: {
            id: mediaId,
            tenant_id: adapterCtx.tenantId,
            source_url: attachment.file_url,
            description: attachment.file_name,
            category: 'additional',
            is_active: true,
          },
          update: {
            source_url: attachment.file_url,
            description: attachment.file_name,
            is_active: true,
            updated_at: new Date(),
          },
        });
      }

      logger.info('gbp_media_write: media written', adapterCtx.ctx, {
        tenantId: adapterCtx.tenantId,
        campaignId: adapterCtx.campaignId,
        count: attachments.length,
      });
    } catch (error) {
      logger.error('gbp_media_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        tenantId: adapterCtx.tenantId,
      });
    }
  },

  // ─── gbp_categories_write ─────────────────────────────────────────
  // Writes category preferences → gbp_listing_categories ONLY when a
  // synced gbp_locations_list row exists; otherwise payload-only + warn
  gbp_categories_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) {
      logger.warn('gbp_categories_write: no tenant linked — payload only', adapterCtx.ctx, {
        intakeId: adapterCtx.intakeId,
        campaignId: adapterCtx.campaignId,
      });
      return;
    }

    if (!Array.isArray(value) || value.length === 0) return;

    try {
      // Check for a synced gbp_locations_list row for this tenant
      const location = await prisma.gbp_locations_list.findFirst({
        where: { account_id: { contains: adapterCtx.tenantId } },
      });

      if (!location) {
        logger.warn('gbp_categories_write: no synced GBP location — payload only', adapterCtx.ctx, {
          tenantId: adapterCtx.tenantId,
          campaignId: adapterCtx.campaignId,
        });
        return;
      }

      // Write category preferences to gbp_listing_categories
      for (let i = 0; i < value.length; i++) {
        const categoryId = value[i];
        await prisma.gbp_listing_categories.upsert({
          where: {
            listing_id_gbp_category_id: {
              listing_id: location.id,
              gbp_category_id: categoryId,
            },
          },
          create: {
            listing_id: location.id,
            gbp_category_id: categoryId,
            is_primary: i === 0,
          },
          update: {
            is_primary: i === 0,
            updated_at: new Date(),
          },
        });
      }

      logger.info('gbp_categories_write: categories written', adapterCtx.ctx, {
        tenantId: adapterCtx.tenantId,
        campaignId: adapterCtx.campaignId,
        locationId: location.id,
        count: value.length,
      });
    } catch (error) {
      logger.error('gbp_categories_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        tenantId: adapterCtx.tenantId,
      });
    }
  },

  // ─── owner_voice_profile_upsert ───────────────────────────────────
  // Upserts mkt_owner_voice_profile (campaign-scoped, keyed on campaign_id @unique)
  owner_voice_profile_upsert: async (value: any, adapterCtx: AdapterContext) => {
    if (!value || typeof value !== 'object') return;

    try {
      const vp = value;
      await prisma.mkt_owner_voice_profile.upsert({
        where: { campaign_id: adapterCtx.campaignId },
        create: {
          id: `ovp-${adapterCtx.campaignId}`.substring(0, 255),
          campaign_id: adapterCtx.campaignId,
          person: vp.person || null,
          formality: vp.formality || null,
          humor: vp.humor || null,
          apology_style: vp.apology_style || null,
          signoff_style: vp.signoff_style || null,
          signature: vp.signature || null,
        },
        update: {
          person: vp.person || null,
          formality: vp.formality || null,
          humor: vp.humor || null,
          apology_style: vp.apology_style || null,
          signoff_style: vp.signoff_style || null,
          signature: vp.signature || null,
          updated_at: new Date(),
        },
      });

      logger.info('owner_voice_profile_upsert: voice profile written', adapterCtx.ctx, {
        campaignId: adapterCtx.campaignId,
      });
    } catch (error) {
      logger.error('owner_voice_profile_upsert failed', adapterCtx.ctx, {
        error: (error as Error).message,
        campaignId: adapterCtx.campaignId,
      });
    }
  },

  // ─── review_pipeline_per_platform ─────────────────────────────────
  // Upserts one mkt_review_response_pipeline row per platform in
  // review_request_config.platforms (composite key [campaign_id, platform])
  review_pipeline_per_platform: async (value: any, adapterCtx: AdapterContext) => {
    // This adapter is called for both response_policy and review_request_config.
    // We need to merge both into the pipeline metadata. The caller passes
    // the full evidence payload context via the adapter config, but since
    // adapters are called per-field, we handle this by reading both fields
    // from the intake's evidence_payload if available.
    //
    // For the response_policy field: write metadata.response_policy
    // For the review_request_config field: write metadata.review_request_config
    //   + create one pipeline row per platform

    if (!value || typeof value !== 'object') return;

    try {
      // If this is review_request_config with platforms, create per-platform rows
      if (Array.isArray(value.platforms)) {
        for (const platform of value.platforms) {
          await prisma.mkt_review_response_pipeline.upsert({
            where: {
              campaign_id_platform: {
                campaign_id: adapterCtx.campaignId,
                platform,
              },
            },
            create: {
              id: `rrp-${adapterCtx.campaignId}-${platform}`.substring(0, 255),
              campaign_id: adapterCtx.campaignId,
              platform,
              stage: 'backlog',
              metadata: {
                review_request_config: value,
              } as any,
            },
            update: {
              metadata: {
                review_request_config: value,
              } as any,
              updated_at: new Date(),
            },
          });
        }

        logger.info('review_pipeline_per_platform: pipelines created', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
          platforms: value.platforms,
        });
      }
      // If this is response_policy, update existing pipeline rows with the policy
      else if (value.approval_mode || value.negative_threshold) {
        const pipelines = await prisma.mkt_review_response_pipeline.findMany({
          where: { campaign_id: adapterCtx.campaignId },
        });

        for (const pipeline of pipelines) {
          const existingMeta = (pipeline.metadata as any) || {};
          await prisma.mkt_review_response_pipeline.update({
            where: { id: pipeline.id },
            data: {
              metadata: {
                ...existingMeta,
                response_policy: value,
              } as any,
              updated_at: new Date(),
            },
          });
        }

        logger.info('review_pipeline_per_platform: response policy applied', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
          pipelineCount: pipelines.length,
        });
      }
    } catch (error) {
      logger.error('review_pipeline_per_platform failed', adapterCtx.ctx, {
        error: (error as Error).message,
        campaignId: adapterCtx.campaignId,
      });
    }
  },

  // ─── directory_listing_write ──────────────────────────────────────
  // Writes a form field value to a column on directory_listings_list
  // for the seed's tenant. config.target_column specifies the column.
  directory_listing_write: async (value: any, adapterCtx: AdapterContext, config?: Record<string, any>) => {
    if (!adapterCtx.tenantId) {
      logger.warn('directory_listing_write skipped — no tenantId', adapterCtx.ctx);
      return;
    }
    const targetColumn = config?.target_column;
    if (!targetColumn) {
      logger.warn('directory_listing_write skipped — no target_column in config', adapterCtx.ctx);
      return;
    }

    // Allowlist of writable columns to prevent SQL injection
    const allowedColumns = new Set([
      'hours',
      'phone',
      'website',
      'description',
      'logo_url',
      'photo_url',
    ]);
    if (!allowedColumns.has(targetColumn)) {
      logger.warn('directory_listing_write skipped — disallowed column', adapterCtx.ctx, { targetColumn });
      return;
    }

    const serialized = typeof value === 'object' ? JSON.stringify(value) : String(value);

    await prisma.$executeRawUnsafe(
      `UPDATE directory_listings_list SET ${targetColumn} = $1, updated_at = now() WHERE tenant_id = $2`,
      serialized,
      adapterCtx.tenantId,
    );
  },

  // ─── directory_provenance_write ───────────────────────────────────
  // Creates a directory_field_provenance row for the written field.
  // config.target_column = field_key, config.source = source_name.
  directory_provenance_write: async (value: any, adapterCtx: AdapterContext, config?: Record<string, any>) => {
    if (!adapterCtx.tenantId) return;
    const fieldKey = config?.target_column;
    const source = config?.source || 'owner_self_serve';
    if (!fieldKey) return;

    const { generateDirectoryFieldProvenanceId } = await import('../../lib/id-generator.js');
    const provenanceId = generateDirectoryFieldProvenanceId(adapterCtx.tenantId);

    // Find the seed for this tenant
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT id FROM directory_presence_seeds WHERE tenant_id = ${adapterCtx.tenantId} LIMIT 1
    `;
    if (!seedRows[0]) return;
    const seedId = seedRows[0].id;

    const serialized = typeof value === 'object' ? JSON.stringify(value) : String(value);

    // Upsert provenance (unique on [seed_id, field_key])
    await prisma.$executeRaw`
      INSERT INTO directory_field_provenance (
        id, seed_id, tenant_id, field_key, value,
        source_name, accessed_at, confidence, show_on_public,
        created_at, updated_at
      ) VALUES (
        ${provenanceId},
        ${seedId},
        ${adapterCtx.tenantId},
        ${fieldKey},
        ${serialized},
        ${source},
        now(),
        'high',
        true,
        now(), now()
      )
      ON CONFLICT (seed_id, field_key) DO UPDATE
      SET value = EXCLUDED.value,
          source_name = EXCLUDED.source_name,
          accessed_at = EXCLUDED.accessed_at,
          confidence = EXCLUDED.confidence,
          show_on_public = EXCLUDED.show_on_public,
          updated_at = now()
    `;
  },

  // ─── directory_snap_ebt_write ─────────────────────────────────────
  // Updates snap_ebt_reported + snap_ebt_source on the listing.
  directory_snap_ebt_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) return;
    const snapEbtReported = !!value;

    await prisma.$executeRaw`
      UPDATE directory_listings_list
      SET snap_ebt_reported = ${snapEbtReported},
          snap_ebt_source = 'owner_confirmed',
          snap_ebt_as_of = now(),
          updated_at = now()
      WHERE tenant_id = ${adapterCtx.tenantId}
    `;

    // Also write a provenance row
    const { generateDirectoryFieldProvenanceId } = await import('../../lib/id-generator.js');
    const provenanceId = generateDirectoryFieldProvenanceId(adapterCtx.tenantId);
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT id FROM directory_presence_seeds WHERE tenant_id = ${adapterCtx.tenantId} LIMIT 1
    `;
    if (!seedRows[0]) return;
    const seedId = seedRows[0].id;

    await prisma.$executeRaw`
      INSERT INTO directory_field_provenance (
        id, seed_id, tenant_id, field_key, value,
        source_name, accessed_at, confidence, show_on_public,
        created_at, updated_at
      ) VALUES (
        ${provenanceId},
        ${seedId},
        ${adapterCtx.tenantId},
        'snap_ebt',
        ${snapEbtReported ? 'true' : 'false'},
        'owner_confirmed',
        now(),
        'high',
        true,
        now(), now()
      )
      ON CONFLICT (seed_id, field_key) DO UPDATE
      SET value = EXCLUDED.value,
          source_name = EXCLUDED.source_name,
          accessed_at = EXCLUDED.accessed_at,
          updated_at = now()
    `;
  },

  // ─── directory_seed_owner_write ───────────────────────────────────
  // Captures the owner name on the seed row (not published).
  directory_seed_owner_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!adapterCtx.tenantId) return;
    const ownerName = typeof value === 'string' ? value : String(value || '');

    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET owner_name = ${ownerName}, updated_at = now()
      WHERE tenant_id = ${adapterCtx.tenantId}
    `;
  },

  // ─── directory_attributes_write ───────────────────────────────────
  // Writes owner-confirmed attribute keys → directory_listings_list
  // .attributes for the seed linked to this campaign (via
  // directory_seed_campaign_links). Used by the attribute_verification
  // intake kind (migration 272): the chips field's options resolve from
  // the campaign audit's recommended_attributes; the owner's confirmed
  // keys become listing attributes stamped with the configured source.
  //
  // Label resolution order: audit recommended_attributes →
  // directory_attribute_definitions → humanized key. SNAP/EBT keys are
  // refused — SNAP stays in its dedicated columns (migration 207).
  // Payload-only (warn + return) when no seed listing is linked to the
  // campaign — evidence_payload remains the system of record.
  directory_attributes_write: async (value: any, adapterCtx: AdapterContext, config?: Record<string, any>) => {
    if (!Array.isArray(value) || value.length === 0) return;

    try {
      // Resolve the listing via the seed's campaign link.
      const rows = await prisma.$queryRaw<any[]>`
        SELECT s.id AS seed_id, dl.id AS listing_id, dl.attributes, dl.tenant_id
        FROM directory_seed_campaign_links l
        JOIN directory_presence_seeds s ON s.id = l.seed_id
        JOIN directory_listings_list dl ON dl.id = s.listing_id
        WHERE l.campaign_id = ${adapterCtx.campaignId}
        LIMIT 1
      `;
      const listing = rows[0];
      if (!listing) {
        logger.warn('directory_attributes_write: no seed listing linked to campaign — payload only', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
          intakeId: adapterCtx.intakeId,
        });
        return;
      }

      // Label resolution: audit recommended_attributes → attribute defs.
      const auditCandidates = await prisma.mkt_audits_list.findMany({
        where: { campaign_id: adapterCtx.campaignId, platform: 'business_analysis' },
        orderBy: { created_at: 'desc' },
        take: 10,
        select: { audit_data: true },
      });
      const audit = auditCandidates.find((a) => !isStubBusinessAnalysisAudit(a));
      const recList = (audit?.audit_data as any)?.recommended_attributes;
      const recByKey = new Map<string, any>(
        (Array.isArray(recList) ? recList : [])
          .map((r: any): [string, any] => [String(r?.key ?? '').trim().toLowerCase(), r])
          .filter(([k]) => k),
      );
      const defRows = await prisma.$queryRaw<any[]>`
        SELECT attribute_key, label FROM directory_attribute_definitions WHERE is_active = true
      `;
      const defByKey = new Map<string, string>(
        defRows.map((d: any) => [String(d.attribute_key).toLowerCase(), String(d.label)]),
      );

      const merged: any[] = Array.isArray(listing.attributes) ? [...listing.attributes] : [];
      const existingKeys = new Set(
        merged.map((a: any) => String(a?.key ?? '').trim().toLowerCase()).filter(Boolean),
      );

      const source = config?.source || 'owner_intake';
      const today = new Date().toISOString().slice(0, 10);
      let added = 0;
      for (const raw of value) {
        const key = String(raw ?? '').trim().toLowerCase();
        if (!key || existingKeys.has(key)) continue;
        if (key.includes('snap') || key.includes('ebt')) continue;
        const rec = recByKey.get(key);
        const label = String(rec?.label ?? defByKey.get(key) ?? key.replace(/_/g, ' '));
        merged.push({ key, label, sourcePlatform: source, asOf: today, ownerConfirmed: true });
        existingKeys.add(key);
        added++;
      }

      if (added === 0) return;

      await prisma.$executeRaw`
        UPDATE directory_listings_list
        SET attributes = ${JSON.stringify(merged)}::jsonb, updated_at = now()
        WHERE id = ${listing.listing_id}
      `;

      // Provenance row — the attributes field's latest writer is the owner
      // intake. Per-attribute evidence still rides on each entry's
      // sourcePlatform inside the merged array.
      const { generateDirectoryFieldProvenanceId } = await import('../../lib/id-generator.js');
      const provenanceId = generateDirectoryFieldProvenanceId(listing.tenant_id ?? adapterCtx.tenantId ?? 'platform');
      await prisma.$executeRaw`
        INSERT INTO directory_field_provenance (
          id, seed_id, tenant_id, field_key, value,
          source_name, accessed_at, confidence, show_on_public,
          created_at, updated_at
        ) VALUES (
          ${provenanceId},
          ${listing.seed_id},
          ${listing.tenant_id ?? adapterCtx.tenantId},
          'attributes',
          'owner_confirmed',
          ${source},
          now(),
          'high',
          true,
          now(), now()
        )
        ON CONFLICT (seed_id, field_key) DO UPDATE
        SET value = EXCLUDED.value,
            source_name = EXCLUDED.source_name,
            accessed_at = EXCLUDED.accessed_at,
            confidence = EXCLUDED.confidence,
            updated_at = now()
      `;

      logger.info('directory_attributes_write: owner-confirmed attributes written', adapterCtx.ctx, {
        campaignId: adapterCtx.campaignId,
        listingId: listing.listing_id,
        added,
      });
    } catch (error) {
      logger.error('directory_attributes_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        campaignId: adapterCtx.campaignId,
      });
    }
  },

  // ─── repair_fulfillment_write ───────────────────────────────────
  // Profile Repair Fulfillment Sprint (W3). Consumes the platform_access
  // object from the profile_repair_access intake and merges it into the
  // campaign's repair_fulfillment JSONB. Campaign-scoped — no tenant needed.
  //
  // Writes:
  //   access_collected_at  = now
  //   access_intake_id     = this intake row
  //   sla_due_at           = now + sla_hours (only when ≥1 platform granted)
  //   platform_status[platform] = { status, access_answer, updated_at }
  //     granted → access_granted, cannot_grant → blocked,
  //     not_applicable → not_applicable, pending → awaiting_access
  repair_fulfillment_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!value || typeof value !== 'object') return;

    try {
      const {
        ACCESS_FIELD_TO_PLATFORM,
        ACCESS_ANSWER_TO_STATUS,
      } = await import('../../lib/repair-tiers.js');

      const campaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: adapterCtx.campaignId },
        select: { id: true, repair_fulfillment: true },
      });
      if (!campaign) {
        logger.warn('repair_fulfillment_write: campaign not found — payload only', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
        });
        return;
      }

      const rf = { ...((campaign.repair_fulfillment as Record<string, any> | null) ?? {}) };
      const now = new Date();
      const nowIso = now.toISOString();

      const statusMap = { ...((rf.platform_status as Record<string, any>) ?? {}) };
      let anyGranted = false;
      for (const [fieldKey, answer] of Object.entries(value)) {
        const platform = ACCESS_FIELD_TO_PLATFORM[fieldKey];
        if (!platform || typeof answer !== 'string') continue;
        const status = ACCESS_ANSWER_TO_STATUS[answer] ?? 'awaiting_access';
        if (answer === 'granted') anyGranted = true;
        statusMap[platform] = {
          ...((statusMap[platform] as Record<string, any>) ?? {}),
          status,
          access_answer: answer,
          updated_at: nowIso,
        };
      }
      rf.platform_status = statusMap;
      rf.platform_access = value;
      rf.access_collected_at = nowIso;
      rf.access_intake_id = adapterCtx.intakeId;

      // SLA clock starts only when at least one platform access is granted.
      const slaHours = typeof rf.sla_hours === 'number' ? rf.sla_hours : null;
      if (anyGranted && slaHours) {
        rf.sla_due_at = new Date(now.getTime() + slaHours * 60 * 60 * 1000).toISOString();
      }

      await prisma.mkt_campaigns_list.update({
        where: { id: adapterCtx.campaignId },
        data: { repair_fulfillment: rf },
      });

      logger.info('repair_fulfillment_write: access merged', adapterCtx.ctx, {
        campaignId: adapterCtx.campaignId,
        intakeId: adapterCtx.intakeId,
        anyGranted,
        slaDueAt: rf.sla_due_at ?? null,
      });
    } catch (error) {
      logger.error('repair_fulfillment_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        campaignId: adapterCtx.campaignId,
      });
    }
  },

  // ─── repair_canonical_nap_write ─────────────────────────────────
  // Profile Repair Fulfillment Sprint (W3). Stores the owner-confirmed
  // canonical NAP in repair_fulfillment (always — campaign-scoped), then
  // writes owner-confirmed provenance rows for business_name / address /
  // phone / website on the linked seed.
  //
  // Seed resolution order:
  //   1. primary directory_seed_campaign_links row for the campaign
  //   2. first directory_presence_seeds row for the tenant
  // No seed → retain payload + warn (evidence_payload is the system of
  // record; the operator links a seed later and can re-derive).
  repair_canonical_nap_write: async (value: any, adapterCtx: AdapterContext) => {
    if (!value || typeof value !== 'object') return;

    try {
      // Always persist on the campaign — the fulfill prompt + package
      // render read canonical_nap from repair_fulfillment.
      const campaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: adapterCtx.campaignId },
        select: { id: true, repair_fulfillment: true },
      });
      if (!campaign) {
        logger.warn('repair_canonical_nap_write: campaign not found — payload only', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
        });
        return;
      }
      const rf = { ...((campaign.repair_fulfillment as Record<string, any> | null) ?? {}) };
      rf.canonical_nap = value;
      await prisma.mkt_campaigns_list.update({
        where: { id: adapterCtx.campaignId },
        data: { repair_fulfillment: rf },
      });

      // Resolve the seed: primary campaign link first, tenant fallback.
      const linkRows = await prisma.$queryRaw<any[]>`
        SELECT seed_id, tenant_id FROM directory_seed_campaign_links
        WHERE campaign_id = ${adapterCtx.campaignId}
        ORDER BY CASE link_role WHEN 'primary' THEN 0 ELSE 1 END, created_at
        LIMIT 1
      `;
      let seedId: string | null = linkRows[0]?.seed_id ?? null;
      let tenantId: string | null = linkRows[0]?.tenant_id ?? adapterCtx.tenantId ?? null;

      if (!seedId && tenantId) {
        const seedRows = await prisma.$queryRaw<any[]>`
          SELECT id FROM directory_presence_seeds WHERE tenant_id = ${tenantId}
          ORDER BY created_at LIMIT 1
        `;
        seedId = seedRows[0]?.id ?? null;
      }

      if (!seedId || !tenantId) {
        logger.warn('repair_canonical_nap_write: no seed/tenant resolved — canonical_nap retained on campaign only', adapterCtx.ctx, {
          campaignId: adapterCtx.campaignId,
          intakeId: adapterCtx.intakeId,
        });
        return;
      }

      const { generateDirectoryFieldProvenanceId } = await import('../../lib/id-generator.js');
      const FIELD_KEYS: Array<[string, string | null]> = [
        ['business_name', typeof value.business_name === 'string' ? value.business_name : null],
        ['address', typeof value.address === 'string' ? value.address : null],
        ['phone', typeof value.phone === 'string' ? value.phone : null],
        ['website', typeof value.website === 'string' ? value.website : null],
      ];

      for (const [fieldKey, fieldValue] of FIELD_KEYS) {
        if (!fieldValue) continue;
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            evidence_state, created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(tenantId)},
            ${seedId},
            ${tenantId},
            ${fieldKey},
            ${fieldValue},
            'owner_intake',
            now(),
            'high',
            true,
            'owner_confirmed',
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO UPDATE
          SET value = EXCLUDED.value,
              source_name = EXCLUDED.source_name,
              accessed_at = EXCLUDED.accessed_at,
              confidence = EXCLUDED.confidence,
              evidence_state = EXCLUDED.evidence_state,
              updated_at = now()
        `;
      }

      logger.info('repair_canonical_nap_write: canonical NAP + provenance written', adapterCtx.ctx, {
        campaignId: adapterCtx.campaignId,
        seedId,
      });
    } catch (error) {
      logger.error('repair_canonical_nap_write failed', adapterCtx.ctx, {
        error: (error as Error).message,
        campaignId: adapterCtx.campaignId,
      });
    }
  },
};

// ====================
// EXECUTION
// ====================

/**
 * Execute all field_mappings for a definition against the evidence payload.
 * Each mapping calls its adapter with the field's value. Failures are
 * logged but do NOT block the intake submission — the evidence_payload
 * is always persisted first and is the system of record.
 */
export async function executeFieldMappings(
  fieldMappings: Array<{ field: string; adapter: string; config?: Record<string, any> }>,
  evidencePayload: Record<string, any>,
  adapterCtx: AdapterContext,
): Promise<void> {
  for (const mapping of fieldMappings) {
    const adapter = adapters[mapping.adapter];
    if (!adapter) {
      logger.warn('Unknown write-behind adapter — skipping', adapterCtx.ctx, {
        intakeKind: adapterCtx.intakeId,
        field: mapping.field,
        adapter: mapping.adapter,
      });
      continue;
    }

    const value = evidencePayload[mapping.field];
    if (value === undefined || value === null) continue;

    try {
      await adapter(value, adapterCtx, mapping.config);
    } catch (error) {
      // Best-effort — adapter failures don't block the intake
      logger.error('Write-behind adapter threw', adapterCtx.ctx, {
        field: mapping.field,
        adapter: mapping.adapter,
        error: (error as Error).message,
      });
    }
  }
}

/**
 * Check if an adapter name is registered (for validation at seed/admin time).
 */
export function isKnownAdapter(name: string): boolean {
  return name in adapters;
}

/**
 * Register a custom adapter at runtime (for testing or extensibility).
 */
export function registerAdapter(name: string, adapter: WriteBehindAdapter): void {
  adapters[name] = adapter;
}
