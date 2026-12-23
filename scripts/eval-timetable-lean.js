import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { getTorontoCalendarDate } from "../src/lib/generator/calendarDate.js";

const project = fileURLToPath(
  new URL("../verification/timetable/", import.meta.url),
);
const generator = "/src/lib/generator/";
const generation = `${generator}timetableGeneration/`;

function buildReference() {
  const build = spawnSync("lake", ["build"], {
    cwd: project,
    stdio: "inherit",
  });
  if (build.error?.code === "ENOENT") {
    throw new Error(
      "Lake is required. Install Lean with Elan and put lake on PATH.",
    );
  }
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error("The Lean model failed to build.");
}

function rawOption(course) {
  const { mainComponents, secondaryComponents } = course;
  const { lab, tutorial, seminar } = secondaryComponents;
  return {
    courseCode: course.courseCode,
    meetings: [...mainComponents, lab, tutorial, seminar]
      .filter(Boolean)
      .map(({ schedule }) => ({
        days: schedule.days ?? "",
        time: schedule.time ?? "",
        startDate: String(schedule.startDate ?? ""),
        endDate: String(schedule.endDate ?? ""),
        startDay: calendarDay(schedule.startDate),
        endDay: calendarDay(schedule.endDate),
      })),
  };
}

// Intl resolves the Toronto time zone at the JSON boundary. Lean receives
// Unix day numbers and independently checks for an occurrence.
function calendarDay(timestamp) {
  if (
    timestamp == null ||
    timestamp === "" ||
    !Number.isFinite(Number(timestamp))
  ) {
    return null;
  }
  return getTorontoCalendarDate(timestamp).getTime() / (24 * 60 * 60 * 1000);
}

function runReference(groups, includeFallback, id) {
  const result = spawnSync("lake", ["env", "lean", "--run", "Main.lean"], {
    cwd: project,
    input: JSON.stringify({
      groups: groups.map((group) => group.map(rawOption)),
      includeFallback,
    }),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${id}: Lean exited with ${result.status ?? result.signal}. ${result.stderr.trim()}`,
    );
  }
  return JSON.parse(result.stdout);
}

function compareSchedules(expected, actual, indices, label) {
  assert.equal(actual.length, expected.length, `${label}: schedule count`);
  for (const [index, { courses }] of actual.entries()) {
    const wanted = expected[index];
    const found = courses.map((course) => indices.get(course));
    if (
      found.length !== wanted.length ||
      found.some((id, i) => id !== wanted[i])
    ) {
      assert.deepEqual(
        found,
        wanted,
        `${label}: choice indices at schedule ${index + 1}`,
      );
    }
  }
}

async function main() {
  const { values } = parseArgs({
    options: { case: { type: "string", multiple: true } },
  });
  buildReference();
  const server = await createServer({
    appType: "custom",
    define: { "import.meta.env.PROD": false },
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const load = (path) => server.ssrLoadModule(path);
    const [
      { workloads, loadScenario },
      { getCourseData },
      { getPinnedComponents },
      { getTimeSlots },
      { combinationBlockCost, generateSingleCourseCombinations },
      { conflictFallbackOptions, hasInternalConflict, searchTimetables },
      { describeCourseMeetings },
    ] = await Promise.all([
      load(`${generation}__eval__/runScenario.js`),
      load(`${generator}courseData.js`),
      load(`${generator}pinnedComponents.js`),
      load(`${generator}timeSlots.js`),
      load(`${generation}utils/combinationUtils.js`),
      load(`${generation}utils/searchUtils.js`),
      load(`${generation}utils/validateUtils.js`),
    ]);

    for (const id of values.case ?? []) {
      assert(
        workloads.some((workload) => workload.id === id),
        `Unknown workload "${id}"`,
      );
    }
    const selected = workloads.filter(
      ({ id }) => !values.case || values.case.includes(id),
    );
    for (const workload of selected) {
      loadScenario(workload);
      const preview = structuredClone(workload.preview);
      const courses = [
        ...Object.values(getCourseData()),
        ...(preview?.courses ?? []),
      ];
      const options = {
        pinnedComponents: [...getPinnedComponents(), ...(preview?.pins ?? [])],
        markPinned: false,
      };
      const timeSlots = getTimeSlots();
      const groups = courses.map((course) =>
        generateSingleCourseCombinations(course, options),
      );
      const includeFallback = !preview;
      const indices = new WeakMap();
      for (const group of groups) {
        group.forEach((course, index) => indices.set(course, index));
      }

      const costs = groups.map((group) =>
        group.map((course) => combinationBlockCost(course, timeSlots)),
      );
      const expected = runReference(groups, false, workload.id);
      let minimumCost = Infinity;
      const valid = [];
      for (const row of expected.valid) {
        const cost = row.reduce(
          (total, choice, column) => total + costs[column][choice],
          0,
        );
        if (cost > minimumCost) continue;
        if (cost < minimumCost) {
          minimumCost = cost;
          valid.length = 0;
        }
        valid.push(row);
      }
      let fallback = [];
      if (includeFallback && !valid.length) {
        const candidates = groups.map((group, column) =>
          conflictFallbackOptions(
            group
              .map((course, index) => ({
                course,
                index,
                cost: costs[column][index],
              }))
              .filter(
                ({ course }) =>
                  !hasInternalConflict(describeCourseMeetings(course)),
              ),
          ),
        );
        const result = runReference(
          candidates.map((group) => group.map(({ course }) => course)),
          true,
          workload.id,
        );
        fallback = result.fallback.map((row) =>
          row.map((choice, column) => candidates[column][choice].index),
        );
      }
      const actual = searchTimetables(groups, { includeFallback, timeSlots });
      compareSchedules(
        valid,
        actual.timetables,
        indices,
        `${workload.id} valid`,
      );
      compareSchedules(
        fallback,
        actual.fallback?.timetables ?? [],
        indices,
        `${workload.id} fallback`,
      );
      console.log(
        `${workload.id}: ${valid.length} valid, ${fallback.length} fallback`,
      );
    }
    console.log(
      `Lean and JavaScript agree on all ${selected.length} workloads.`,
    );
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
