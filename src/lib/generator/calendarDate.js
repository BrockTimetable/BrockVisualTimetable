export const TORONTO_TIME_ZONE = "America/Toronto";

const calendarDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TORONTO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Represent the Toronto calendar date as UTC midnight so date arithmetic is
// independent of daylight saving transitions and the browser's time zone.
export function getTorontoCalendarDate(timestamp) {
  const parts = calendarDateFormatter.formatToParts(new Date(timestamp * 1000));
  const { year, month, day } = Object.fromEntries(
    parts.map(({ type, value }) => [type, Number(value)]),
  );
  return new Date(Date.UTC(year, month - 1, day));
}
