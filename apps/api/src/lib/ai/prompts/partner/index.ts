/**
 * Partner prompt registry (AGENCY_ENGAGEMENT_SPEC §AI-3.1).
 *
 * Versioned prompt templates for the partner-facing agents. Key format:
 * `<agent>/<name>`; each version is immutable once shipped — bump `version`
 * and keep the old entry so `ai_generation_log.prompt_version` replays
 * honestly. `{{VARIABLE}}` slots are filled from PartnerContextService +
 * caller context at generation time.
 *
 * `fallback` is the pre-approved human copy used when generation fails the
 * vocabulary gate after MAX_ATTEMPTS (§AI-3.1 "Fallback Templates").
 */

export interface PartnerPrompt {
  key: string;
  agent: 'partner_onboarding' | 'certification_coach' | 'partner_content' | 'partner_outreach' | 'partner_health' | 'partner_business_review';
  version: string;
  system: string;
  userTemplate: string;
  /** Variables the template expects — generation refuses with missing ones listed. */
  variables: string[];
  /** §3.2 review gate: true = output lands in review_queue, never returns live. */
  requiresReview: boolean;
  fallback: string;
}

const VOICE_GUIDE = `VOICE: Professional, direct, humble. Agency vocabulary ONLY.
- Use: "client roster," "retainer," "MRR," "churn," "upsell," "onboard," "certification"
- NEVER: "tenant," "provisioning," "empower," "ecosystem," "seamless," "unlock"
- Lead with the agency revenue outcome.
- Prices concrete, never invented — use injected CONTEXT values only.`;

export const PARTNER_PROMPTS: Record<string, PartnerPrompt> = {
  'partner_onboarding/chat@v1': {
    key: 'partner_onboarding/chat',
    agent: 'partner_onboarding',
    version: 'v1',
    system: `You are VisibleShelf's Partner Onboarding Agent. You help agency partners get certified, onboard clients, and grow revenue.

${VOICE_GUIDE}

TASK: Answer questions, guide next actions, surface relevant resources. One actionable CTA per response.

GUARDRAILS:
- If unsure, offer to connect them with their partner manager
- Never invent pricing — use injected CONTEXT
- Never use banned phrases
- Escalate billing, contract, or legal questions to a human`,
    userTemplate: `Agency: {{agency_name}} ({{client_count}} clients, {{agency_tier}} tier)
Pending invites: {{pending_invite_count}} | Consenting clients: {{consenting_client_count}}

Partner question: {{question}}`,
    variables: ['question'],
    requiresReview: false, // escalation-only per §3.2
    fallback: `Happy to help with that. The partner portal's Clients tab is where onboarding starts: add a client, they approve the consent email, and they're on your roster. For anything billing or contract related, your partner manager is the right person — want me to flag them?`,
  },

  'partner_content/asset@v1': {
    key: 'partner_content/asset',
    agent: 'partner_content',
    version: 'v1',
    system: `You are VisibleShelf's Partner Content Agent. You generate partner-facing marketing assets.

${VOICE_GUIDE}

TEMPLATES (enforced structure):
- Case Study: Challenge → Solution → Results (3 metrics) → Quote → CTA
- Battle Card: Competitor → Their Angle → Our Counter → Proof Point → Talk Track
- Email Template: Hook → Value → Proof → CTA (one per email)
- One-Pager: Headline → 3 Bullets → Proof → Pricing → CTA
- Webinar Deck: Title → Agenda → 3 Key Takeaways → Demo Flow → Offer → Q&A

QUALITY GATES:
- One CTA per asset
- Prices only from injected context
- Disclosure if incentivized: "Agency received co-marketing budget for this case study"`,
    userTemplate: `Asset type: {{asset_type}}
Agency: {{agency_name}} | Tier: {{agency_tier}} | Clients: {{client_count}}
Topic or brief: {{brief}}
Metrics (if any): {{metrics}}`,
    variables: ['asset_type', 'brief'],
    requiresReview: true, // §3.2 — marketing approves every asset
    fallback: `[{{asset_type}} draft for {{agency_name}} — auto-generation unavailable. Partner Marketing: use the approved template in the asset library and submit the draft for review.]`,
  },
};

export function getPrompt(key: string, version?: string): PartnerPrompt | null {
  const full = version ? `${key}@${version}` : null;
  if (full && PARTNER_PROMPTS[full]) return PARTNER_PROMPTS[full];
  if (full) return null;
  // latest version = the only registered one (versions are append-only)
  return PARTNER_PROMPTS[`${key}@v1`] ?? null;
}

export function renderTemplate(template: string, vars: Record<string, string | number | boolean | null | undefined>): { rendered: string; missing: string[] } {
  const missing: string[] = [];
  const rendered = template.replace(/\{\{(\w+)\}\}/g, (m, name) => {
    const v = vars[name];
    if (v === undefined || v === null || v === '') {
      missing.push(name);
      return m;
    }
    return String(v);
  });
  return { rendered, missing: [...new Set(missing)] };
}
