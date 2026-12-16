-- Suppressed seeds are terminal: retire any live mkt_prospect_queue rows
-- still pointing at a suppressed seed so they don't appear in queue lists /
-- counts or block re-queueing the same business through the addToQueue dedup.
-- Idempotent — safe to re-run.
UPDATE mkt_prospect_queue q
SET status = 'dismissed',
    dismissed_reason = 'seed_suppressed',
    processed_at = COALESCE(q.processed_at, now()),
    updated_at = now()
FROM directory_presence_seeds s
WHERE q.seed_id = s.id
  AND s.status = 'suppressed'
  AND q.status <> 'dismissed';
