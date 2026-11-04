-- Emoji reactions on Community posts and replies (app/src/community/reactions.js EMOJI_KINDS). SQLite cannot
-- change a CHECK, so the table is rebuilt with the wider kind list.
CREATE TABLE community_reactions_new (
  post_id    INTEGER NOT NULL,
  comment_id INTEGER NOT NULL DEFAULT 0,      -- 0 = the post itself
  user_id    TEXT NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL CHECK (kind IN ('same', 'helpful', 'thumbs', 'heart', 'laugh', 'party', 'eyes', 'rocket')),
  PRIMARY KEY (post_id, comment_id, user_id, kind)
);
INSERT INTO community_reactions_new SELECT post_id, comment_id, user_id, kind FROM community_reactions;
DROP TABLE community_reactions;
ALTER TABLE community_reactions_new RENAME TO community_reactions;
