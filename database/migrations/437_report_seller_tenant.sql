-- 437: Admin-selected "seller of record" tenant for platform report purchases
-- Owner/market-intel reports are sold through a real tenant so orders,
-- payments, digital fulfillment and inventory settings come from the
-- platform's own commerce setup rather than the buyer's tenant. NULL means
-- the report purchase falls back to the business's claimed tenant (owner
-- reports) or the buyer's purchase tenant (market intel). Set from
-- /settings/admin/platform ("Report Sales"); no FK so tenant deletion
-- can't break settings — readers validate the tenant still exists.

ALTER TABLE platform_settings_list
  ADD COLUMN IF NOT EXISTS report_seller_tenant_id varchar(255);
