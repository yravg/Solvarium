-- Sandbox payments (dev only, SOLV_PAY_SANDBOX=1): chat_orders also holds plan checkouts paid on the sandbox page.
-- kind 'credits' = a credit pack (pack = p25..p250), 'plan' = a plan month (pack = the tier, wallet = 'o:<account id>').
-- currency: IDR for every credit pack; a plan order keeps the checkout's currency (IDR or USD).
ALTER TABLE chat_orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'credits';
ALTER TABLE chat_orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'IDR';
