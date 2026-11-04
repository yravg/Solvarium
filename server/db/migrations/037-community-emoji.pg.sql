-- 037-community-emoji.sql for PostgreSQL: a CHECK can be replaced in place, so no table rebuild.
ALTER TABLE community_reactions DROP CONSTRAINT IF EXISTS community_reactions_kind_check;
ALTER TABLE community_reactions ADD CONSTRAINT community_reactions_kind_check CHECK (kind IN ('same', 'helpful', 'thumbs', 'heart', 'laugh', 'party', 'eyes', 'rocket'));
