-- D3 (Xendit IDR, Paddle USD): which provider took each payment and in which currency a subscription bills.
-- Plain ADD COLUMN, nullable: rows from before (sandbox) keep NULL and read as sandbox / USD.
ALTER TABLE subscriptions ADD COLUMN currency TEXT;
ALTER TABLE invoices ADD COLUMN provider TEXT;
