-- Dedupe directory_category_enrichment market keys that embed the state in
-- the city field ('Indianapolis, In', 'Indianapolis In' for state 'IN').
-- The sweep packet emitted the rendered market label as `city`, and
-- normalizeReferenceCity title-cased it without stripping the suffix, which
-- split one market into multiple (category_key, city, state) identities —
-- surfaced as duplicate city columns on the marketing-ops coverage map.
--
-- Guarded: a variant row is deleted only when the canonical counterpart row
-- (same category_key + state, city minus the trailing state token) already
-- exists, so no market loses its only enrichment row.

DELETE FROM directory_category_enrichment d
USING (
  SELECT
    id,
    category_key,
    city,
    state,
    btrim(regexp_replace(city, '[,[:space:]]+' || state || '$', '', 'i')) AS canonical_city
  FROM directory_category_enrichment
) v
WHERE d.id = v.id
  AND v.canonical_city <> ''
  AND v.city <> v.canonical_city
  AND EXISTS (
    SELECT 1
    FROM directory_category_enrichment c
    WHERE c.category_key = v.category_key
      AND c.city = v.canonical_city
      AND c.state = v.state
  );
