import { describe, expect, it, vi } from "vitest";
import eventBus from "@/lib/eventBus";
import { getCourseData } from "@/lib/generator/courseData";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getVisibleTimetables } from "@/components/generator/Calendar/utils/calendarViewUtils";
import {
  buildScheduleCandidates,
  rankScheduleOptions,
} from "@/lib/webmcp/scheduleOptions";
import { loadScenario, runScenario, workloads } from "../__eval__/runScenario";
import { course, section } from "../__eval__/catalogs";
import { createPackedTimetables, timetableAt } from "../packedTimetables";
import {
  findPackedSelection,
  generatePacked,
  queryPacked,
  runWorkerOperation,
} from "../workerOperations";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";
import { timetableSelectionKey } from "@/lib/urlState/timetableSelection";
import {
  getWorkerGenerationPerformance,
  requestTimetablePreview,
  requestTimetables,
  requestWorker,
} from "../timetableWorkerClient";

function generateBoth(id, sort) {
  const workload = workloads.find((entry) => entry.id === id);
  const sortOption = sort ?? workload.sort;
  const { timetables: expected, signals } = runScenario({
    ...workload,
    sort: sortOption,
  });
  const packed = generatePacked({
    courses: structuredClone(Object.values(getCourseData())),
    pins: getPinnedComponents(),
    timeSlots: getTimeSlots(),
    sort: sortOption,
  });
  return { expected, expectedConflict: signals.conflict, ...packed };
}

describe("worker timetable results", () => {
  it.each(["worker", "synchronous"])(
    "reports an unavailable pinned duration as zero schedules in the %s path",
    async (mode) => {
      const first = course("TEST1P01", [section("1001", { duration: "2" })]);
      const scenario = { courses: [first], pins: ["TEST1P01 DURATION 3"] };
      const emit = vi.spyOn(eventBus, "emit");
      const notices = () =>
        emit.mock.calls.filter(([event]) => event === "snackbar");
      vi.stubGlobal(
        "Worker",
        mode === "worker"
          ? class {
              postMessage({ operation, payload }) {
                queueMicrotask(() => {
                  const [result] = runWorkerOperation(operation, payload);
                  this.onmessage({ data: { result } });
                });
              }
              terminate() {}
            }
          : undefined,
      );
      try {
        loadScenario(scenario);
        const publish = vi.fn();
        const results = await requestTimetables("default", publish);
        expect({
          length: results.length,
          first: results.at(0),
          validCount: getWorkerGenerationPerformance().validTimetablesFound,
          notices: notices().length,
        }).toEqual({ length: 0, first: undefined, validCount: 0, notices: 1 });
        expect(emit).toHaveBeenCalledWith(
          "snackbar",
          expect.objectContaining({
            message: expect.stringContaining(
              "No valid timetables could be generated",
            ),
            variant: "error",
          }),
        );
        expect(publish).toHaveBeenCalledWith(results);
        expect(
          emit.mock.calls.filter(([event]) => event === "conflict"),
        ).toEqual([["conflict", null]]);

        emit.mockClear();
        const preview = await requestTimetablePreview([], []);
        expect(preview.timetables).toHaveLength(0);
        expect(preview.overridden).toBe(false);
        expect(emit).not.toHaveBeenCalled();

        const restoring = await requestTimetables("default", undefined, {
          notifyNoResults: false,
        });
        expect(restoring).toHaveLength(0);
        expect(notices()).toHaveLength(0);

        loadScenario({});
        expect(await requestTimetables("default")).toHaveLength(0);
        expect(notices()).toHaveLength(0);

        loadScenario({ courses: [first] });
        expect((await requestTimetables("default")).at(0).courses).toHaveLength(
          1,
        );
        expect(getWorkerGenerationPerformance().validTimetablesFound).toBe(1);
        expect(notices()).toHaveLength(0);

        loadScenario({
          courses: [first, course("TEST1P02", [section("2001")])],
        });
        const fallback = await requestTimetables("default");
        expect(fallback).toHaveLength(1);
        expect(fallback.at(0).hasConflicts).toBe(true);
        expect(emit).toHaveBeenCalledWith(
          "conflict",
          expect.objectContaining({
            pinTargets: ["TEST1P01 MAIN 1001", "TEST1P02 MAIN 2001"],
          }),
        );
        expect(notices()).toHaveLength(0);
      } finally {
        vi.unstubAllGlobals();
        emit.mockRestore();
        loadScenario({});
      }
    },
  );

  it("clears a previous conflict when regeneration fails", async () => {
    const first = course("TEST1P01", [section("1001")]);
    const second = course("TEST1P02", [section("2001")]);
    const emit = vi.spyOn(eventBus, "emit");
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    let fail = false;
    vi.stubGlobal(
      "Worker",
      class {
        postMessage({ operation, payload }) {
          queueMicrotask(() => {
            if (fail) {
              this.onerror({ message: "Injected worker failure" });
              return;
            }
            const [result] = runWorkerOperation(operation, payload);
            this.onmessage({ data: { result } });
          });
        }
        terminate() {}
      },
    );
    try {
      loadScenario({ courses: [first, second], blocked: { M: [0] } });
      const fallback = await requestTimetables("default");
      expect(fallback.at(0).hasConflicts).toBe(true);
      expect(emit).toHaveBeenCalledWith("overridden", true);
      expect(emit).toHaveBeenCalledWith("conflict", expect.any(Object));

      emit.mockClear();
      loadScenario({ courses: [first] });
      fail = true;
      const publish = vi.fn();
      expect(await requestTimetables("default", publish)).toBeNull();
      expect(publish).toHaveBeenCalledWith([]);
      expect(emit.mock.calls.filter(([event]) => event === "conflict")).toEqual(
        [["conflict", null]],
      );
      expect(emit).toHaveBeenCalledWith("overridden", false);
      expect(emit.mock.calls.filter(([event]) => event === "snackbar")).toEqual(
        [
          [
            "snackbar",
            {
              message: expect.stringContaining("search did not complete"),
              variant: "error",
            },
          ],
        ],
      );

      fail = false;
      const results = await requestTimetables("default", publish);
      expect(results).toHaveLength(1);
      expect(results.at(0).hasConflicts).toBeFalsy();
      expect(publish).toHaveBeenLastCalledWith(results);
    } finally {
      vi.unstubAllGlobals();
      logError.mockRestore();
      emit.mockRestore();
      loadScenario({});
    }
  });

  it("restores an older Biology link to the sections at its deployed rank", () => {
    const workload = workloads.find(
      ({ id }) => id === "brock-biological-sciences-winter-2027",
    );
    loadScenario(workload);
    const inputs = {
      courses: structuredClone(Object.values(getCourseData())),
      pins: getPinnedComponents(),
      timeSlots: getTimeSlots(),
      sort: "sortByWaitingTime",
    };
    const range = { start: new Date(2027, 0, 11), end: new Date(2027, 0, 18) };
    const selection = resolveLegacyLinkSelection({
      ...inputs,
      range,
      index: 16,
    });
    expect(JSON.parse(selection)).toEqual(
      expect.arrayContaining([
        "BIOL1P92:2856101:2856401::",
        "CHEM1P92:3021101:3021407::",
      ]),
    );

    const { data } = generatePacked(inputs);
    const restored = findPackedSelection({ data, range, selection });
    expect(restored.index).toBeGreaterThanOrEqual(0);
    expect(restored.index).not.toBe(16);
    expect(
      timetableSelectionKey(timetableAt(data, restored.preferredRow)),
    ).toBe(selection);
  });

  it("keeps the linked selection when two options look identical in the selected week", () => {
    const groups = [
      ["1001", "1002"].map((id) => ({
        courseCode: "TEST1P01",
        mainComponents: [{ id, schedule: { startDate: 0, endDate: 1 } }],
        secondaryComponents: {},
      })),
    ];
    const compact = createPackedTimetables(groups);
    compact.add([0]);
    compact.add([1]);
    const data = compact.finish();
    const range = { start: new Date(2027, 0, 11), end: new Date(2027, 0, 18) };
    const selection = timetableSelectionKey(timetableAt(data, 1));
    const restored = findPackedSelection({ data, range, selection });
    expect(restored).toMatchObject({ index: 0, preferredRow: 1 });
    expect([...restored.indices]).toEqual([1]);
    expect([...queryPacked({ data, range, preferredRow: 1 }).indices]).toEqual([
      1,
    ]);
    expect(
      findPackedSelection({ data, range, selection: '["TEST1P01:1003:::"]' }),
    ).toEqual({ index: -1 });
  });

  it.each([
    "brock-pins-and-blocks",
    "conflict-fallback",
    "fallback-internal-clash",
    "fallback-only-internal-clash",
    "solution-after-cap",
  ])("preserves order and conflict metadata for %s", (id) => {
    const { expected, expectedConflict, data, conflictInfo } = generateBoth(id);
    expect(data.length).toBe(expected.length);
    expect(conflictInfo).toEqual(expectedConflict);
    // Include both sides of a storage chunk boundary and the final page.
    const positions = [0, 1, 4095, 4096, data.length - 1];
    for (const index of positions.filter(
      (position) => position >= 0 && position < data.length,
    )) {
      expect(timetableAt(data, index)).toEqual(expected[index]);
    }
  });

  it("matches calendar deduplication and preference ranking across academic terms", () => {
    const { expected, data } = generateBoth("brock-four-courses");
    const range = { start: new Date(2025, 10, 3), end: new Date(2025, 10, 10) };
    const { indices } = queryPacked({ data, range });
    const viewed = indices
      ? [...indices].map((row) => timetableAt(data, row))
      : expected;
    expect(viewed).toEqual(getVisibleTimetables(expected, range));

    const preferences = {
      hard: { maxCampusDays: 5 },
      soft: { preferFewerDays: true },
    };
    const ranked = rankScheduleOptions(
      buildScheduleCandidates(expected, (index) => index),
      preferences,
    );
    const query = queryPacked({ data, preferences });
    expect(query.matchingCount).toBe(ranked.length);
    expect([...query.indices]).toEqual(ranked.map(({ id }) => id));
  });

  it.each(["sortByWaitingTime", "minimizeClassDays"])(
    "preserves the full ordering and ties for %s",
    (sort) => {
      const { expected, data } = generateBoth("brock-four-courses", sort);
      expect(data.length).toBe(expected.length);
      expect(
        Array.from({ length: data.length }, (_, index) =>
          timetableSelectionKey(timetableAt(data, index)),
        ),
      ).toEqual(expected.map(timetableSelectionKey));
    },
  );

  it("terminates an obsolete worker and ignores its late response", async () => {
    const terminate = vi.fn();
    const postMessage = vi.fn();
    const instances = [];
    vi.stubGlobal(
      "Worker",
      class {
        constructor() {
          instances.push(this);
        }
        terminate = terminate;
        postMessage = postMessage;
      },
    );
    try {
      const controller = new AbortController();
      const request = requestWorker("generate", {}, controller.signal);
      controller.abort();
      instances[0].onmessage({ data: { result: "stale" } });
      await expect(request).rejects.toMatchObject({ name: "AbortError" });
      expect(terminate).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
