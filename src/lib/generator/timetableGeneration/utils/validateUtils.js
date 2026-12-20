import { parseMeetingDays, timeToSlot } from "./timeUtils";
import { getBaseComponentId } from "./componentIDUtils";

const dateRangesOverlap = (start1, end1, start2, end2) =>
  start1 <= end2 && start2 <= end1;
const timeSlotsOverlap = (start1, end1, start2, end2) =>
  start1 < end2 && start2 < end1;

// Describes the meetings in one course combination, skipping
// components without a concrete time (e.g. fully asynchronous/online sections).
// pinType records how the component would be pinned (MAIN/LAB/TUT/SEM).
export const describeCourseMeetings = (course) =>
  describeMeetingsWithDays(course, parseMeetingDays);

export const describeMeetingsWithDays = (course, readDays) => {
  const timeRegex = /[a-zA-Z]/;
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
    if (!time || timeRegex.test(time)) continue;

    const [startSlot, endSlot] = time
      .split("-")
      .map((t) => timeToSlot(t.trim()));

    meetings.push({
      courseCode: course.courseCode,
      courseName: course.courseName || "",
      componentId: component.id,
      type: component.type,
      pinType,
      baseComponentId: getBaseComponentId(component.id),
      days: readDays(days),
      time,
      startSlot,
      endSlot,
      startDate,
      endDate,
    });
  }

  return meetings;
};

export const componentsConflict = (comp1, comp2) =>
  timeSlotsOverlap(
    comp1.startSlot,
    comp1.endSlot,
    comp2.startSlot,
    comp2.endSlot,
  ) &&
  dateRangesOverlap(
    comp1.startDate,
    comp1.endDate,
    comp2.startDate,
    comp2.endDate,
  ) &&
  comp1.days.some((day) => comp2.days.includes(day));

// Collect cross-course overlaps for the fallback dialog and highlights.
export const findTimetableConflicts = (allComponents) => {
  const conflicts = [];

  for (let i = 0; i < allComponents.length; i++) {
    for (let j = i + 1; j < allComponents.length; j++) {
      const comp1 = allComponents[i];
      const comp2 = allComponents[j];
      // Components of the same course are expected to be scheduled together and
      // are not treated as user-facing conflicts.
      if (comp1.courseCode === comp2.courseCode) continue;
      if (componentsConflict(comp1, comp2)) {
        conflicts.push({ a: comp1, b: comp2 });
      }
    }
  }

  return conflicts;
};
