export const retentionSeconds = 24 * 60 * 60
export const reservationSeconds = 120
export const retainedResult = `CASE WHEN finished_at>unixepoch()-${retentionSeconds} THEN result END`
