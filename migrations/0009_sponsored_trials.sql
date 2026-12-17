ALTER TABLE sources ADD COLUMN sponsored_id TEXT CHECK(sponsored_id IS NULL OR
  (currency='TST' AND method='POST' AND brightdata IS NULL AND credential IS NULL
   AND url='' AND field='result' AND parameter IS NOT NULL AND sponsored_id<>'web'
   AND (instr(sponsored_id,':')=0 OR sponsored_id LIKE 'scrape:%')));
CREATE UNIQUE INDEX one_sponsored_source ON sources(sponsored_id) WHERE sponsored_id IS NOT NULL;

ALTER TABLE calls ADD COLUMN sponsored INTEGER NOT NULL DEFAULT 0 CHECK(sponsored IN (0,1));
CREATE INDEX sponsored_attempts ON calls(user_id) WHERE sponsored=1;
CREATE TRIGGER sponsored_fixed BEFORE UPDATE OF sponsored ON calls
BEGIN SELECT RAISE(ABORT, 'immutable_call'); END;
