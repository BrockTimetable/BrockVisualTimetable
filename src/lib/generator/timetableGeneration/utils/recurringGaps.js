const calendarDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const millisecondsPerDay = 86_400_000;

function torontoDay(date) {
  const { year, month, day } = Object.fromEntries(
    calendarDate
      .formatToParts(date)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(year, month - 1, day) / millisecondsPerDay;
}

export function createMeetingDateReader() {
  const days = new Map();
  return (timestamp, fallback) => {
    if (timestamp == null || timestamp === "") return fallback;
    const seconds = Number(timestamp);
    if (!days.has(seconds)) {
      const date = new Date(seconds * 1000);
      days.set(
        seconds,
        Number.isFinite(date.getTime()) ? torontoDay(date) : NaN,
      );
    }
    const day = days.get(seconds);
    return Number.isFinite(day) ? day : fallback;
  };
}

// Unix day zero was a Thursday. Project inclusive Toronto dates onto the
// weeks containing the specified weekday.
export function meetingWeekRange(day, startDay, endDay) {
  const weekday = "UMTWRFS".indexOf(day) - 4;
  return [
    Math.ceil((startDay - weekday) / 7),
    Math.floor((endDay - weekday) / 7),
  ];
}

// Count each adjacent pair once per weekday, even if it recurs for many weeks.
// The active meetings only change on the first week of a range or the week
// after its last occurrence.
export function visitRecurringGaps(slots, visit) {
  if (slots.length < 2) return;
  if (slots.length === 2) {
    const [a, b] = slots;
    if (a.firstWeek <= b.lastWeek && b.firstWeek <= a.lastWeek) {
      visit(
        a.startMinute <= b.startMinute
          ? b.startMinute - a.endMinute
          : a.startMinute - b.endMinute,
      );
    }
    return;
  }
  slots.sort((a, b) => a.startMinute - b.startMinute);
  const { firstWeek, lastWeek } = slots[0];
  if (
    slots.every(
      (slot) => slot.firstWeek === firstWeek && slot.lastWeek === lastWeek,
    )
  ) {
    for (let i = 1; i < slots.length; i++) {
      visit(slots[i].startMinute - slots[i - 1].endMinute);
    }
    return;
  }

  const boundaries = new Set();
  for (const { firstWeek, lastWeek } of slots) {
    boundaries.add(firstWeek);
    if (Number.isFinite(lastWeek)) boundaries.add(lastWeek + 1);
  }
  const seen = new Set();
  for (const week of boundaries) {
    let previous = -1;
    for (let i = 0; i < slots.length; i++) {
      const { firstWeek, lastWeek } = slots[i];
      if (week < firstWeek || week > lastWeek) continue;
      if (previous >= 0) {
        const pair = previous * slots.length + i;
        if (!seen.has(pair)) {
          seen.add(pair);
          visit(slots[i].startMinute - slots[previous].endMinute);
        }
      }
      previous = i;
    }
  }
}
