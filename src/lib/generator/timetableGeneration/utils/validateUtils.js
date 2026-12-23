import { getTorontoCalendarDate } from "../../calendarDate";
import { parseMeetingDays, parseMeetingTime } from "./timeUtils";
import { getBaseComponentId } from "./componentIDUtils";

const weekdays = ["U", "M", "T", "W", "R", "F", "S"];
const timesOverlap = (start1, end1, start2, end2) =>
  start1 < end2 && start2 < end1;

function hasSharedOccurrence(first, second) {
  const start = Math.max(first.startDate, second.startDate);
  const end = Math.min(first.endDate, second.endDate);
  if (!(start <= end)) return false;

  const sharedDays = first.days.filter(
    (day) => weekdays.includes(day) && second.days.includes(day),
  );
  if (sharedDays.length === 0) return false;

  const firstDate = getTorontoCalendarDate(start);
  const lastDate = getTorontoCalendarDate(end);
  const firstWeekday = firstDate.getUTCDay();
  return sharedDays.some((day) => {
    const daysUntil = (weekdays.indexOf(day) - firstWeekday + 7) % 7;
    const occurrence = new Date(firstDate);
    occurrence.setUTCDate(occurrence.getUTCDate() + daysUntil);
    return occurrence <= lastDate;
  });
}

// Describes the meetings in one course combination, skipping
// components without a concrete time (e.g. fully asynchronous/online sections).
// pinType records how the component would be pinned (MAIN/LAB/TUT/SEM).
export const describeCourseMeetings = (course) =>
  describeMeetingsWithDays(course, parseMeetingDays);

export const describeMeetingsWithDays = (
  course,
  readDays,
  readTime = parseMeetingTime,
) => {
  const meetings = [];
  const taggedComponents = [
    ...course.mainComponents.map((component) => ({
      component,
      pinType: "MAIN",
    })),
    { component: course.secondaryComponents.lab, pinType: "LAB" },
    { component: course.secondaryComponents.tutorial, pinType: "TUT" },
    { component: course.secondaryComponents.seminar, pinType: "SEM" },
  ];

  for (const { component, pinType } of taggedComponents) {
    if (!component) continue;
    const { days, time, startDate, endDate } = component.schedule;
    const interval = readTime(time);
    if (!interval) continue;
    const [startMinute, endMinute] = interval;

    meetings.push({
      courseCode: course.courseCode,
      courseName: course.courseName || "",
      componentId: component.id,
      type: component.type,
      pinType,
      baseComponentId: getBaseComponentId(component.id),
      days: readDays(days),
      time,
      startMinute,
      endMinute,
      startDate,
      endDate,
    });
  }

  return meetings;
};

export const componentsConflict = (comp1, comp2) =>
  timesOverlap(
    comp1.startMinute,
    comp1.endMinute,
    comp2.startMinute,
    comp2.endMinute,
  ) && hasSharedOccurrence(comp1, comp2);

// Collect cross-course overlaps for the fallback dialog and highlights.
export const findTimetableConflicts = (
  allComponents,
  conflictsWith = componentsConflict,
) => {
  const conflicts = [];

  for (let i = 0; i < allComponents.length; i++) {
    for (let j = i + 1; j < allComponents.length; j++) {
      const comp1 = allComponents[i];
      const comp2 = allComponents[j];
      // Components of the same course are expected to be scheduled together and
      // are not treated as user-facing conflicts.
      if (comp1.courseCode === comp2.courseCode) continue;
      if (conflictsWith(comp1, comp2)) {
        conflicts.push({ a: comp1, b: comp2 });
      }
    }
  }

  return conflicts;
};
