-- Contact details are optional and never authorize payments or change the ledger.
CREATE TABLE billing_profiles (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT
) STRICT;

CREATE INDEX customer_receipts ON payments(user_id,reviewed_at,id)
  WHERE state='approved' AND currency<>'TST';
