import eventBus from "@/lib/eventBus";
import {
  getCourseSignature,
  getViewRangeSeconds,
} from "@/components/generator/Calendar/utils/calendarViewUtils";
import {
  createMetricsCalculator,
  matchesHardPreferences,
  scoreSchedule,
} from "@/lib/webmcp/scheduleOptions";
import { buildConflictData } from "./utils/conflictUtils";
import {
  courseSelectionKey,
  readTimetableSelection,
} from "@/lib/urlState/timetableSelection";
import { resolveLegacyLinkSelection } from "./legacyLinkSelection";
import { generateSingleCourseCombinations } from "./utils/combinationUtils";
import { visitTimetables } from "./utils/searchUtils";
import { createTimetableScorer } from "./utils/sortUtils";
import {
  describeCourseMeetings,
  findTimetableConflicts,
} from "./utils/validateUtils";
import {
  choiceIndices,
  coursesAt,
  createPackedTimetables,
  packedBuffers,
} from "./packedTimetables";

export function generatePacked({ courses, timeSlots, pins, sort, preview }) {
  let overridden = false;
  const onOverride = () => {
    overridden = true;
  };
  eventBus.on("overridden", onOverride);
  let groups;
  try {
    groups = courses.map((course) =>
      generateSingleCourseCombinations(course, timeSlots, {
        pinnedComponents: pins,
        emitOverride: !preview,
        markPinned: !preview,
      }),
    );
  } finally {
    eventBus.off("overridden", onOverride);
  }
  const missing = groups.some((group) => group.length === 0);
  const packed = createPackedTimetables(missing ? [] : groups);
  let processed = 0;
  let validCount = 0;
  if (missing) {
    if (!preview) packed.add([]);
  } else {
    processed = visitTimetables(groups, {
      onValid: (_, indices) => {
        validCount++;
        packed.add(indices);
      },
      onFallback: preview ? null : (_, indices) => packed.add(indices),
      resetFallback: () => packed.clear(),
    });
  }
  const data = packed.finish();
  data.hasConflicts = !missing && validCount === 0 && data.length > 0;
  let conflictInfo = null;
  if (data.hasConflicts) {
    const { involvedCourses, pairs, pinTargets } = buildConflictData(
      findTimetableConflicts(
        coursesAt(data, 0).flatMap(describeCourseMeetings),
      ),
    );
    conflictInfo = { involvedCourses, pairs, pinTargets };
  }
  const scorer =
    !data.hasConflicts && validCount > 1 && createTimetableScorer(sort);
  if (scorer) {
    const gaps = new Float64Array(data.length);
    const days = new Uint8Array(data.length);
    const order = new Uint32Array(data.length);
    for (let index = 0; index < data.length; index++) {
      const { waitingTime, classDays } = scorer(coursesAt(data, index));
      gaps[index] = waitingTime;
      days[index] = classDays;
      order[index] = index;
    }
    order.sort((a, b) => gaps[a] - gaps[b] || days[a] - days[b]);
    data.order = order;
  }
  return {
    data,
    overridden,
    conflictInfo,
    validCount,
    processed,
  };
}

function narrowToView(data, indices, range, preferredRow) {
  if (!range) return indices;
  const seconds = getViewRangeSeconds(range);
  const ids = new Map();
  const signatures = data.groups.map((group) =>
    group.map((course) => {
      const signature = getCourseSignature(course, seconds);
      if (signature === null) return 0;
      if (!ids.has(signature)) ids.set(signature, ids.size + 1);
      return ids.get(signature);
    }),
  );
  const distinctCourses = new Set(
    data.groups.map(([course]) => course.courseCode),
  );
  const signaturesCanSwap = distinctCourses.size !== data.groups.length;
  if (
    distinctCourses.size === data.groups.length &&
    signatures.every((group) => new Set(group).size === group.length)
  ) {
    return indices;
  }
  const length = indices?.length ?? data.length;
  const visible = new Uint32Array(length);
  const seen = new Set();
  const signaturesForRow = [];
  function signatureFor(row) {
    const choices = choiceIndices(data, row);
    signaturesForRow.length = 0;
    for (let col = 0; col < choices.length; col++) {
      const signature = signatures[col][choices[col]];
      if (signature) signaturesForRow.push(signature);
    }
    if (signaturesCanSwap) {
      signaturesForRow.sort((a, b) => a - b);
    }
    return signaturesForRow.join(",");
  }
  const preferredSignature =
    preferredRow === undefined ? null : signatureFor(preferredRow);
  let count = 0;
  for (let index = 0; index < length; index++) {
    const row = indices ? indices[index] : index;
    const signature = signatureFor(row);
    if (!seen.has(signature)) {
      seen.add(signature);
      visible[count++] = signature === preferredSignature ? preferredRow : row;
    }
  }
  return count === length ? indices : visible.slice(0, count);
}

export function queryPacked({
  data,
  indices,
  range,
  preferences,
  preferredRow,
}) {
  let order = indices;
  let matchingCount = indices?.length ?? data.length;
  if (preferences) {
    const metricsFor = createMetricsCalculator();
    const gaps = new Float64Array(data.length);
    const scores = new Float64Array(data.length);
    const ranked = new Uint32Array(matchingCount);
    let count = 0;
    for (let index = 0; index < matchingCount; index++) {
      const row = indices ? indices[index] : index;
      const metrics = metricsFor({ courses: coursesAt(data, row) });
      if (!matchesHardPreferences(metrics, preferences.hard || {})) continue;
      gaps[row] = metrics.totalGapMinutes;
      scores[row] = scoreSchedule(metrics, preferences);
      ranked[count++] = row;
    }
    order = ranked.subarray(0, count);
    order.sort((a, b) => scores[b] - scores[a] || gaps[a] - gaps[b]);
    matchingCount = count;
  }
  return {
    indices: narrowToView(
      data,
      order,
      range,
      preferences ? undefined : preferredRow,
    ),
    matchingCount,
  };
}

export function findPackedSelection({ data, indices, range, selection }) {
  const keys = readTimetableSelection(selection);
  if (keys?.length !== data.groups.length) return { index: -1 };
  const selected = new Set(keys);
  const matches = data.groups.map((group) =>
    group.map((course) => selected.has(courseSelectionKey(course))),
  );
  if (matches.some((group) => !group.includes(true))) return { index: -1 };
  const length = indices?.length ?? data.length;
  for (let index = 0; index < length; index++) {
    const row = indices?.[index] ?? index;
    const choices = choiceIndices(data, row);
    if (!choices.every((choice, column) => matches[column][choice])) continue;
    const view = narrowToView(data, indices, range, row);
    return {
      index: view?.indexOf(row) ?? index,
      indices: view,
      preferredRow: row,
    };
  }
  return { index: -1 };
}

export function runWorkerOperation(operation, payload) {
  if (operation === "generate") {
    const result = generatePacked(payload);
    return [result, packedBuffers(result.data)];
  }
  if (operation === "legacySelection")
    return [resolveLegacyLinkSelection(payload), []];
  const result =
    operation === "select"
      ? findPackedSelection(payload)
      : queryPacked(payload);
  return [result, result.indices ? [result.indices.buffer] : []];
}
