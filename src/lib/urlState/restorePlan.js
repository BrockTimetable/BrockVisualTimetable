import { getCourse } from "@/lib/generator/fetchData";
import { defaultColorForIndex } from "@/lib/contexts/generator/courseColorPalette";
import { buildDurationLabel, parseCourseLabel } from "./urlStateUtils";

export async function loadPlanCourses(state, signal) {
  const courses = [];
  const missingCourses = [];
  const unavailableCourses = [];
  const colors = {};
  for (const [index, label] of state.c.entries()) {
    const { cleanCourseCode, duration } = parseCourseLabel(label);
    let course;
    try {
      course = await getCourse(cleanCourseCode, state.tt, state.term, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (error.response?.status === 404) missingCourses.push(label);
      else unavailableCourses.push(label);
      continue;
    }
    signal.throwIfAborted();
    if (
      course?.courseCode !== cleanCourseCode ||
      !["sections", "labs", "tutorials", "seminars"].every(
        (key) =>
          Array.isArray(course[key]) &&
          course[key].every(
            (section) => section?.id != null && section.schedule,
          ),
      )
    ) {
      unavailableCourses.push(label);
      continue;
    }
    const durationLabel = buildDurationLabel(course, duration);
    if (!durationLabel) {
      missingCourses.push(label);
      continue;
    }
    courses.push({ label, course, duration, durationLabel });
    colors[cleanCourseCode] =
      state.col?.[cleanCourseCode] ?? defaultColorForIndex(index);
  }

  return { courses, colors, missingCourses, unavailableCourses };
}
