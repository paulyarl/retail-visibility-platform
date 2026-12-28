/**
 * DirectorySuggestionPublicService — public suggestion of a missing directory business.
 *
 * Extends PublicApiSingleton (RequestType.PUBLIC, no credentials).
 * Caching disabled (suggestion state is irrelevant after submission).
 */
import { PublicApiSingleton } from '../providers/base/PublicApiSingleton';

export interface SuggestionLocation {
  /** Defaults to the primary business name when omitted — the chain's
   *  banner shared by every location. */
  businessName?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
}

export interface SuggestionInput {
  businessName: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  primaryCategory?: string;
  /** A chain's other locations — the API fans one submission out into
   *  sibling suggestions under a shared submission group (migration 453),
   *  so a chain never files N submissions. */
  additionalLocations?: SuggestionLocation[];
  submitterEmail?: string;
  submitterComment?: string;
  /** Submitter opted in to being contacted about the suggestion. */
  contactConsent?: boolean;
  /** Terms/Privacy acceptance pinned to the served document versions —
   *  required by the intake contract (migration 404). */
  legalAcceptance?: {
    accepted: boolean;
    termsVersion?: string;
    privacyVersion?: string;
  };
  sourcePage?: string;
  honeyPot?: string;
  altcha?: string;
}

export interface SuggestionResult {
  success: boolean;
  suggestionId?: string;
  /** All sibling suggestion ids + the count when a multi-location
   *  submission fanned out (migration 453). */
  suggestionIds?: string[];
  locationCount?: number;
  error?: string;
  /** Populated when the backend detects an existing listing (409). */
  existing?: {
    id: string;
    businessName: string;
    slug: string | null;
    city: string | null;
    state: string | null;
  };
}

export class DirectorySuggestionPublicService extends PublicApiSingleton {
  private static instance: DirectorySuggestionPublicService;

  private constructor() {
    super('directory-suggestion-public', { ttl: 0 });
  }

  public static getInstance(): DirectorySuggestionPublicService {
    if (!DirectorySuggestionPublicService.instance) {
      DirectorySuggestionPublicService.instance = new DirectorySuggestionPublicService();
    }
    return DirectorySuggestionPublicService.instance;
  }

  /** POST /api/public/directory/suggestions */
  async submitSuggestion(input: SuggestionInput): Promise<SuggestionResult> {
    try {
      const result = await this.makeDefaultRequest<any>(
        '/api/public/directory/suggestions',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
        undefined,
        0,
      );

      if (!result.success) {
        const errObj = result.error as any;
        const error =
          typeof errObj === 'string'
            ? errObj
            : errObj?.code || errObj?.message || 'unknown';
        return { success: false, error };
      }

      const data = result.data?.data ?? result.data;
      return {
        success: data?.success ?? false,
        suggestionId: data?.suggestionId,
        suggestionIds: data?.suggestionIds,
        locationCount: data?.locationCount,
        error: data?.error,
      };
    } catch (err: any) {
      const status = err?.status;
      const body = err?.data || err?.body || {};

      if (status === 409) {
        return {
          success: false,
          error: 'already_listed',
          existing: body?.existing,
        };
      }

      if (status === 429) {
        return { success: false, error: 'rate_limit_exceeded' };
      }

      return { success: false, error: err?.message || 'unknown' };
    }
  }
}

export default DirectorySuggestionPublicService.getInstance();
