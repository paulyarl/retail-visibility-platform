# Sales Copy Register

**Purpose** — the divergent-phrase register for sales/investor surfaces (D7: sales register is separate from merchant-marketing voice). Only phrases where sales vocabulary differs from merchant copy live here; everything else defers to `docs/LocalBiz/NARRATIVE_COPY_APPROVAL_MATRIX.md` and `MERCHANT_VOICE_GUIDE.md`.

**Status:** minimal v1 (pivot 0.5.10). Full parallel matrix deferred to Phase 5.

## Approved phrases

| Phrase | Register | Approved wording | Notes |
|---|---|---|---|
| ARPU | investor | "average revenue per merchant" first use, then "ARPU" | Never "per user" — our unit is the merchant/location. |
| NRR | investor | "net revenue retention" first use, then "NRR" | Upgrades + add-on attach count toward expansion; lost package downgrades count against. |
| CAC | investor | "cost to acquire a merchant" first use, then "CAC" | Seed campaigns + directory traffic are the acquisition surface — quote blended and paid separately. |
| pilot program | sales | "founding merchant cohort" preferred; "pilot" acceptable to investors | Never imply unlaunched product — the platform is live; the cohort is a delivery-capacity pilot (Launch Pack / Managed+). |
| volume discount | sales | "per-location pricing" | Not a discount — each location bills at its own package rate (D4). 10+ locations → "talk to us". |
| dedicated CSM | sales | "dedicated account manager" | Do not promise staffing levels; Managed+ is a service SKU, not a person. |
| custom SLA | sales | "support terms discussed per org" | No SLA is published; org conversations are sales-assisted, never self-serve checkboxes. |
| partner co-sell | sales | "referral and co-sell partners" | Channel program is exploratory — present tense is fine, named partners need signed agreements first. |
| revenue share | sales/investor | "revenue share" | Only for partnership contexts — never confuse with merchant pricing (we charge subscriptions, not commission on merchant sales). |
| wholesale discount | sales | "chain pricing" | Same rule as volume discount — per-location package rates, org baseline applies automatically. |

| partner program rung | partner | "level" — "Certified level," "Growth level," "Strategic level" | The agency program rungs (Certified/Growth/Strategic) are internal vocabulary (`agencyTier`, `PARTNER_TIERS`); partner-facing copy calls them levels. "Tier," "rung," and "ladder" never render on `/partner` surfaces either — same package-over-tier rule as merchant copy. |
| client package (partner context) | partner | "package" — "client packages," "the Get Seen package" | What a partner provisions for a client merchant is the merchant's package — never "client tier." Wholesale/retail language wraps the package, it doesn't rename it. |

## Rules

1. Numbers that aren't in the database don't get quoted — pipeline, ARPU, NRR figures come from the billing witness, not aspirations.
2. Package names (Get Found/Nearby/Seen/Deposits/Sales/Scale/Established/Franchised, plus Partner Certification for the program card) are binding even in sales copy; internal tier keys never appear. To the merchant — and to a partner describing their client — the package *is* the tier (MERCHANT_VOICE_GUIDE.md §4).
3. "Free. No cost, always." applies to Get Found; "14-day trial" applies to the mechanism — same vocabulary split as merchant surfaces.
