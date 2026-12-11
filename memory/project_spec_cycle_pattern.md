---
name: project_spec_cycle_pattern
description: Pattern for spec development: vision → reality check → patched execution plan
type: project
---

**Pattern: Vision Spec → Gap Sweep → Patched Execution Plan**

This project uses a three-stage spec cycle that proved effective for the Merchant Communication pivot:

### Stage 1: Vision Spec (Proposed)
- Pushes the envelope — describes ideal architecture without constraint
- Blind to implementation reality (tier count, capability existence, billing machinery)
- **Purpose**: Stress-test the system against an ideal; surface the delta

### Stage 2: Reality Check (Gap Sweep)
- Audit proposed spec against: live DB (tenant census), codebase (capability keys, billing code), existing migrations
- Identifies: false claims, missing infrastructure, runtime breakers, claim/marketing mirror gaps
- **Output**: Decision record (D1–D10) + blocker list + structural gaps

### Stage 3: Patched Execution Plan
- Grounded in as-built reality: rename/reprice only, reuse BSaaS/grant machinery, admin demotions
- Adds **Phase 0** (truth work: fixtures, migrations, billing checks, claim-screen mirror) that vision spec omitted
- Gates all marketing work on Phase 0 green (`pnpm test` + contract suites)
- Includes **Phase 0.5** for residual runtime-critical decisions (trial repoint, wrapper remap, ceiling enforcement, copy ownership)

---

### Why This Works
| Vision Spec Blind Spot | Patched Plan Correction |
|------------------------|-------------------------|
| Assumed 3 tiers | Found 10 active tiers / 4 layers; capability topology already 5-rung |
| Add-ons as simple pricing | BSaaS catalog + grant machinery exists (migration 367 precedent) |
| Clean trial model | `expired_trial` proxies to `presence` tier being demoted |
| Capability claims | Only GBP monitoring + AI responses exist; reputation suite = roadmap |
| No claim-screen mirror | 6 components (ENTRY_PRESENCE_MODES, SurfacePicker, SeedMatchCard, TierRecap, signup wizard) must mirror marketing |

### Reusable Artifacts
- **Tenant census query** (0.1) — reusable for any tier change
- **Claims verification queue** (0.2) — template: spec claim → reality → required action
- **Fixture edit checklist** (0.3) — pricing, display_names, tier_classes, sku_ceilings, surface_files
- **Migration template** (0.4) — subscription_tiers_list + bsaas_catalog + tenant migration
- **Claim-screen mirror contract** (0.6) — hard requirement per AGENTS.md
- **Phase 0 gate** — `pnpm test` + `pnpm checkapi` + `pnpm checkweb` + contract suites

### Applied To
- Merchant Communication Pivot (2026-12-11): `MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md`
- Supersedes: `MERCHANT_COMMUNICATION_SPEC.md` (V2), `HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md`

**Next time**: Start with vision spec, but budget 1 day for gap sweep before writing execution plan. The gap sweep *is* the decision record.