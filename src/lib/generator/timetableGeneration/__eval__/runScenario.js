import eventBus from "@/lib/eventBus";
import {
  clearAllCourseData,
  storeCourseData,
} from "@/lib/generator/courseData";
import {
  addPinnedComponent,
  clearAllPins,
} from "@/lib/generator/pinnedComponents";
import {
  reinitializeTimeSlots,
  setBlockedTimeSlots,
} from "@/lib/generator/timeSlots";
import {
  generateTimetables,
  getGenerationPerformance,
  getValidTimetables,
  previewTimetables,
} from "../timetableGeneration";

export { workloads } from "./catalogs";

export function loadScenario({ courses = [], pins = [], blocked = {} }) {
  clearAllCourseData();
  clearAllPins();
  reinitializeTimeSlots();
  for (const item of courses) storeCourseData(structuredClone(item));
  for (const pin of pins) addPinnedComponent(pin);
  setBlockedTimeSlots(blocked);
}

export function prepareScenario(scenario) {
  loadScenario(scenario);
  const preview = structuredClone(scenario.preview);
  const signals = { conflict: null, overridden: false, truncation: false };
  const listeners = Object.keys(signals).map((event) => [
    event,
    (value) => {
      signals[event] = value;
    },
  ]);
  for (const [event, listener] of listeners) eventBus.on(event, listener);
  let previewResult;

  return {
    run() {
      if (preview) {
        previewResult = previewTimetables(preview.courses, preview.pins);
      } else {
        generateTimetables(scenario.sort ?? "default");
      }
    },
    read() {
      return {
        timetables: preview ? previewResult.timetables : getValidTimetables(),
        overridden: preview ? previewResult.overridden : signals.overridden,
        metrics: preview ? null : getGenerationPerformance(),
        signals: { ...signals },
      };
    },
    dispose() {
      for (const [event, listener] of listeners) eventBus.off(event, listener);
    },
  };
}

export function runScenario(scenario) {
  const runner = prepareScenario(scenario);
  try {
    runner.run();
    return runner.read();
  } finally {
    runner.dispose();
  }
}
