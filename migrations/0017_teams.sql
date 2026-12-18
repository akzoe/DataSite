-- The owner row is the team. Deleting it also clears its memberships and invitations.
CREATE TABLE team_members (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE,
  team_name TEXT,
  joined_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK ((id=team_id) = (team_name IS NOT NULL))
) STRICT;
CREATE INDEX team_roster ON team_members(team_id);
CREATE TABLE team_invitations (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES team_members(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL DEFAULT (unixepoch()+604800),
  UNIQUE(team_id,email)
) STRICT;
CREATE INDEX team_invitee ON team_invitations(email,expires_at);
CREATE INDEX team_expiry ON team_invitations(expires_at);
