import { parseMeetingDays } from "./timeUtils";
import { describeMeetingsWithDays } from "./validateUtils";
import {
  createMeetingDateReader,
  meetingWeekRange,
  visitRecurringGaps,
} from "./recurringGaps";

function getClassDays(course, readDays) {
  const components = [
    ...course.mainComponents,
    course.secondaryComponents.lab,
    course.secondaryComponents.tutorial,
    course.secondaryComponents.seminar,
  ];
  return new Set(
    components.flatMap((component) => readDays(component?.schedule.days || "")),
  );
}

function calculateDayGap(slots) {
  if (slots.length < 2) return 0;

  const { firstWeek, lastWeek } = slots[0];
  let firstStart = Infinity;
  let lastStart = -Infinity;
  let lastEnd = 0;
  let occupiedMinutes = 0;
  for (const slot of slots) {
    if (slot.firstWeek !== firstWeek || slot.lastWeek !== lastWeek) {
      let minutes = 0;
      visitRecurringGaps(slots, (gap) => {
        minutes += gap;
      });
      return minutes;
    }
    const { startMinute, endMinute } = slot;
    firstStart = Math.min(firstStart, startMinute);
    if (startMinute >= lastStart) {
      lastStart = startMinute;
      lastEnd = endMinute;
    }
    occupiedMinutes += endMinute - startMinute;
  }

  // Summing the adjacent gaps equals the day's span minus the total meeting
  // time. For equal starts, the last meeting follows the original stable sort.
  if (Number.isFinite(occupiedMinutes)) {
    return lastEnd - firstStart - occupiedMinutes;
  }

  // Preserve the existing comparison for incomplete time slots.
  slots.sort((a, b) => a.startMinute - b.startMinute);
  let minutes = 0;
  for (let index = 1; index < slots.length; index++) {
    minutes += slots[index].startMinute - slots[index - 1].endMinute;
  }
  return minutes;
}

function calculateWaitingTime(daySlots) {
  let minutes = 0;
  for (const slots of daySlots.values()) {
    minutes += calculateDayGap(slots);
    slots.length = 0;
  }
  return minutes;
}

export function createTimetableScorer(
  sortOption,
  { readDays = parseMeetingDays, readTime, legacyRanking = false } = {},
) {
  const rankWaiting = sortOption === "sortByWaitingTime";
  if (!rankWaiting && sortOption !== "minimizeClassDays") return null;

  const courseScores = new WeakMap();
  const days = new Set();
  const daySlots = new Map();
  const readDate = createMeetingDateReader();
  function getCourseScore(course) {
    let score = courseScores.get(course);
    if (!score) {
      const meetings = rankWaiting
        ? describeMeetingsWithDays(course, readDays, readTime)
        : [];
      const slots = [];
      for (const meeting of meetings) {
        const { startMinute, endMinute } = meeting;
        const startDay = legacyRanking
          ? -Infinity
          : readDate(meeting.startDate, -Infinity);
        const endDay = legacyRanking
          ? Infinity
          : readDate(meeting.endDate, Infinity);
        for (const day of meeting.days) {
          const [firstWeek, lastWeek] = meetingWeekRange(day, startDay, endDay);
          if (firstWeek <= lastWeek) {
            slots.push({ day, startMinute, endMinute, firstWeek, lastWeek });
          }
        }
      }
      score = { days: getClassDays(course, readDays), slots };
      courseScores.set(course, score);
    }
    return score;
  }

  return (courses) => {
    days.clear();
    for (const course of courses) {
      const score = getCourseScore(course);
      for (const day of score.days) days.add(day);
      for (const slot of score.slots) {
        let slots = daySlots.get(slot.day);
        if (!slots) {
          slots = [];
          daySlots.set(slot.day, slots);
        }
        slots.push(slot);
      }
    }
    return {
      waitingTime: rankWaiting ? calculateWaitingTime(daySlots) : 0,
      classDays: days.size,
    };
  };
}

export function sortTimetables(timetables, sortOption, options) {
  const score = createTimetableScorer(sortOption, options);
  if (!score) return timetables;
  const ranked = timetables.map((timetable) => ({
    timetable,
    ...score(timetable.courses),
  }));
  ranked.sort((first, second) => {
    const waitingTimeDiff = first.waitingTime - second.waitingTime;
    return waitingTimeDiff !== 0
      ? waitingTimeDiff
      : first.classDays - second.classDays;
  });
  return ranked.map(({ timetable }) => timetable);
}
