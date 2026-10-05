-- WS-001: the subdomain of an organisation (acme.<base domain>). Nullable: an organisation without one is reached on the plain host.
-- The unique index allows any number of NULLs on SQLite and PostgreSQL.
ALTER TABLE accounts ADD COLUMN subdomain TEXT;
CREATE UNIQUE INDEX accounts_subdomain ON accounts (subdomain);
