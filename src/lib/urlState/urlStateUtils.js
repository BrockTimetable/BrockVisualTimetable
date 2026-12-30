import { encodeState } from "./urlEncoder";
import { defaultColorForIndex } from "@/lib/contexts/generator/courseColorPalette";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { timetableSelectionKey } from "./timetableSelection";

/*
Shared links preserve the user's constraints and selected sections, allowing
the recipient to browse other options without changing the explicit pins.
*/

// Persist only explicit section pins. Course duration requirements are already
// represented by the course labels (e.g. "COSC 1P02 D2").
export function extractPinnedSectionIds(
  pinnedComponents = getPinnedComponents(),
) {
  const sectionPinTypes = new Set(["MAIN", "LAB", "TUT", "SEM"]);
  const ids = new Set();
  pinnedComponents.forEach((pin) => {
    const [, type, id] = pin.trim().split(/\s+/);
    if (sectionPinTypes.has(type) && /^\d+$/.test(id || "")) ids.add(id);
  });
  return [...ids];
}

// Reconstruct full pin strings ("COSC1P02 MAIN 3591102") from bare section IDs
// by looking each one up in the already-fetched course data.
export function buildPinStringsFromIds(sectionIds, courses) {
  const idMap = new Map();
  const types = {
    sections: "MAIN",
    labs: "LAB",
    tutorials: "TUT",
    seminars: "SEM",
  };
  for (const { course, duration } of courses) {
    for (const [key, type] of Object.entries(types)) {
      for (const section of course[key]) {
        if (section.schedule.duration === duration) {
          idMap.set(
            String(section.id),
            `${course.courseCode} ${type} ${section.id}`,
          );
        }
      }
    }
  }

  const pinStrings = [];
  const missingPinIds = [];
  sectionIds.forEach((id) => {
    const match = idMap.get(String(id));
    if (match) {
      pinStrings.push(match);
    } else {
      missingPinIds.push(id);
    }
  });
  return { pinStrings, missingPinIds };
}

// "COSC 1P02 D2" -> { cleanCourseCode: "COSC1P02", duration: "2" }
export function parseCourseLabel(label) {
  const parts = label.trim().split(" ");
  return {
    cleanCourseCode: parts[0] + parts[1],
    duration: parts[2].substring(1),
  };
}

// Builds the "<startUnix>-<endUnix>-<code>" duration label for a freshly fetched
// course, matching how InputFormTopComponent derives it on a normal add. Returns
// null if the course has no section for that duration code.
export function buildDurationLabel(courseData, durationCode) {
  for (const key in courseData.sections) {
    const section = courseData.sections[key];
    if (section.schedule.duration === durationCode) {
      return `${section.schedule.startDate}-${section.schedule.endDate}-${durationCode}`;
    }
  }
  return null;
}

export function createPlanState({
  addedCourses,
  sortOption,
  currentTimetableIndex,
  currentTimetable,
  timetableType,
  term,
  timeBlockEvents,
  selectedDuration,
  courseColors,
}) {
  const sortMap = { sortByWaitingTime: "w", minimizeClassDays: "d" };

  // Only the duration *code* is stored; the date range is rebuilt from course
  // data on restore. "1725321600-1732924800-2" -> "2".
  const durationCode = selectedDuration
    ? selectedDuration.split("-")[2] || ""
    : "";

  // Only persist colors the user actually changed: default palette colors are
  // re-derived from course order on restore, so they cost nothing here.
  const colorOverrides = {};
  addedCourses.forEach((label, i) => {
    const code = label.trim().split(/\s+/).slice(0, 2).join("");
    const actual = (courseColors || {})[code];
    if (
      actual &&
      actual.toUpperCase() !== defaultColorForIndex(i).toUpperCase()
    ) {
      colorOverrides[code] = actual;
    }
  });

  return {
    tt: timetableType,
    term,
    c: addedCourses,
    p: extractPinnedSectionIds(),
    i: currentTimetableIndex,
    selection: timetableSelectionKey(currentTimetable),
    sort: sortMap[sortOption],
    tb: timeBlockEvents.map((b) => ({
      d: b.daysOfWeek.trim(),
      s: b.startTime,
      e: b.endTime,
      n: b.title || "",
    })),
    sd: durationCode,
    col: colorOverrides,
  };
}

export function tryEncodePlanState(state) {
  try {
    return encodeState(state);
  } catch (error) {
    console.warn("Could not encode timetable state", error);
    return undefined;
  }
}

export function syncUrlToState(plan) {
  const state = createPlanState(plan);
  const encoded = state.c.length ? tryEncodePlanState(state) : null;
  if (encoded !== undefined) syncEncodedPlanUrl(encoded);
}

export function syncEncodedPlanUrl(encoded) {
  const url = new URL(window.location.href);
  try {
    if (encoded !== null) url.searchParams.set("s", encoded);
    else url.searchParams.delete("s");
    if (url.href !== window.location.href)
      history.replaceState(history.state, "", url);
  } catch (error) {
    console.warn("URL state sync failed", error);
  }
}
