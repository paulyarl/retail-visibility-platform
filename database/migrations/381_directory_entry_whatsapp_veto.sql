-- ============================================================
-- Directory Entry WhatsApp Veto Key
--
-- Seeds `directory_entry_whatsapp_disabled` as a veto feature key
-- linked to the `directory_entry` capability type.
--
-- Context (decision D5 revision, 2026-12-08): the WhatsApp CTA gate
-- moves from "explicit grant required" to consent-as-gate — the CTA
-- is allowed wherever the directory entry itself is on (mainOn), and
-- the real gate is the owner's opted-in whatsapp_number pref. This
-- veto key is the restriction lever: grant it to a tier via
-- tier_features_list (is_enabled=true, matching the `{cap}_disabled`
-- convention) if a tier family must be excluded later — no code
-- deploy needed. No tier is granted it here.
--
-- Idempotent — safe to re-run.
-- ============================================================

DO $$
DECLARE
  v_capability_type_id TEXT;
  v_feature_key        TEXT  := 'directory_entry_whatsapp_disabled';
  v_feature_name       TEXT  := 'Directory Entry — WhatsApp CTA (veto)';
  v_feature_desc       TEXT  := 'Veto key: when granted to a tier, suppresses the WhatsApp contact CTA on directory entries even though the CTA is otherwise consent-gated (owner whatsapp_number pref).';
BEGIN
  SELECT id INTO v_capability_type_id FROM capability_type_list WHERE key = 'directory_entry';
  IF v_capability_type_id IS NULL THEN
    RAISE EXCEPTION 'Capability type "directory_entry" not found.';
  END IF;

  INSERT INTO features_list (key, name, description, is_active, created_at, updated_at)
  VALUES (v_feature_key, v_feature_name, v_feature_desc, true, NOW(), NOW())
  ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, updated_at = NOW();

  INSERT INTO capability_features_list (capability_type_id, feature_id, is_active, sort_order, created_at, updated_at)
  SELECT v_capability_type_id, fl.id, true,
    (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM capability_features_list WHERE capability_type_id = v_capability_type_id),
    NOW(), NOW()
  FROM features_list fl
  WHERE fl.key = v_feature_key
  ON CONFLICT DO NOTHING;

  -- No tier_features_list rows: the veto is dormant. To restrict a tier
  -- family later, grant this key on the appropriate parent tier
  -- (e.g. `professional` covers enterprise/organization/chain_professional
  -- via the inheritance closure).
END $$;
