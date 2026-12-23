import { getTorontoCalendarDate } from "../../calendarDate.js";

export function overlapWeekdays(start, end) {
  const weekdays = new Set();
  if (!(start <= end)) return weekdays;
  const date = getTorontoCalendarDate(start);
  const last = getTorontoCalendarDate(end);
  while (date <= last && weekdays.size < 7) {
    weekdays.add("UMTWRFS"[date.getUTCDay()]);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return weekdays;
}

function meetingInterval({ days, time, startDate, endDate }) {
  if (!time) return null;
  const clock = /^\s*(\d{3,4})\s*-\s*(\d{3,4})\s*$/.exec(time);
  if (!clock) throw new Error(`Unexpected published meeting time "${time}"`);
  const minutes = (value) =>
    Number(value.slice(0, -2)) * 60 + Number(value.slice(-2));
  return {
    start: minutes(clock[1]),
    end: minutes(clock[2]),
    days: days.replace(/\s/g, ""),
    startDate: Number(startDate),
    endDate: Number(endDate),
  };
}

function firstConflict(meetings) {
  for (let left = 0; left < meetings.length; left++) {
    const a = meetings[left].interval;
    for (let right = left + 1; right < meetings.length; right++) {
      const b = meetings[right].interval;
      if (
        Math.max(a.start, b.start) < Math.min(a.end, b.end) &&
        [...a.days].some((day) => b.days.includes(day))
      ) {
        const weekdays = overlapWeekdays(
          Math.max(a.startDate, b.startDate),
          Math.min(a.endDate, b.endDate),
        );
        if (
          ![...weekdays].some(
            (day) => a.days.includes(day) && b.days.includes(day),
          )
        ) {
          continue;
        }
        return [meetings[left], meetings[right]].map(
          ({ courseCode, meeting }) => ({
            courseCode,
            sectionId: meeting.id,
            days: meeting.schedule.days,
            time: meeting.schedule.time,
          }),
        );
      }
    }
  }
  return null;
}

export function auditPublishedSchedules(timetables) {
  const intervals = new WeakMap();
  let checked = 0;
  let missedConflicts = 0;
  let example = null;
  for (const { courses, hasConflicts } of timetables) {
    if (hasConflicts || courses.length === 0) continue;
    checked++;
    const meetings = [];
    for (const { courseCode, mainComponents, secondaryComponents } of courses) {
      for (const meeting of [
        ...mainComponents,
        ...Object.values(secondaryComponents),
      ]) {
        if (!meeting) continue;
        if (!intervals.has(meeting))
          intervals.set(meeting, meetingInterval(meeting.schedule));
        const interval = intervals.get(meeting);
        if (interval) meetings.push({ courseCode, meeting, interval });
      }
    }
    const conflict = firstConflict(meetings);
    if (conflict) {
      missedConflicts++;
      example ??= conflict;
    }
  }
  return { checked, missedConflicts, example };
}
