import { buildConflictFallback } from "./conflictUtils";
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

export function visitTimetables(
  courseCombinations,
  { onValid, onFallback, resetFallback },
) {
  const groups = courseCombinations.map((options) =>
    options.map((course, index) => ({
      course,
      index,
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

  function crossesEarlierCourse(option, depth) {
    for (let index = 0; index < depth; index++) {
      if (crossConflictCount(option, picked[index]) > 0) return true;
    }
    return false;
  }

  function findValid(depth) {
    if (depth === groups.length) {
      processed++;
      validCount++;
      onValid(courses, indices);
      return;
    }

    for (const option of validGroups[depth]) {
      if (crossesEarlierCourse(option, depth)) continue;
      picked[depth] = option;
      courses[depth] = option.course;
      indices[depth] = option.index;
      findValid(depth + 1);
    }
  }

  let minimumConflicts = Infinity;

  function findFallback(depth, conflicts) {
    if (depth === groups.length) {
      processed++;
      // The fallback highlights cross-course clashes. Internal clashes alone
      // provide no conflicts for its dialog to report.
      if (conflicts === 0) return;
      if (conflicts < minimumConflicts) {
        minimumConflicts = conflicts;
        resetFallback();
      }
      onFallback(courses, indices);
      return;
    }

    for (const option of groups[depth]) {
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
      findFallback(depth + 1, total);
    }
  }

  findValid(0);
  if (onFallback && validCount === 0) findFallback(0, 0);
  return processed;
}

export function searchTimetables(
  courseCombinations,
  { includeFallback = false } = {},
) {
  const timetables = [];
  const best = [];
  const processed = visitTimetables(courseCombinations, {
    onValid: (courses) => timetables.push({ courses: courses.slice() }),
    onFallback: includeFallback
      ? (courses) => best.push(courses.slice())
      : null,
    resetFallback: () => {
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
  return { timetables, fallback, processed };
}
