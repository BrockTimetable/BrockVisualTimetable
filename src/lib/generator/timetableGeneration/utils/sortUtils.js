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

function calculateWaitingTime(daySlots) {
  let minutes = 0;
  for (const slots of daySlots.values()) {
    if (slots.length < 2) continue;
    slots.sort((a, b) => a.startSlot - b.startSlot);
    for (let index = 1; index < slots.length; index++) {
      minutes += (slots[index].startSlot - slots[index - 1].endSlot) * 30;
    }
  }
  return minutes;
}

export function createTimetableScorer(sortOption, readDays = parseMeetingDays) {
  const rankWaiting = sortOption === "sortByWaitingTime";
  if (!rankWaiting && sortOption !== "minimizeClassDays") return null;

  const courseScores = new WeakMap();
  function getCourseScore(course) {
    let score = courseScores.get(course);
    if (!score) {
      score = {
        days: getClassDays(course, readDays),
        meetings: rankWaiting ? describeMeetingsWithDays(course, readDays) : [],
      };
      courseScores.set(course, score);
    }
    return score;
  }

  return (courses) => {
    const days = new Set();
    const daySlots = new Map();
    for (const course of courses) {
      const score = getCourseScore(course);
      for (const day of score.days) days.add(day);
      for (const meeting of score.meetings) {
        for (const day of meeting.days) {
          if (!daySlots.has(day)) daySlots.set(day, []);
          daySlots.get(day).push(meeting);
        }
      }
    }
    return {
      waitingTime: rankWaiting ? calculateWaitingTime(daySlots) : 0,
      classDays: days.size,
    };
  };
}

export function sortTimetables(timetables, sortOption, readDays) {
  const score = createTimetableScorer(sortOption, readDays);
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
