-- Capture may finish only before the 120-second reservation expires. Expired holds remain releasable.
DROP TRIGGER call_finish;
CREATE TRIGGER call_finish BEFORE UPDATE OF state,finished_at,failure ON calls
WHEN OLD.state<>'reserved' OR NEW.state='reserved'
  OR (NEW.state='succeeded' AND (NEW.result IS NULL OR unixepoch()-OLD.created_at>=120))
BEGIN SELECT RAISE(ABORT, 'invalid_settlement'); END;
