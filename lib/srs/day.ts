/**
 * A study day starts at 04:00 local time (Anki convention), so reviewing
 * shortly after midnight still counts as "today".
 */
export const DAY_START_HOUR = 4;

export function startOfStudyDay(now: Date) {
  const start = new Date(now);
  start.setHours(DAY_START_HOUR, 0, 0, 0);
  if (now < start) start.setDate(start.getDate() - 1);
  return start;
}

export function startOfNextStudyDay(now: Date) {
  const next = startOfStudyDay(now);
  next.setDate(next.getDate() + 1);
  return next;
}
