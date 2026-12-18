import { survey } from './lib/offers.ts'
export const publicOffer = survey.trial
export const demandSql = `WITH usage AS (
  SELECT user_id, count(*) successes, count(DISTINCT slug) products,
    min(finished_at) first_at, max(finished_at) last_at
  FROM trial_calls
  GROUP BY user_id
), audience AS (
  SELECT a.user_id,a.cohort,t.successes IS NOT NULL AS tried,t.successes,t.products, t.last_at-t.first_at>=86400 AS returned,
    t.first_at<=min(unixepoch(),w.ends)-86400 AS mature, f.choice, f.opened_at, f.answered_at,
    EXISTS(SELECT 1 FROM payments p WHERE p.user_id=a.user_id AND p.state='approved' AND p.currency='TST') credited,
    EXISTS(SELECT 1 FROM payments p WHERE p.user_id=a.user_id AND p.state='approved' AND p.nonce='TRIAL') claimed,
    EXISTS(SELECT 1 FROM api_keys k WHERE k.user_id=a.user_id AND k.currency='TST') issued
  FROM trial_audience a CROSS JOIN trial_window w LEFT JOIN usage t USING(user_id)
  LEFT JOIN trial_feedback f ON f.user_id=a.user_id AND f.opened_at>=w.starts AND f.opened_at<w.ends
), groups(cohort) AS (VALUES('operator'),('reserved'),('unverified'))
SELECT unixepoch() as asOf, w.starts, w.ends, g.cohort,
 count(a.user_id) accounts, count(*) FILTER(WHERE a.claimed) trials,
 count(*) FILTER(WHERE a.credited) funded, count(*) FILTER(WHERE a.issued) keyOwners,
 count(*) FILTER(WHERE a.tried) activated,coalesce(sum(successes),0) successfulOrders,
 count(*) FILTER(WHERE products>1) multiProduct,
 count(*) FILTER(WHERE mature) observableAfter24h, count(*) FILTER(WHERE returned) returnedAfter24h,
 count(opened_at) opened,count(answered_at) answered,
 count(*) FILTER(WHERE choice='accept') interested,count(*) FILTER(WHERE choice='direct') direct,
 count(*) FILTER(WHERE choice='price') price,count(*) FILTER(WHERE choice='fit') fit,
 count(*) FILTER(WHERE choice='accept' AND returned) interestedAndReturned,
 count(*) FILTER(WHERE opened_at IS NOT NULL AND (a.cohort<>'unverified' OR NOT a.tried)) excludedOpens
FROM groups g CROSS JOIN trial_window w LEFT JOIN audience a USING(cohort) GROUP BY g.cohort ORDER BY g.cohort`

export function bounds(row) {
  const { opened, answered, interested } = row
  if (!opened) return null
  return { min: interested, max: interested + opened - answered, denominator: opened }
}

export function shouldStop({ cash, cohorts }) {
  return Boolean(
    cash.active ||
    cash.approvedTransfers ||
    cash.paidOrders ||
    cash.differences ||
    cohorts.some((r) => r.excludedOpens),
  )
}
