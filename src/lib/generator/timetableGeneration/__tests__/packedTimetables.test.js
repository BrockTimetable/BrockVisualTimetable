import { describe, expect, it, vi } from "vitest";
import { getCourseData } from "@/lib/generator/courseData";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getVisibleTimetables } from "@/components/generator/Calendar/utils/calendarViewUtils";
import {
  buildScheduleCandidates,
  getScheduleMetrics,
  rankScheduleOptions,
} from "@/lib/webmcp/scheduleOptions";
import { course, section } from "../__eval__/catalogs";
import { createTimetableScorer } from "../utils/sortUtils";
import { loadScenario, runScenario, workloads } from "../__eval__/runScenario";
import { createPackedTimetables, timetableAt } from "../packedTimetables";
import {
  findPackedSelection,
  generatePacked,
  queryPacked,
} from "../workerOperations";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";
import { timetableSelectionKey } from "@/lib/urlState/timetableSelection";
import { requestWorker } from "../timetableWorkerClient";

function generateBoth(id, sort) {
  const workload = workloads.find((entry) => entry.id === id);
  const sortOption = sort ?? workload.sort;
  const { timetables: expected } = runScenario({
    ...workload,
    sort: sortOption,
  });
  const packed = generatePacked({
    courses: structuredClone(Object.values(getCourseData())),
    pins: getPinnedComponents(),
    timeSlots: getTimeSlots(),
    sort: sortOption,
  });
  return { expected, ...packed };
}

describe("worker timetable results", () => {
  it("ignores gaps between fall and winter and keeps tied rows in generation order", () => {
    const winter = {
      startDate: "1767589200",
      endDate: "1775188800",
      duration: "3",
    };
    const scenario = {
      courses: [
        course("FALL", [section("1001", { time: "0800-0900" })]),
        course("OPTIONS", [
          section("2001", { ...winter, time: "1300-1400" }),
          section("2002", { time: "1000-1100" }),
          section("2003", { ...winter, time: "0800-0900" }),
        ]),
      ],
      sort: "sortByWaitingTime",
    };
    const { timetables } = runScenario(scenario);
    const inputs = {
      courses: Object.values(getCourseData()),
      pins: getPinnedComponents(),
      timeSlots: getTimeSlots(),
    };
    const { data } = generatePacked({ ...inputs, sort: scenario.sort });
    const { data: unranked } = generatePacked(inputs);
    const rows = [0, 1, 2].map((row) => timetableAt(unranked, row));
    const scorer = createTimetableScorer(scenario.sort);
    const optionId = (timetable) => timetable.courses[1].mainComponents[0].id;
    const preferences = { hard: { maxGapMinutes: 0 } };
    const { indices } = queryPacked({ data: unranked, preferences });
    const observed = {
      waits: rows.map(({ courses }) => scorer(courses).waitingTime),
      synchronousOrder: timetables.map(optionId),
      packedOrder: rows.map((_, index) => optionId(timetableAt(data, index))),
      webMcpGaps: rows.map((row) => getScheduleMetrics(row).largestGapMinutes),
      webMcpMatches: [...indices].map((row) => optionId(rows[row])),
      legacySelection: resolveLegacyLinkSelection({
        ...inputs,
        sort: scenario.sort,
        range: { start: new Date(2025, 8, 1), end: new Date(2026, 3, 6) },
        index: 0,
      }),
    };
    expect(observed).toEqual({
      waits: [0, 60, 0],
      synchronousOrder: ["2001", "2003", "2002"],
      packedOrder: ["2001", "2003", "2002"],
      webMcpGaps: [0, 60, 0],
      webMcpMatches: ["2001", "2003"],
      legacySelection: timetableSelectionKey(rows[2]),
    });
  });

  it("counts gaps with a full-year meeting in both terms", () => {
    const timetable = runScenario({
      courses: [
        course("FALL", [section("1001", { time: "0800-0900" })]),
        course("YEAR", [
          section("2001", {
            time: "1000-1100",
            endDate: "1775188800",
            duration: "1",
          }),
        ]),
        course("WINTER", [
          section("3001", {
            time: "1300-1400",
            startDate: "1767589200",
            endDate: "1775188800",
            duration: "3",
          }),
        ]),
      ],
    }).timetables[0];
    expect(
      createTimetableScorer("sortByWaitingTime")(timetable.courses),
    ).toEqual({
      waitingTime: 180,
      classDays: 1,
    });
    expect(getScheduleMetrics(timetable)).toMatchObject({
      totalGapMinutes: 180,
      largestGapMinutes: 120,
    });
  });

  it("requires a common occurrence on the meeting weekday", () => {
    const handoff = String(Date.parse("2026-03-04T00:00:00-05:00") / 1000);
    const timetable = runScenario({
      courses: [
        course("FIRST", [
          section("1001", { time: "0800-0900", endDate: handoff }),
        ]),
        course("SECOND", [
          section("2001", {
            time: "1300-1400",
            startDate: handoff,
            endDate: "1775188800",
          }),
        ]),
      ],
    }).timetables[0];
    expect(
      createTimetableScorer("sortByWaitingTime")(timetable.courses).waitingTime,
    ).toBe(0);
    expect(getScheduleMetrics(timetable)).toMatchObject({
      totalGapMinutes: 0,
      largestGapMinutes: 0,
    });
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

  it.each(["brock-pins-and-blocks", "conflict-fallback", "solution-after-cap"])(
    "preserves order and conflict metadata for %s",
    (id) => {
      const { expected, data } = generateBoth(id);
      expect(data.length).toBe(expected.length);
      // Include both sides of a storage chunk boundary and the final page.
      const positions = [0, 1, 4095, 4096, data.length - 1];
      for (const index of positions.filter(
        (position) => position < data.length,
      )) {
        expect(timetableAt(data, index)).toEqual(expected[index]);
      }
    },
  );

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
