-- 446: mkt_prospect_report_links.preview — operator preview mints stay out of
-- delivery + analytics. The Owner Report "Preview PDF" action mints a flagged
-- row (the code works, the printed QR resolves) but: (a) /r/pr-scan attributes
-- scans to the prospect_report_preview surface instead of the channel, and
-- (b) GET /tenants/:id/intel-report ready-detection ignores flagged rows so a
-- preview never flips a tenant's card to "delivered".
ALTER TABLE mkt_prospect_report_links
  ADD COLUMN IF NOT EXISTS preview boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN mkt_prospect_report_links.preview IS
  'true on operator preview mints — excluded from tenant ready-detection and attributed to the prospect_report_preview scan surface';
