import { getBaseComponentId } from "@/lib/generator/timetableGeneration/utils/componentIDUtils";

// Calculate navigation date based on start date and day of week
export const calculateNavigationDate = (startDate) => {
  const dayOfWeek = startDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  let navigationDate = new Date(startDate);

  // If classes start on Tuesday-Saturday, navigate to the following week
  // so we can see the full recurring pattern (Monday-Friday)
  if (dayOfWeek >= 2 && dayOfWeek <= 6) {
    // Add days to get to the Monday of the following week
    const daysToAdd = 8 - dayOfWeek; // Days until next Monday
    navigationDate.setDate(navigationDate.getDate() + daysToAdd);
  } else {
    // If classes start on Sunday or Monday, navigate to the Monday of that week
    const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    navigationDate.setDate(navigationDate.getDate() - daysToSubtract);
  }

  return navigationDate;
};

export function getDurationViewRange(duration) {
  const startUnix = Number(duration?.split("-")[0]);
  if (!Number.isFinite(startUnix) || startUnix <= 0) return null;
  const start = calculateNavigationDate(new Date(startUnix * 1000));
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

export const getViewRangeSeconds = (viewRange) => {
  if (!viewRange?.start || !viewRange?.end) {
    return null;
  }

  return {
    start: Math.floor(viewRange.start.getTime() / 1000),
    end: Math.floor((viewRange.end.getTime() - 1) / 1000),
  };
};

const doesComponentOverlapRange = (component, range) => {
  if (!range) return true;

  const { startDate, endDate } = component.schedule || {};
  if (startDate == null || endDate == null) {
    return true;
  }

  return startDate <= range.end && endDate >= range.start;
};

const buildComponentSignature = (component, type, range) => {
  if (!component || !component.schedule) return null;
  if (!doesComponentOverlapRange(component, range)) return null;

  const baseId = getBaseComponentId(component.id);
  const duration = component.schedule.duration ?? "";
  return `${type}:${baseId}:${duration}`;
};

export const getCourseSignature = (course, range) => {
  const componentSignatures = [];

  for (const component of course.mainComponents || []) {
    const signature = buildComponentSignature(component, "MAIN", range);
    if (signature) componentSignatures.push(signature);
  }

  const { lab, tutorial, seminar } = course.secondaryComponents || {};
  const labSignature = buildComponentSignature(lab, "LAB", range);
  const tutorialSignature = buildComponentSignature(tutorial, "TUT", range);
  const seminarSignature = buildComponentSignature(seminar, "SEM", range);
  if (labSignature) componentSignatures.push(labSignature);
  if (tutorialSignature) componentSignatures.push(tutorialSignature);
  if (seminarSignature) componentSignatures.push(seminarSignature);
  if (componentSignatures.length === 0) return null;

  return `${course.courseCode}|${componentSignatures.sort().join(",")}`;
};

const buildTimetableSignature = (timetable, courseSignature) => {
  if (!timetable?.courses) return null;
  const courseSignatures = [];
  for (const course of timetable.courses) {
    const signature = courseSignature(course);
    if (signature) courseSignatures.push(signature);
  }
  if (courseSignatures.length === 0) {
    return "no-visible-courses";
  }

  return courseSignatures.sort().join("||");
};

export const getVisibleTimetableSignature = (timetable, viewRange) => {
  if (!viewRange) return null;
  const range = getViewRangeSeconds(viewRange);
  return buildTimetableSignature(timetable, (course) =>
    getCourseSignature(course, range),
  );
};

export const getVisibleCandidates = (candidates, viewRange) => {
  if (!Array.isArray(candidates)) return [];
  if (!viewRange) return candidates;

  const uniqueSignatures = new Set();
  const visibleCandidates = [];
  const range = getViewRangeSeconds(viewRange);
  const courseIds = new WeakMap();
  const signatureIds = new Map();

  const getCourseId = (course) => {
    let id = courseIds.get(course);
    if (id === undefined) {
      const signature = getCourseSignature(course, range);
      if (!signatureIds.has(signature)) {
        signatureIds.set(
          signature,
          signature === null ? null : signatureIds.size,
        );
      }
      id = signatureIds.get(signature);
      courseIds.set(course, id);
    }
    return id;
  };

  for (const candidate of candidates) {
    const timetable = candidate?.timetable || candidate;
    if (!timetable?.courses) {
      visibleCandidates.push(candidate);
      continue;
    }

    const ids = [];
    for (const course of timetable.courses) {
      const id = getCourseId(course);
      if (id !== null) ids.push(id);
    }
    const signature = ids.sort((a, b) => a - b).join(",");
    if (!uniqueSignatures.has(signature)) {
      uniqueSignatures.add(signature);
      visibleCandidates.push(candidate);
    }
  }

  return visibleCandidates;
};

export const getVisibleTimetables = (timetables, viewRange) =>
  getVisibleCandidates(timetables, viewRange);

// Get calendar view notification message
export const getCalendarViewNotificationMessage = (startDate) => {
  return (
    "Calendar View: " +
    startDate.toLocaleString("default", {
      month: "long",
      year: "numeric",
    })
  );
};
