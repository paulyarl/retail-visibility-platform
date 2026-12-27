/**
 * Curated Review Selection Output Schema
 *
 * Output contract for `mpt-curated-review-selection` — the analyst/LLM
 * curation pass over the campaign's verbatim review candidates. The prompt
 * embeds the candidate set (review_intake + audit payloads) and asks for the
 * best reviews to project onto public surfaces, preserving text verbatim.
 *
 * Processing happens on execution import/completion: the validated
 * `selected_reviews[]` is persisted to `curated_public_reviews` by
 * CuratedPublicReviewsService.persistFromSelection() (post-import hook in
 * MarketingPromptService.importExternalResult, post-run hook in
 * MarketingExecutionService.executeSingle).
 *
 * `auditPlatform` is null in OUTPUT_SCHEMA_REGISTRY — this is NOT an audit.
 * Its output lives on the prompt execution and drives the projection rows.
 *
 * Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md
 */
import { z } from 'zod';

export const curatedReviewSelectionSchema = z.object({
  selected_reviews: z.array(z.object({
    platform: z.string(),
    author: z.string().nullable().optional(),
    rating: z.number().nullable().optional(),
    text: z.string().min(1),
    date: z.string().nullable().optional(),
    owner_response: z.string().nullable().optional(),
    source_url: z.string().nullable().optional(),
    display_order: z.number().int().min(0).optional(),
    // Why this review earned selection — operator-facing curation rationale,
    // never rendered publicly.
    selection_reason: z.string().nullable().optional(),
  })).default([]),
  // Surfaces the selection should project onto; defaults to all three.
  surfaces: z.array(z.enum(['place', 'directory', 'storefront'])).optional(),
  // Optional operator-facing summary of the selection (never public).
  curation_notes: z.string().nullable().optional(),
}).passthrough();

export type CuratedReviewSelection = z.infer<typeof curatedReviewSelectionSchema>;

export const CURATED_REVIEW_SELECTION_SCHEMA_NAME = 'curated_review_selection' as const;

/**
 * Human-readable description of the curated_review_selection output shape,
 * appended to the prompt sent to the AI agent.
 */
export const CURATED_REVIEW_SELECTION_PROMPT_SUFFIX = `

Return your response as JSON matching this exact schema:
{
  "selected_reviews": [
    {
      "platform": "<google|yelp|facebook|nextdoor|other>",
      "author": "<name|null>",
      "rating": <1-5|null>,
      "text": "<the review text, verbatim — copy it exactly>",
      "date": "<ISO date, or the source's relative label like 'a year ago'|null>",
      "owner_response": "<existing owner response|null>",
      "source_url": "<platform profile or review URL|null>",
      "display_order": <number>,
      "selection_reason": "<one short sentence — why this review was picked>"
    }
  ],
  "surfaces": ["place", "directory", "storefront"],
  "curation_notes": "<optional one-line summary of the selection>"
}

Preserve review text verbatim — copy it character-for-character from the candidate list. Select only reviews with observed text. Return ONLY the JSON object, no markdown fences, no commentary.`;
