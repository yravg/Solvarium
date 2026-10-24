-- COM-006: a post can be the Discussion thread of a store listing (the extension key) and carry one installable attachment
-- (a Gantt layout or a .solx package, JSON { kind, name, data | b64 }).
ALTER TABLE community_posts ADD COLUMN listing TEXT;
ALTER TABLE community_posts ADD COLUMN attachment TEXT;
CREATE INDEX community_posts_listing ON community_posts (app, listing);
