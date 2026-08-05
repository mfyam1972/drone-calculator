// Date helpers operating on ISO 'YYYY-MM-DD' strings and integer day-indices.
// Everything is done in UTC so there are no timezone / DST drift bugs — the
// tracker deals only in whole calendar days, never wall-clock times.

const MS_PER_DAY = 86400000;

/** ISO 'YYYY-MM-DD' -> integer number of days since the Unix epoch (UTC). */
export function toDayIndex(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** Integer day-index -> ISO 'YYYY-MM-DD'. */
export function fromDayIndex(idx) {
  return new Date(idx * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Day of week for a day-index. 0 = Sunday … 6 = Saturday (matches JS getUTCDay). */
export function dayOfWeek(idx) {
  return new Date(idx * MS_PER_DAY).getUTCDay();
}

/** Add n days to an ISO date, returning ISO. */
export function addDays(iso, n) {
  return fromDayIndex(toDayIndex(iso) + n);
}

/** Inclusive list of ISO dates from startIso to endIso. */
export function dateRange(startIso, endIso) {
  const out = [];
  const start = toDayIndex(startIso);
  const end = toDayIndex(endIso);
  for (let i = start; i <= end; i++) out.push(fromDayIndex(i));
  return out;
}
