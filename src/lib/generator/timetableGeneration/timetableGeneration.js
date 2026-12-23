import { generateSingleCourseCombinations } from "./utils/combinationUtils";
import {
  emitNoValidTimetablesFound,
  emitTimetableConflict,
  emitTimetableOverridden,
  clearConflictFlag,
  clearOverriddenFlag,
  sortTimetableIndexReset,
} from "./utils/UIEventsUtils";

import { searchTimetables } from "./utils/searchUtils";
import { sortTimetables } from "./utils/sortUtils";
import { getCourseData } from "../courseData";
import { getTimeSlots } from "../timeSlots";
import { getPinnedComponents } from "../pinnedComponents";

let validTimetables = [];
let previousSortOption = "default";

let performanceMetrics = {
  generationStartTime: 0,
  generationEndTime: 0,
  totalCombinationsProcessed: 0,
  validTimetablesFound: 0,
};

export const generateTimetables = (
  sortOption,
  { notifyNoResults = true } = {},
) => {
  clearOverriddenFlag();
  previousSortOption = sortTimetableIndexReset(sortOption, previousSortOption);
  performanceMetrics = {
    generationStartTime: 0,
    generationEndTime: 0,
    totalCombinationsProcessed: 0,
    validTimetablesFound: 0,
  };

  validTimetables = [];
  const courseData = getCourseData();
  const courses = Object.values(courseData);
  const timeSlots = getTimeSlots();

  performanceMetrics.generationStartTime = performance.now();

  try {
    if (courses.length === 0) {
      clearConflictFlag();
      return;
    }

    const allCourseCombinations = courses.map((course) =>
      generateSingleCourseCombinations(course),
    );

    if (
      allCourseCombinations.some((combinations) => combinations.length === 0)
    ) {
      clearConflictFlag();
      if (notifyNoResults) emitNoValidTimetablesFound();
      return;
    }

    const { timetables, fallback, processed, overridden } = searchTimetables(
      allCourseCombinations,
      { includeFallback: true, timeSlots },
    );
    performanceMetrics.totalCombinationsProcessed = processed;
    performanceMetrics.validTimetablesFound = timetables.length;
    validTimetables = sortTimetables(timetables, sortOption);
    if (overridden) emitTimetableOverridden();

    if (fallback) {
      validTimetables = fallback.timetables;
      emitTimetableConflict(fallback.conflictInfo);
    } else {
      clearConflictFlag();
      if (notifyNoResults && validTimetables.length === 0)
        emitNoValidTimetablesFound();
    }
  } finally {
    performanceMetrics.generationEndTime = performance.now();
  }
};

export const getValidTimetables = () => validTimetables;

// Generates a read-only what-if result for WebMCP. Unlike generateTimetables,
// it neither changes the visible result list nor emits UI events.
export const previewTimetables = (additionalCourses, additionalPins = []) => {
  const courses = [...Object.values(getCourseData()), ...additionalCourses];
  const options = {
    pinnedComponents: [...getPinnedComponents(), ...additionalPins],
    markPinned: false,
  };
  const combinations = courses.map((course) =>
    generateSingleCourseCombinations(course, options),
  );
  if (
    combinations.some((courseCombinations) => courseCombinations.length === 0)
  )
    return { timetables: [], overridden: false };

  const { timetables, overridden } = searchTimetables(combinations, {
    timeSlots: getTimeSlots(),
  });
  return { timetables, overridden };
};

export const getGenerationPerformance = () => {
  const {
    generationStartTime,
    generationEndTime,
    totalCombinationsProcessed,
    validTimetablesFound,
  } = performanceMetrics;

  return {
    generationStartTime,
    generationEndTime,
    totalCombinationsProcessed,
    validTimetablesFound,
  };
};
