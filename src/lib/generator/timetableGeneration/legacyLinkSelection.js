import { getVisibleTimetables } from "@/components/generator/Calendar/utils/calendarViewUtils";
import { timetableSelectionKey } from "@/lib/urlState/timetableSelection";
import { generateLegacyCourseCombinations } from "./utils/legacyCourseCombinations";
import { sortTimetables } from "./utils/sortUtils";
import {
  describeMeetingsWithDays,
  findTimetableConflicts,
} from "./utils/validateUtils";
import { legacyMeetingMinutes } from "./utils/timeUtils";

// v2/v3 links refer to a position in the results from deployed revision
// 726e94c. Keep its cutoff, clash checks, weekday parsing and iteration order.
const candidateLimit = 50000;
const legacyDays = (days) =>
  days.includes(" ")
    ? days.split(" ").filter(Boolean)
    : days.replace(/\s/g, "").split("");

const legacyComponentsConflict = (first, second) =>
  first.startMinute < second.endMinute &&
  second.startMinute < first.endMinute &&
  first.startDate <= second.endDate &&
  second.startDate <= first.endDate &&
  first.days.some((day) => second.days.includes(day));

function legacySecondaries(...groups) {
  if (groups.reduce((size, group) => size * group.length, 1) > candidateLimit) {
    return [];
  }
  let rows = [[]];
  let processed = 0;
  for (const group of groups) {
    const next = [];
    for (const item of group) {
      for (const row of rows) {
        next.push([...row, item]);
        if (++processed === candidateLimit) return next;
      }
    }
    rows = next;
  }
  return rows;
}

export function resolveLegacyLinkSelection({
  courses,
  timeSlots,
  pins,
  sort,
  range,
  index,
}) {
  const meetings = new Map();
  const groups = courses.map((course) =>
    generateLegacyCourseCombinations(course, timeSlots, {
      pinnedComponents: pins,
      combineSecondaries: legacySecondaries,
    }).map((option) => {
      meetings.set(
        option,
        describeMeetingsWithDays(option, legacyDays, legacyMeetingMinutes),
      );
      return option;
    }),
  );
  if (groups.some((group) => !group.length)) return null;

  const picked = [];
  const valid = [];
  const fallback = [];
  let visited = 0;
  let fewest = Infinity;

  function visit(depth) {
    if (depth < groups.length) {
      for (const option of groups[depth]) {
        picked[depth] = option;
        visit(depth + 1);
        if (visited === candidateLimit) return;
      }
      return;
    }
    visited++;
    const components = picked.flatMap((option) => meetings.get(option));
    const clashes = components.some((component, i) => {
      for (let j = 0; j < i; j++) {
        if (legacyComponentsConflict(components[j], component)) return true;
      }
      return false;
    });
    if (!clashes) {
      valid.push({ courses: picked.slice() });
      return;
    }
    if (valid.length) return;
    const count = findTimetableConflicts(
      components,
      legacyComponentsConflict,
    ).length;
    if (count === 0 || count > fewest) return;
    if (count < fewest) {
      fewest = count;
      fallback.length = 0;
    }
    fallback.push({ courses: picked.slice() });
  }

  visit(0);
  const ordered = valid.length
    ? sortTimetables(valid, sort, {
        readDays: legacyDays,
        readTime: legacyMeetingMinutes,
        legacyRanking: true,
      })
    : fallback;
  const visible = getVisibleTimetables(ordered, range);
  const selected = Math.min(index, ordered.length - 1);
  return timetableSelectionKey(visible[selected] ?? visible[0]) ?? null;
}
