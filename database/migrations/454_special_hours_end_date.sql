-- 454_special_hours_end_date.sql
-- Multi-day / "marathon" special hours.
--
-- A row with end_date > date is a continuous interval:
--   open row:   [date @ open, end_date @ close) — store never closes between
--   closed row: closed all day for every date in [date, end_date] inclusive
-- The status engine expands spans into synthetic per-date rows; GBP sync
-- expands to per-day open→close periods (Google's language). NULL keeps the
-- legacy single-date / overnight semantics.

ALTER TABLE business_hours_special_list
  ADD COLUMN IF NOT EXISTS end_date date NULL;
