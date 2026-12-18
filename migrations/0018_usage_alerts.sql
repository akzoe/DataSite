-- In-app only. No email delivery or background jobs.
CREATE TABLE usage_alerts (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  threshold INTEGER NOT NULL CHECK (threshold IN (0,75,90,100))
) STRICT;
