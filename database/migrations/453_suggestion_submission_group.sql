-- 453 — suggestion submission group
--
-- One intake submission may carry several businesses (a chain's locations):
-- the API fans a multi-location suggestion out into sibling rows sharing one
-- submission_group, and a new suggestion whose submitter email matches
-- pending siblings joins their group. The queue's "Approve as chain"
-- cluster becomes an explicit association, not just an email heuristic —
-- grouped rows cluster even when the submitter left no email.
--
-- After running: cd apps/api && doppler run --config local -- npx prisma db pull && npx prisma generate

ALTER TABLE directory_presence_suggestions
  ADD COLUMN IF NOT EXISTS submission_group VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_dpsg_submission_group
  ON directory_presence_suggestions (submission_group)
  WHERE submission_group IS NOT NULL;
