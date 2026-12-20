/**
 * MarketingFavoritesService — operator shortlist of seeds + business campaigns
 * (migration 435).
 *
 * One shared list (not per-operator): any platform admin sees every starred
 * entity; created_by records who starred it. The Favorites selector on the
 * Filter Review page resolves the favorited record plus its cross-links
 * (seed ↔ campaign via directory_seed_campaign_links) so the operator can
 * open either side.
 *
 * Pattern: singleton extends BaseService
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';

export type FavoriteEntityType = 'seed' | 'campaign';
export const FAVORITE_ENTITY_TYPES: readonly FavoriteEntityType[] = ['seed', 'campaign'];

interface CampaignRef {
  id: string;
  title: string | null;
  business_name: string | null;
  stage: string;
  scope: string;
  display_id: string | null;
  campaign_category: string;
  city: string;
  state: string | null;
}

interface SeedRef {
  id: string;
  business_name: string | null;
  category: string;
  city: string;
  state: string;
  status: string;
  slug: string | null;
}

function campaignLabel(c: { title?: string | null; business_name?: string | null; category?: string | null; city?: string | null }): string {
  return c.title || c.business_name || [c.category, c.city].filter(Boolean).join(' · ') || 'Campaign';
}

function seedLabel(s: { category?: string | null; city?: string | null; state?: string | null }, businessName?: string | null): string {
  return businessName || [s.category, [s.city, s.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || 'Seed';
}

const CAMPAIGN_REF_SELECT = {
  id: true,
  title: true,
  business_name: true,
  stage: true,
  scope: true,
  display_id: true,
  campaign_category: true,
  city: true,
  state: true,
} as const;

class MarketingFavoritesService extends BaseService {
  private static instance: MarketingFavoritesService;
  static getInstance(): MarketingFavoritesService {
    if (!this.instance) this.instance = new MarketingFavoritesService();
    return this.instance;
  }

  private async campaignById(id: string) {
    return this.prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { ...CAMPAIGN_REF_SELECT },
    });
  }

  private async seedById(id: string) {
    return this.prisma.directory_presence_seeds.findUnique({
      where: { id },
      select: {
        id: true,
        category: true,
        city: true,
        state: true,
        status: true,
        tenant_id: true,
        directory_listings_list: { select: { business_name: true, slug: true } },
      },
    });
  }

  /**
   * All favorites with live entity resolution. `missing` is set when the
   * underlying seed/campaign was deleted after being starred — the stored
   * label snapshot keeps the row readable in the selector.
   */
  async list(ctx?: RequestCtx): Promise<any[]> {
    try {
      const favorites = await this.prisma.mkt_favorites.findMany({
        orderBy: { created_at: 'desc' },
      });
      const seedIds = favorites.filter((f) => f.entity_type === 'seed').map((f) => f.entity_id);
      const campaignIds = favorites.filter((f) => f.entity_type === 'campaign').map((f) => f.entity_id);

      const [seeds, campaigns] = await Promise.all([
        seedIds.length
          ? this.prisma.directory_presence_seeds.findMany({
              where: { id: { in: seedIds } },
              select: {
                id: true,
                category: true,
                city: true,
                state: true,
                status: true,
                directory_listings_list: { select: { business_name: true } },
              },
            })
          : Promise.resolve([]),
        campaignIds.length
          ? this.prisma.mkt_campaigns_list.findMany({
              where: { id: { in: campaignIds } },
              select: { ...CAMPAIGN_REF_SELECT, category: true },
            })
          : Promise.resolve([]),
      ]);

      const seedMap = new Map(seeds.map((s) => [s.id, s]));
      const campaignMap = new Map(campaigns.map((c) => [c.id, c]));

      return favorites.map((f) => {
        if (f.entity_type === 'seed') {
          const seed = seedMap.get(f.entity_id);
          return {
            id: f.id,
            entity_type: f.entity_type,
            entity_id: f.entity_id,
            label: seed ? seedLabel(seed, seed.directory_listings_list?.business_name) : f.label,
            meta: seed
              ? { status: seed.status, category: seed.category, city: seed.city, state: seed.state }
              : null,
            missing: !seed,
            created_by: f.created_by,
            created_at: f.created_at,
          };
        }
        const campaign = campaignMap.get(f.entity_id);
        return {
          id: f.id,
          entity_type: f.entity_type,
          entity_id: f.entity_id,
          label: campaign ? campaignLabel(campaign) : f.label,
          meta: campaign
            ? {
                stage: campaign.stage,
                scope: campaign.scope,
                campaign_category: campaign.campaign_category,
                city: campaign.city,
                state: campaign.state,
                display_id: campaign.display_id,
              }
            : null,
          missing: !campaign,
          created_by: f.created_by,
          created_at: f.created_at,
        };
      });
    } catch (error) {
      logger.error('Failed to list favorites', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Star an entity. Campaigns must be business-scope — category/city/
   * intelligence campaigns are aggregate scans, not prospects. Idempotent:
   * re-starring an existing favorite is a no-op that returns the row.
   */
  async add(entityType: FavoriteEntityType, entityId: string, createdBy?: string, ctx?: RequestCtx): Promise<any> {
    try {
      let label: string | null = null;
      if (entityType === 'seed') {
        const seed = await this.seedById(entityId);
        if (!seed) throw new NotFoundError(`Seed ${entityId} not found`);
        label = seedLabel(seed, seed.directory_listings_list?.business_name);
      } else if (entityType === 'campaign') {
        const campaign = await this.campaignById(entityId);
        if (!campaign) throw new NotFoundError(`Campaign ${entityId} not found`);
        if (campaign.scope !== 'business') {
          throw new ValidationError('Only business-scope campaigns can be favorited');
        }
        label = campaignLabel(campaign);
      } else {
        throw new ValidationError(`Unknown favorite entity_type: ${entityType}`);
      }

      const favorite = await this.prisma.mkt_favorites.upsert({
        where: { entity_type_entity_id: { entity_type: entityType, entity_id: entityId } },
        create: {
          entity_type: entityType,
          entity_id: entityId,
          label,
          created_by: createdBy ?? null,
        },
        update: { label },
      });
      logger.info('Favorite added', ctx, { entityType, entityId });
      return favorite;
    } catch (error) {
      if (!(error instanceof NotFoundError) && !(error instanceof ValidationError)) {
        logger.error('Failed to add favorite', ctx, { error: (error as Error).message, entityType, entityId });
      }
      throw this.handleError(error, ctx);
    }
  }

  async remove(entityType: FavoriteEntityType, entityId: string, ctx?: RequestCtx): Promise<{ removed: number }> {
    try {
      const result = await this.prisma.mkt_favorites.deleteMany({
        where: { entity_type: entityType, entity_id: entityId },
      });
      logger.info('Favorite removed', ctx, { entityType, entityId, removed: result.count });
      return { removed: result.count };
    } catch (error) {
      logger.error('Failed to remove favorite', ctx, { error: (error as Error).message, entityType, entityId });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Favorite row + the resolved entity + cross-links for the open actions:
   * a seed resolves its linked campaigns, a campaign resolves its linked
   * seeds (directory_seed_campaign_links).
   */
  async detail(entityType: FavoriteEntityType, entityId: string, ctx?: RequestCtx): Promise<any> {
    try {
      const favorite = await this.prisma.mkt_favorites.findUnique({
        where: { entity_type_entity_id: { entity_type: entityType, entity_id: entityId } },
      });

      if (entityType === 'seed') {
        const seed = await this.prisma.directory_presence_seeds.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            tenant_id: true,
            category: true,
            city: true,
            state: true,
            status: true,
            outreach_state: true,
            contact_status: true,
            claimed_at: true,
            directory_listings_list: { select: { business_name: true, slug: true, phone: true, website: true } },
            directory_seed_campaign_links: {
              select: {
                mkt_campaigns_list: { select: CAMPAIGN_REF_SELECT },
              },
            },
          },
        });
        if (!seed) throw new NotFoundError(`Seed ${entityId} not found`);
        const related: { seeds: SeedRef[]; campaigns: CampaignRef[] } = {
          seeds: [],
          campaigns: seed.directory_seed_campaign_links.map((l) => l.mkt_campaigns_list),
        };
        return {
          favorite,
          entity: {
            kind: 'seed',
            id: seed.id,
            label: seedLabel(seed, seed.directory_listings_list?.business_name),
            business_name: seed.directory_listings_list?.business_name ?? null,
            slug: seed.directory_listings_list?.slug ?? null,
            category: seed.category,
            city: seed.city,
            state: seed.state,
            status: seed.status,
            outreach_state: seed.outreach_state,
            contact_status: seed.contact_status,
            claimed_at: seed.claimed_at,
            tenant_id: seed.tenant_id,
            phone: seed.directory_listings_list?.phone ?? null,
            website: seed.directory_listings_list?.website ?? null,
          },
          related,
        };
      }

      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: entityId },
        select: {
          ...CAMPAIGN_REF_SELECT,
          category: true,
          business_prospect_id: true,
          tenant_id: true,
          directory_seed_campaign_links: {
            select: {
              directory_presence_seeds: {
                select: {
                  id: true,
                  category: true,
                  city: true,
                  state: true,
                  status: true,
                  directory_listings_list: { select: { business_name: true, slug: true } },
                },
              },
            },
          },
        },
      });
      if (!campaign) throw new NotFoundError(`Campaign ${entityId} not found`);
      const relatedSeeds: SeedRef[] = campaign.directory_seed_campaign_links.map((l) => ({
        id: l.directory_presence_seeds.id,
        business_name: l.directory_presence_seeds.directory_listings_list?.business_name ?? null,
        category: l.directory_presence_seeds.category,
        city: l.directory_presence_seeds.city,
        state: l.directory_presence_seeds.state,
        status: l.directory_presence_seeds.status,
        slug: l.directory_presence_seeds.directory_listings_list?.slug ?? null,
      }));
      return {
        favorite,
        entity: {
          kind: 'campaign',
          id: campaign.id,
          label: campaignLabel(campaign),
          title: campaign.title,
          business_name: campaign.business_name,
          stage: campaign.stage,
          scope: campaign.scope,
          campaign_category: campaign.campaign_category,
          display_id: campaign.display_id,
          category: campaign.category,
          city: campaign.city,
          state: campaign.state,
          business_prospect_id: campaign.business_prospect_id,
          tenant_id: campaign.tenant_id,
        },
        related: { seeds: relatedSeeds, campaigns: [] as CampaignRef[] },
      };
    } catch (error) {
      if (!(error instanceof NotFoundError)) {
        logger.error('Failed to resolve favorite detail', ctx, { error: (error as Error).message, entityType, entityId });
      }
      throw this.handleError(error, ctx);
    }
  }
}

export default MarketingFavoritesService.getInstance();
