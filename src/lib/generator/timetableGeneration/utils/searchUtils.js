import { buildConflictFallback } from "./conflictUtils";
import { combinationBlockCost } from "./combinationUtils";
import {
  componentsConflict,
  describeCourseMeetings,
  findTimetableConflicts,
} from "./validateUtils";

function hasInternalConflict(meetings) {
  return meetings.some((meeting, index) => {
    for (let earlier = 0; earlier < index; earlier++) {
      if (componentsConflict(meeting, meetings[earlier])) return true;
    }
    return false;
  });
}

function crossConflictCount(option, previous) {
  let count = option.conflicts.get(previous);
  if (count !== undefined) return count;

  count = 0;
  for (const meeting of option.meetings) {
    for (const earlier of previous.meetings) {
      if (componentsConflict(meeting, earlier)) count++;
    }
  }
  option.conflicts.set(previous, count);
  return count;
}

export function conflictFallbackOptions(options) {
  const unblocked = options.filter(({ cost }) => cost === 0);
  if (unblocked.length || !options.length) return unblocked;
  return [
    options.reduce((best, option) => (option.cost < best.cost ? option : best)),
  ];
}

export function visitTimetables(
  courseCombinations,
  { timeSlots = {}, onValid, onFallback, resetResults },
) {
  const hasBlocks = Object.values(timeSlots).some((slots) =>
    slots.includes(true),
  );
  const groups = courseCombinations.map((options) =>
    options.map((course, index) => ({
      course,
      index,
      cost: hasBlocks ? combinationBlockCost(course, timeSlots) : 0,
      meetings: describeCourseMeetings(course),
      conflicts: new Map(),
    })),
  );
  const validGroups = groups.map((options) =>
    options.filter(({ meetings }) => !hasInternalConflict(meetings)),
  );
  const picked = new Array(groups.length);
  const courses = new Array(groups.length);
  const indices = new Array(groups.length);
  let validCount = 0;
  let processed = 0;
  let bestCost = 0;

  function crossesEarlierCourse(option, depth) {
    for (let index = 0; index < depth; index++) {
      if (crossConflictCount(option, picked[index]) > 0) return true;
    }
    return false;
  }

  function findValid(candidates, depth, cost) {
    if (depth === groups.length) {
      processed++;
      if (cost < bestCost) {
        bestCost = cost;
        validCount = 0;
        resetResults();
      }
      validCount++;
      onValid(courses, indices);
      return;
    }

    for (const option of candidates[depth]) {
      const total = cost + option.cost;
      if (total > bestCost || crossesEarlierCourse(option, depth)) continue;
      picked[depth] = option;
      courses[depth] = option.course;
      indices[depth] = option.index;
      findValid(candidates, depth + 1, total);
    }
  }

  let minimumConflicts = Infinity;

  function findFallback(candidates, depth, conflicts) {
    if (depth === groups.length) {
      processed++;
      // The fallback highlights cross-course clashes. Internal clashes alone
      // provide no conflicts for its dialog to report.
      if (conflicts === 0) return;
      if (conflicts < minimumConflicts) {
        minimumConflicts = conflicts;
        resetResults();
      }
      onFallback(courses, indices);
      return;
    }

    for (const option of candidates[depth]) {
      let total = conflicts;
      for (let index = 0; index < depth; index++) {
        const previous = picked[index];
        if (option.course.courseCode !== previous.course.courseCode) {
          total += crossConflictCount(option, previous);
        }
        if (total > minimumConflicts) break;
      }
      if (total > minimumConflicts) continue;
      picked[depth] = option;
      courses[depth] = option.course;
      indices[depth] = option.index;
      findFallback(candidates, depth + 1, total);
    }
  }

  const strictGroups = hasBlocks
    ? validGroups.map((options) => options.filter(({ cost }) => cost === 0))
    : validGroups;
  if (strictGroups.every((options) => options.length)) {
    findValid(strictGroups, 0, 0);
  }
  if (
    validCount === 0 &&
    validGroups.some(
      (options, index) => options.length > strictGroups[index].length,
    ) &&
    validGroups.every((options) => options.length)
  ) {
    bestCost = Infinity;
    findValid(validGroups, 0, 0);
  }
  if (validCount > 0)
    return { processed, validCount, overridden: bestCost > 0 };

  let overridden = false;
  if (onFallback) {
    // For the conflict dialog, keep the normal per-course block preference.
    const fallbackGroups = hasBlocks
      ? groups.map(conflictFallbackOptions)
      : groups;
    findFallback(fallbackGroups, 0, 0);
    overridden =
      minimumConflicts < Infinity &&
      fallbackGroups.some(([option]) => option.cost > 0);
  }
  return { processed, validCount, overridden };
}

export function searchTimetables(
  courseCombinations,
  { includeFallback = false, timeSlots } = {},
) {
  const timetables = [];
  const best = [];
  const { processed, overridden } = visitTimetables(courseCombinations, {
    timeSlots,
    onValid: (courses) => timetables.push({ courses: courses.slice() }),
    onFallback: includeFallback
      ? (courses) => best.push(courses.slice())
      : null,
    resetResults: () => {
      timetables.length = 0;
      best.length = 0;
    },
  });
  let fallback = null;
  if (best.length) {
    const meetingsByCourse = new Map(
      courseCombinations
        .flat()
        .map((course) => [course, describeCourseMeetings(course)]),
    );
    fallback = buildConflictFallback(best, (timetable) =>
      findTimetableConflicts(
        timetable.flatMap((course) => meetingsByCourse.get(course)),
      ),
    );
  }
  return { timetables, fallback, processed, overridden };
}
