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

const getViewRangeSeconds = (viewRange) => {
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

export const getVisibleTimetableSignature = (timetable, viewRange) => {
  if (!timetable?.courses || !viewRange) {
    return null;
  }

  const range = getViewRangeSeconds(viewRange);
  const courseSignatures = [];

  timetable.courses.forEach((course) => {
    const componentSignatures = [];

    if (course.mainComponents) {
      course.mainComponents.forEach((component) => {
        const signature = buildComponentSignature(component, "MAIN", range);
        if (signature) componentSignatures.push(signature);
      });
    }

    if (course.secondaryComponents) {
      const { lab, tutorial, seminar } = course.secondaryComponents;
      const labSignature = buildComponentSignature(lab, "LAB", range);
      const tutSignature = buildComponentSignature(tutorial, "TUT", range);
      const semSignature = buildComponentSignature(seminar, "SEM", range);

      if (labSignature) componentSignatures.push(labSignature);
      if (tutSignature) componentSignatures.push(tutSignature);
      if (semSignature) componentSignatures.push(semSignature);
    }

    if (componentSignatures.length > 0) {
      componentSignatures.sort();
      courseSignatures.push(
        `${course.courseCode}|${componentSignatures.join(",")}`,
      );
    }
  });

  if (courseSignatures.length === 0) {
    return "no-visible-courses";
  }

  courseSignatures.sort();
  return courseSignatures.join("||");
};

export const getVisibleCandidates = (candidates, viewRange) => {
  if (!Array.isArray(candidates)) return [];
  if (!viewRange) return candidates;

  const uniqueSignatures = new Set();
  const visibleCandidates = [];

  candidates.forEach((candidate) => {
    const timetable = candidate.timetable || candidate;
    const signature = getVisibleTimetableSignature(timetable, viewRange);
    if (signature == null) {
      visibleCandidates.push(candidate);
      return;
    }

    if (!uniqueSignatures.has(signature)) {
      uniqueSignatures.add(signature);
      visibleCandidates.push(candidate);
    }
  });

  return visibleCandidates;
};

export const getVisibleTimetables = (timetables, viewRange) =>
  Array.isArray(timetables)
    ? getVisibleCandidates(
        timetables.map((timetable) => ({ timetable })),
        viewRange,
      ).map(({ timetable }) => timetable)
    : [];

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
