import { getBaseComponentId } from "@/lib/generator/timetableGeneration/utils/componentIDUtils";

const sectionId = (component) => getBaseComponentId(component?.id) ?? "";

export function courseSelectionKey(course) {
  const { lab, tutorial, seminar } = course.secondaryComponents ?? {};
  const main = [...new Set(course.mainComponents.map(sectionId))]
    .sort()
    .join("+");
  return [
    course.courseCode,
    main,
    sectionId(lab),
    sectionId(tutorial),
    sectionId(seminar),
  ].join(":");
}

export function timetableSelectionKey(timetable) {
  if (!timetable?.courses?.length) return undefined;
  return JSON.stringify(timetable.courses.map(courseSelectionKey).sort());
}

export function readTimetableSelection(key) {
  try {
    const courses = JSON.parse(key);
    return Array.isArray(courses) &&
      courses.length &&
      courses.every((course) => typeof course === "string")
      ? courses
      : null;
  } catch {
    return null;
  }
}
