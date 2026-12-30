import eventBus from "@/lib/eventBus";
import { getCourseData } from "../courseData";
import { getPinnedComponents } from "../pinnedComponents";
import { getTimeSlots } from "../timeSlots";
import {
  generateTimetables,
  getValidTimetables,
  previewTimetables,
  getGenerationPerformance,
} from "./timetableGeneration";
import {
  clearConflictFlag,
  clearOverriddenFlag,
  emitNoValidTimetablesFound,
  emitTimetableConflict,
  emitTimetableOverridden,
  sortTimetableIndexReset,
} from "./utils/UIEventsUtils";
import { timetableAt } from "./packedTimetables";
import { getVisibleTimetables } from "@/components/generator/Calendar/utils/calendarViewUtils";
import { timetableSelectionKey } from "@/lib/urlState/timetableSelection";

export function requestWorker(operation, payload, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./timetable.worker.js", import.meta.url),
      {
        type: "module",
      },
    );
    const finish = (callback, value) => {
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      callback(value);
    };
    const abort = () =>
      finish(
        reject,
        new DOMException("Timetable request superseded", "AbortError"),
      );
    worker.onmessage = ({ data }) => {
      if (data.error) finish(reject, new Error(data.error));
      else finish(resolve, data.result);
    };
    worker.onerror = (event) =>
      finish(reject, new Error(event.message || "Timetable worker failed"));
    worker.onmessageerror = () =>
      finish(reject, new Error("Could not read the timetable worker response"));
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    try {
      worker.postMessage({ operation, payload });
    } catch (error) {
      finish(reject, error);
    }
  });
}

class TimetableResults {
  constructor(data, indices = null, preferredRow) {
    this.data = data;
    this.indices = indices;
    this.preferredRow = preferredRow;
    this.length = indices?.length ?? data.length;
    this.page = new Map();
    this.views = new Map();
  }

  at(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.length)
      return undefined;
    const row = this.indices?.[index] ?? index;
    if (!this.page.has(row)) {
      if (this.page.size === 32)
        this.page.delete(this.page.keys().next().value);
      this.page.set(row, timetableAt(this.data, row));
    }
    return this.page.get(row);
  }

  async query(range, preferences) {
    const result = await requestWorker("query", {
      data: this.data,
      indices: this.indices,
      range,
      preferences,
      preferredRow: this.preferredRow,
    });
    return {
      results: result.indices
        ? new TimetableResults(
            this.data,
            result.indices,
            preferences ? undefined : this.preferredRow,
          )
        : this,
      matchingCount: result.matchingCount,
    };
  }

  view(range) {
    if (!range) return Promise.resolve(this);
    const key = `${range.start.getTime()}/${range.end.getTime()}`;
    if (!this.views.has(key)) {
      if (this.views.size === 6)
        this.views.delete(this.views.keys().next().value);
      const result = this.query(range)
        .then(({ results }) => results)
        .catch((error) => {
          this.views.delete(key);
          throw error;
        });
      this.views.set(key, result);
    }
    return this.views.get(key);
  }
}

export function visibleTimetables(timetables, range) {
  return timetables instanceof TimetableResults
    ? timetables.view(range)
    : Promise.resolve(getVisibleTimetables(timetables, range));
}

export async function restoreTimetableSelection(
  timetables,
  selection,
  range,
  signal,
) {
  if (timetables instanceof TimetableResults) {
    const { data, indices } = timetables;
    const selected = await requestWorker(
      "select",
      {
        data,
        indices,
        selection,
        range,
      },
      signal,
    );
    if (selected.index < 0) return null;
    const results = new TimetableResults(data, indices, selected.preferredRow);
    if (range) {
      const key = `${range.start.getTime()}/${range.end.getTime()}`;
      results.views.set(
        key,
        Promise.resolve(
          selected.indices
            ? new TimetableResults(
                data,
                selected.indices,
                selected.preferredRow,
              )
            : results,
        ),
      );
    }
    return { results, index: selected.index };
  }
  const visible = await visibleTimetables(timetables, range);
  const index = visible.findIndex(
    (timetable) => timetableSelectionKey(timetable) === selection,
  );
  return index < 0 ? null : { results: timetables, index };
}

export async function requestLegacySelection(sort, range, index, signal) {
  const payload = {
    courses: Object.values(getCourseData()),
    timeSlots: getTimeSlots(),
    pins: getPinnedComponents(),
    sort,
    range,
    index,
  };
  if (typeof Worker === "undefined") {
    const { resolveLegacyLinkSelection } =
      await import("./legacyLinkSelection");
    return resolveLegacyLinkSelection(payload);
  }
  return requestWorker("legacySelection", payload, signal);
}

let activeGeneration;
let previousSort = "default";
let performanceMetrics = {
  generationStartTime: 0,
  generationEndTime: 0,
  totalCombinationsProcessed: 0,
  validTimetablesFound: 0,
};

export const getWorkerGenerationPerformance = () =>
  typeof Worker === "undefined"
    ? getGenerationPerformance()
    : performanceMetrics;

export const isTimetableGenerationPending = () => Boolean(activeGeneration);

export function cancelTimetableGeneration() {
  activeGeneration?.abort();
  activeGeneration = undefined;
  eventBus.emit("timetableGenerationPending", false);
}

export async function requestTimetables(
  sort,
  publish,
  { notifyNoResults = true } = {},
) {
  if (typeof Worker === "undefined") {
    generateTimetables(sort, { notifyNoResults });
    const results = getValidTimetables();
    publish?.(results);
    return results;
  }

  activeGeneration?.abort();
  const controller = new AbortController();
  activeGeneration = controller;
  const start = performance.now();
  const courses = Object.values(getCourseData());
  eventBus.emit("timetableGenerationPending", true);
  try {
    const result = await requestWorker(
      "generate",
      {
        courses,
        timeSlots: getTimeSlots(),
        pins: getPinnedComponents(),
        sort,
      },
      controller.signal,
    );
    if (controller !== activeGeneration) return null;
    const results = new TimetableResults(result.data);
    performanceMetrics = {
      generationStartTime: start,
      generationEndTime: performance.now(),
      totalCombinationsProcessed: result.processed,
      validTimetablesFound: result.validCount,
    };
    previousSort = sortTimetableIndexReset(sort, previousSort);
    clearOverriddenFlag();
    if (result.overridden) emitTimetableOverridden();
    if (result.conflictInfo) emitTimetableConflict(result.conflictInfo);
    else {
      clearConflictFlag();
      if (notifyNoResults && courses.length > 0 && results.length === 0)
        emitNoValidTimetablesFound();
    }
    publish?.(results);
    return results;
  } catch (error) {
    if (controller === activeGeneration && error.name !== "AbortError") {
      console.error("Timetable generation failed:", error);
      clearOverriddenFlag();
      clearConflictFlag();
      eventBus.emit("snackbar", {
        message:
          "The timetable search did not complete. Change the course or section selection to try again.",
        variant: "error",
      });
      publish?.([]);
    }
    return null;
  } finally {
    if (controller === activeGeneration) cancelTimetableGeneration();
  }
}

export async function requestTimetablePreview(
  additionalCourses,
  additionalPins,
) {
  if (typeof Worker === "undefined") {
    return previewTimetables(additionalCourses, additionalPins);
  }
  const { data, overridden } = await requestWorker("generate", {
    courses: [...Object.values(getCourseData()), ...additionalCourses],
    timeSlots: getTimeSlots(),
    pins: [...getPinnedComponents(), ...additionalPins],
    preview: true,
  });
  return { timetables: new TimetableResults(data), overridden };
}
