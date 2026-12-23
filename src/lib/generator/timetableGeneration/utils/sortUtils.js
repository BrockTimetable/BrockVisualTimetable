import { parseMeetingDays } from "./timeUtils";
import { describeMeetingsWithDays } from "./validateUtils";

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

  let firstStart = Infinity;
  let lastStart = -Infinity;
  let lastEnd = 0;
  let occupiedMinutes = 0;
  for (const { startMinute, endMinute } of slots) {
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
  readDays = parseMeetingDays,
  readTime,
) {
  const rankWaiting = sortOption === "sortByWaitingTime";
  if (!rankWaiting && sortOption !== "minimizeClassDays") return null;

  const courseScores = new WeakMap();
  const days = new Set();
  const daySlots = new Map();
  function getCourseScore(course) {
    let score = courseScores.get(course);
    if (!score) {
      score = {
        days: getClassDays(course, readDays),
        meetings: rankWaiting
          ? describeMeetingsWithDays(course, readDays, readTime)
          : [],
      };
      courseScores.set(course, score);
    }
    return score;
  }

  return (courses) => {
    days.clear();
    for (const course of courses) {
      const score = getCourseScore(course);
      for (const day of score.days) days.add(day);
      for (const meeting of score.meetings) {
        for (const day of meeting.days) {
          let slots = daySlots.get(day);
          if (!slots) {
            slots = [];
            daySlots.set(day, slots);
          }
          slots.push(meeting);
        }
      }
    }
    return {
      waitingTime: rankWaiting ? calculateWaitingTime(daySlots) : 0,
      classDays: days.size,
    };
  };
}

export function sortTimetables(timetables, sortOption, readDays, readTime) {
  const score = createTimetableScorer(sortOption, readDays, readTime);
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
