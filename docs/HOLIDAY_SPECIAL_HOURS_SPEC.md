# Special Hours — Holiday Awareness & Handling Spec

Status: draft
Context: prospect review of smokysupplies.com (Kloudz Smoke Shop, 3-store MI chain). Their per-store pages ship dated holiday hours ("2026–27 holiday hours: Dec 24, Dec 25, Dec 31, Jan 1 — 10 am to midnight") plus `specialOpeningHoursSpecification` in Store JSON-LD. Our special-hours model already honors dated overrides at runtime — this spec closes the holiday-awareness gaps: forward display, schema emission, holiday presets, multi-period correctness, and a grouped editing UI.

## 1. Current state (verified)

| Layer | What exists | File |
|---|---|---|
| Storage | `business_hours_special_list` — `date` (@db.Date), `isClosed`, `open`, `close`, `note`, `source_hash`, `last_synced_at`. **`@@unique([tenant_id, date])`** | `apps/api/prisma/schema.prisma:564` |
| API | `GET /api/public/tenants/:tenantId/business-hours/special`, `GET` + `PUT /api/tenant/:tenantId/business-hours/special` (PUT = delete-all + re-insert) | `apps/api/src/routes/business-hours.ts:107-194` |
| Profile merge | `updateBusinessProfileHours` folds rows into `profile.hours.special` | `apps/api/src/routes/business-hours.ts:333-360` |
| Runtime status | `computeStoreStatus` honors `hours.special` (closed-day + per-period, tenant timezone) | `apps/web/src/lib/hours-utils.ts:48` |
| Storefront display | `BusinessHoursCollapsible` "Special Hours" block — **today + next 7 days only** via `getTodaySpecialHours` | `apps/web/src/components/storefront/BusinessHoursCollapsible.tsx:142`, `apps/web/src/lib/hours-utils.ts:204` |
| Settings UI | `SpecialHoursCalendar` — flat list of rows (date / Closed / open-close / note), overlap + invalid-range validation | `apps/web/src/components/hours/SpecialHoursCalendar.tsx` |
| GBP sync | `syncSpecialHours` on save, gated by `isGBPHoursSyncAllowed`; manual mirror `POST /tenant/:id/gbp/hours/mirror` | `apps/api/src/routes/business-hours.ts:160-178` |
| Bot | `refreshHoursEmbeddings` fires on save — chatbot stays current | same file |

## 2. Gaps

**G1 — Multi-period per date is broken at the DB layer.** The editor advertises "Multiple periods per day" and validates overlap, but `@@unique([tenant_id, date])` means a second period on the same date fails the insert with P2002 — after `deleteMany` has already wiped the set, so a failed save is also destructive. Split-shift holidays (e.g. NYE 10 am–2 pm + 6 pm–midnight) cannot be stored.

**G2 — 7-day display window hides holiday hours.** `getTodaySpecialHours` filters to today..+7d. A Christmas override entered in November is invisible on the storefront until Dec 17. Kloudz shows the whole season's dated list. There is no "upcoming holidays" surface.

**G3 — No `specialOpeningHoursSpecification` in schema.** `formatOpeningHours` emits only `openingHoursSpecification`. Kloudz emits `specialOpeningHoursSpecification` with `validFrom`/`validThrough` per store. `profile.hours.special` is already in the payload the web app receives — the emission is just unimplemented (`apps/web/src/lib/seo/schemaMarkup.tsx:58,167`).

**G4 — No holiday awareness (presets / recurrence / nudges).** Merchants hand-type every holiday date, every year. No US-holiday catalog, no "repeat annually", no "Christmas is in 20 days and has no override" prompt. Kloudz hand-entered four dates — beats them with a season pack.

**G5 — Flat-row UI doesn't model occasions.** A holiday is one *occasion* spanning one or more dates (e.g. "Christmas" = Dec 24 + Dec 25), each date with one or more periods. The current row list conflates occasion and date: the `note` field is the only label, duplicated across rows; no grouping, no presets, no pruning of past dates, no per-row GBP sync state.

**G6 — Timezone fragility.** `date` is stored via `new Date('YYYY-MM-DDT00:00:00.000Z')` (UTC midnight) while display computes dates in the tenant timezone. West-of-UTC tenants are safe today because both sides use the same `en-CA` slice, but any future server-side date arithmetic must stay in tenant tz — call this out in code, don't fix by converting storage.

## 3. Design

### 3.1 Data model — migration 443

Per repo discipline: diff the live constraint before writing the migration (`SHOW CREATE TABLE` equivalent / `\d` on `business_hours_special_list`) — the prisma schema is the witness, not the generator.

```sql
-- 443_special_hours_occasions.sql
ALTER TABLE business_hours_special_list
  ADD COLUMN period_index int NOT NULL DEFAULT 0,
  ADD COLUMN holiday_key text NULL,          -- e.g. 'christmas_day', 'new_years_eve'
  ADD COLUMN occasion_label text NULL,       -- display name, shared across the occasion's dates
  ADD COLUMN recurs_annually boolean NOT NULL DEFAULT false;

ALTER TABLE business_hours_special_list
  DROP CONSTRAINT business_hours_special_list_tenant_id_date_key;  -- verify actual name

ALTER TABLE business_hours_special_list
  ADD CONSTRAINT business_hours_special_list_tenant_id_date_period_key
  UNIQUE (tenant_id, date, period_index);
```

- `note` stays — it's the customer-facing line ("Christmas Day — close early"); `occasion_label` is the merchant-facing group header. Preset-generated rows get `holiday_key` + `occasion_label` for free; manual rows get `occasion_label` only.
- `recurs_annually` marks rows the rollover job may regenerate for the next year (§3.5). Not auto-created — opt-in per occasion.
- `source_hash`/`last_synced_at` unchanged; GBP sync keeps working row-wise.

PUT payload stays a flat array (backward compatible) — each item gains optional `period_index`, `holiday_key`, `occasion_label`, `recurs_annually`. The `deleteMany`+insert loop stays but becomes transactional (`prisma.$transaction`) so a partial failure can't wipe the set (fixes G1's destructiveness even before the constraint change).

### 3.2 Holiday catalog — presets

Static catalog, JSON, in `shared/holiday-presets.json` — JSON imports from `shared/` are allowed into `apps/api/src` (unlike `.ts`). **Sweep correction (§8-G7): web does NOT import repo-root `shared/`** (no existing imports found) — resolve server-side instead: `GET /api/tenant/:id/holiday-presets?pack=&year=` returns resolved `[{holiday_key, label, date}]`. One resolver copy (api), no web import, no mirror discipline needed.

```json
{
  "version": 1,
  "packs": [
    {
      "key": "us_federal",
      "label": "US federal holidays",
      "holidays": [
        { "key": "new_years_day",   "rule": "fixed", "month": 1,  "day": 1 },
        { "key": "mlk_day",         "rule": "nth_weekday", "month": 1, "weekday": "MONDAY", "n": 3 },
        { "key": "thanksgiving",    "rule": "nth_weekday", "month": 11, "weekday": "THURSDAY", "n": 4 },
        { "key": "christmas_eve",   "rule": "fixed", "month": 12, "day": 24 },
        { "key": "christmas_day",   "rule": "fixed", "month": 12, "day": 25 },
        { "key": "new_years_eve",   "rule": "fixed", "month": 12, "day": 31 }
      ]
    },
    {
      "key": "retail_season",
      "label": "Retail season pack",
      "holidays": [
        { "key": "black_friday",    "rule": "day_after", "of": "thanksgiving" },
        { "key": "christmas_eve",   "rule": "fixed", "month": 12, "day": 24 }
      ]
    }
  ]
}
```

Resolver: pure function `resolveHolidayDates(packKey, year) → [{holiday_key, label, date}]` (one copy in `apps/api/src/lib/holiday-presets.ts`, one in web — same mirror discipline as `pipelineFor`/`pipelineForCampaign`). Rules needed: `fixed`, `nth_weekday`, `last_weekday`, `day_after`. Easter-dependent dates (Good Friday, Easter) stay out of v1 — merchants add them manually.

Season pack UX: "Winter season 2026–27" = a curated occasion (`occasion_label: "Winter holidays"`, `holiday_key`s for Dec 24/25/31 + Jan 1) — the exact four dates Kloudz publishes, in one click.

### 3.3 Settings UI — grouped by occasion

Replace `SpecialHoursCalendar`'s flat list with an occasion-grouped editor (same component name, new internals — it's already mounted at `settings/hours/page.tsx:86`):

- **Occasion card**: header = `occasion_label` (editable) + optional recurrence toggle; body = one row per `(date, period_index)` with date / Closed / open–close / note; "+ add a day" inside the card appends another date under the same occasion.
- **Preset picker**: dropdown above the list — pack, year, then per-holiday checkboxes with computed dates shown; applying creates occasions pre-filled `isClosed` (merchants flip the ones they stay open for). Applying again skips already-present `(holiday_key, date)` pairs.
- **Holiday-awareness banner**: compute the next 3 upcoming `us_federal` dates within 45 days; if none has an override row (any `holiday_key` match, or a manual row on the same date), show "Christmas Day is in 23 days — set holiday hours" with one-click preset apply. Dismissible per holiday_key per year (persist dismissal in tenant settings blob, not a new table).
- **Pruning**: past-date rows collapse into a "Past" section (read-only, "clear all" button). Keep rows — GBP + audit history — just stop rendering them prominently.
- **Per-occasion GBP note**: keep the existing "not synced" note semantics; add per-row `last_synced_at` tooltip so merchants can see what Google actually got.

### 3.4 Storefront display

- Extend the special-hours block in `BusinessHoursCollapsible` (and the HoursSection/StoreInfoSection equivalents if the layouts render their own lists): today + **next 45 days** for regular specials, plus **all future `occasion_label`-grouped rows** regardless of window — holidays shouldn't expire out of view.
- Group display by `occasion_label`: "Holiday hours — Dec 24–25, Dec 31, Jan 1" header, then per-date rows (mirrors Kloudz's "2026–27 holiday hours" block). Ungrouped rows keep the current per-date look.
- `getTodaySpecialHours` stays (status/labels); add `getUpcomingOccasions(hours, { windowDays })` in `hours-utils.ts` — filters future dates, groups by `occasion_label`, returns sorted groups. Shared by all three display components.

### 3.5 Schema emission

**Sweep correction (see §8-G3)**: `generateLocalBusinessSchema`/`formatOpeningHours` in `schemaMarkup.tsx` are **dead code — zero callers**; the tenant storefront (`app/tenant/[id]/*`, `app/t/*`) emits **no JSON-LD at all**. The live LocalBusiness path is `components/directory/StructuredData.tsx` (directory/place entry layouts only, regular-hours shape). So this milestone is not "add a field" — it's **emit LocalBusiness schema on the tenant storefront** (regular `openingHoursSpecification` + `specialOpeningHoursSpecification`). Reuse `generateLocalBusinessSchema` if it's correct after the fixes below, or wire the storefront through `LocalBusinessStructuredData` with an extended `business_hours` shape.

Dead-code latent bugs in `formatOpeningHours` to fix if revived: `profile.hours.timezone` (a string) emits a bogus `{dayOfWeek:'timezone', opens:'America/Detroit'}` row; `hours.special` (an array) hits `time.split` → TypeError. Filter to day keys before mapping.

```json
"specialOpeningHoursSpecification": [
  { "@type": "OpeningHoursSpecification",
    "validFrom": "2026-12-24", "validThrough": "2026-12-24",
    "opens": "10:00", "closes": "00:00" }
]
```

- One entry per stored row; `isClosed` rows → emit `opens/closes` as `00:00`/`00:00`? No — schema.org has no "closed" flag; omit closed rows and let the absence of a spec mean closed (same convention as Kloudz, who simply don't list closed dates there). Document the choice.
- Recurrence is display-level only — emit concrete dated rows for the current + next year, never a RRULE (schema.org doesn't support it anyway).

### 3.6 Recurrence rollover

Low-key v1: no background job. When the settings page loads and an occasion has `recurs_annually` with all dates in the past, offer "Regenerate for 2027" — one click, recomputes via the holiday resolver (`holiday_key` rows) or shifts fixed dates +1 year (manual rows). A cron can come later; spec it, don't build it.

### 3.7 GBP sync

`syncSpecialHours` already maps every row to a GBP `specialHourPeriod` — no date dedup, multi-period is fine (§8-G5). **Real bug instead**: `new Date(s.date).getFullYear()/getMonth()/getDate()` reads the UTC-midnight `date` in **server-local tz** — on a non-UTC server GBP receives the previous day. Fix to tenant-tz date parts (or parse the `en-CA` slice) in the same PR.

## 4. Out of scope (tracked from the same review)

- Age-gate capability key + storefront gate component — tier-contract fixture work, separate spec.
- Sibling/related-store card group on storefronts — org-scope storefront feature, separate spec.
- Catalog-hygiene diagnostics (caps titles, wrong vendor attribution, price anomalies).

## 5. Implementation order

1. **M1 — correctness**: migration 443 (verify live constraint first), transactional PUT, GBP multi-period check. No UI change needed to land this.
2. **M2 — schema + display**: `specialOpeningHoursSpecification`, 45-day window, occasion-grouped storefront block, `getUpcomingOccasions`.
3. **M3 — presets + grouped editor**: `shared/holiday-presets.json`, resolvers (api + web mirror), occasion-grouped `SpecialHoursCalendar`, preset picker, awareness banner.
4. **M4 — recurrence UX**: regenerate-next-year affordance.

## 6. Verification

- `pnpm checkapi` + `pnpm checkweb`; `cd apps/web && npx vitest run` for new unit tests.
- New tests: `hours-utils` — multi-period same-date status, occasion grouping, window boundary (Dec 17 vs Dec 24 across the 7/45-day cutover), tz-boundary dates; `schemaMarkup` — `specialOpeningHoursSpecification` emitted/dated/closed-omitted.
- Manual verify script `apps/api/scripts/verify-special-hours.ts` (doppler): PUT multi-period same date → 200; public GET returns grouped payload; GBP mirror dry-run logs periods.
- Live check: seed a holiday occasion on a staging tenant, confirm storefront block + view-source JSON-LD.

## 7. Open questions

- Should `occasion_label` be localized? (Kloudz has es/fr pages — our storefront i18n story is thinner; v1 English.)
- Does any directory-presence / GBP writeback path already write special hours *to* third-party listings besides GBP? If so it needs the multi-period fix too.
- `source_hash` semantics — confirm it's for GBP-change detection before reusing it on preset-generated rows.

## 8. Gap sweep findings (verified 2026-01-02)

- **G1 confirmed** — `@@unique([tenant_id, date])` + non-transactional `deleteMany`→`create` loop; P2002 after destructive wipe is real.
- **G2 confirmed** — `getTodaySpecialHours` filters `today..+7d` (`hours-utils.ts:204`).
- **G3 bigger than specced** — `generateLocalBusinessSchema`/`formatOpeningHours` are dead code (zero callers); **the tenant storefront emits no JSON-LD at all**. Milestone becomes "emit LocalBusiness schema on storefront" not "add a field". (Also dead-code latent bugs: `timezone` → bogus `dayOfWeek` row; `special` array → `time.split` TypeError.)
- **G4 confirmed** — no presets/recurrence/nudges anywhere.
- **G5 — GBP sync has a tz date bug** (not the dedupe the spec suspected): `new Date(s.date).getFullYear()` is server-local on a UTC-midnight date → wrong day pushed to GBP on non-UTC servers.
- **G6 — field passthrough gaps**: both GET routes return only `{date,isClosed,open,close,note}`; `buildCombinedHoursObject` (`business-hours-utils.ts:55`) maps the same five → `occasion_label`/`holiday_key`/`recurs_annually`/`period_index` must be added to GETs **and** the profile merge or they never reach the storefront/schema.
- **G7 — `shared/` isn't importable from web** — no repo-root `shared/` imports exist in `apps/web`; resolve presets server-side via a presets endpoint instead (one resolver copy, kills the mirror discipline).
- **G8 — propagation interplay is aspirational**: `/organizations/:id/items/propagate*` copies **items/variants/slug-registry only — no hours propagation exists**; `propagation_hours`/`org_propagation_business_info` are flags with no runtime. "Occasions propagate" requires the org spec's M2 to build the hours channel — and that channel should copy `occasion_label`-grouped rows, so the holiday data model lands first.
- **G9 — runtime is already multi-period-safe**: `computeStoreStatus` handles multiple same-date specials (`specialRanges`), so M1 unblocks split-shifts with no runtime change.

## 9. Multi-day intervals — migration 454 (implemented)

`business_hours_special_list.end_date` (nullable `date`) turns a special row into a span:

- **Open row with `end_date`** → a continuous interval `[date @ open → end_date @ close)` — e.g. a 48-hour marathon. `computeStoreStatus` expands the span into synthetic per-date rows (`open→24:00` on the start date, `00:00→24:00` middle dates, `00:00→close` on the end date) marked `continuous`, so labels and until-close point at the real close: `"Open now (48-hour marathon) • Closes Sunday at 6:00 PM EST (special hours)"`. An occasion label still wins.
- **Closed row with `end_date`** → closed all day for every date in the span, inclusive: `"Closed through Sunday (special hours) • Reopens Monday at 9:00 AM EST"`.
- `end_date` must be after `date` — a degenerate `end_date === date` is stripped at save (editor validation also rejects end-before-start). This does **not** fix G7 (single-day 24-hour); a true all-day row still needs the `is24Hours` path.
- **Wire naming**: `end_date` (snake) on the editor GET/PUT and DB; `endDate` (camel) in engine-facing `hours.special` maps, matching `holidayKey`/`occasionLabel`.
- **GBP sync** expands spans into per-day `specialHourPeriods` before writing — start `open→24:00`, middle `00:00→24:00`, end `00:00→close`; closed spans → one `isClosed` period per date (capped 200). Google's native multi-day `endDate` renders inconsistently on surfaces, so the wire format stays per-day.
- **Surfaces**: `getTodaySpecialHours`/`getUpcomingOccasions` count in-progress spans as "today"; display components render `9:00 AM → Dec 28 at 6:00 PM` / `Closed through Dec 28`; JSON-LD `validThrough` uses `end_date`; org propagation copies `end_date`; bot coverage and hours embeddings are span-aware (`"Dec 26 through Dec 28: 09:00 continuously until 2026-12-28 18:00"`).
- **Editor**: per-row "Multi-day" toggle in `SpecialHoursCalendar`; open rows get an end-date picker on the close time, closed rows a `through [date]` picker; badges show `Continuous · N days` / `Closed N days`. Overlap check, past/upcoming split, and the holiday nudge all key on the span's effective end date.
