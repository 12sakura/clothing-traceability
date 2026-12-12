// Calendar-year quotas use China Standard Time.
export function codeYearStart(now = Date.now()) {
  const offset = 8 * 3600_000;
  const year = new Date(now + offset).getUTCFullYear();
  return new Date(Date.UTC(year, 0, 1) - offset);
}
