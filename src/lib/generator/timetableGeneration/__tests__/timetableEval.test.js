import { afterEach, describe, expect, it, vi } from "vitest";
import eventBus from "@/lib/eventBus";
import { getCourseData } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { overlapWeekdays } from "../__eval__/attendanceOracle";
import { course, section, workloads } from "../__eval__/catalogs";
import { loadScenario, runScenario } from "../__eval__/runScenario";
import { createTimetableScorer } from "../utils/sortUtils";
import {
  generateTimetables,
  getGenerationPerformance,
  getValidTimetables,
  previewTimetables,
} from "../timetableGeneration";

function selectedSections({ courses }) {
  return courses
    .flatMap(({ mainComponents, secondaryComponents }) =>
      [
        ...mainComponents,
        secondaryComponents.lab,
        secondaryComponents.tutorial,
        secondaryComponents.seminar,
      ]
        .filter(Boolean)
        .map(({ id }) => id),
    )
    .join("/");
}

function validSchedules(timetables) {
  return timetables
    .filter(({ courses, hasConflicts }) => courses.length > 0 && !hasConflicts)
    .map(selectedSections);
}

function occupiedHalfHours({ schedule: { days, time } }) {
  const range = /^(\d{3,4})-(\d{3,4})$/.exec(time);
  if (!range) return [];
  const minutes = (clock) =>
    Number(clock.slice(0, -2)) * 60 + Number(clock.slice(-2));
  const start = minutes(range[1]);
  const length = (minutes(range[2]) - start) / 30;
  return [...days.replaceAll(" ", "")].flatMap((day) =>
    Array.from({ length }, (_, offset) => `${day} ${start + offset * 30}`),
  );
}

function compatible(first, second) {
  const latestStart = Math.max(
    first.schedule.startDate,
    second.schedule.startDate,
  );
  const earliestEnd = Math.min(first.schedule.endDate, second.schedule.endDate);
  const weekdays = overlapWeekdays(latestStart, earliestEnd);
  const occupied = new Set(occupiedHalfHours(first));
  return occupiedHalfHours(second).every(
    (slot) => !weekdays.has(slot[0]) || !occupied.has(slot),
  );
}

afterEach(() => loadScenario({}));

describe("timetable correctness evaluation", () => {
  it.each([
    ["same day and term", {}],
    ["different day, same term", { days: "T" }],
    [
      "same day, disjoint terms",
      { startDate: "1767243600", endDate: "1775016000" },
    ],
    [
      "same day, date ranges touch",
      { startDate: "1764651600", endDate: "1775016000" },
    ],
  ])(
    "matches an independent exhaustive schedule oracle for %s",
    (_, secondSchedule) => {
      const times = ["800-830", "830-900", "800-900", "", "ASY"];
      for (const firstTime of times) {
        for (const secondTime of times) {
          const firstOptions = [
            section("1001", { time: firstTime }),
            section("1002", { time: "830-900" }),
          ];
          const second = section("2001", {
            ...secondSchedule,
            time: secondTime,
          });
          const courses = [
            course("FIRST", firstOptions),
            course("SECOND", [second]),
          ];
          for (const pin of [null, "1001", "1002"]) {
            const pins = pin ? [`FIRST MAIN ${pin}`] : [];
            const expected = firstOptions
              .filter(
                (option) =>
                  (!pin || option.id === pin) && compatible(option, second),
              )
              .map(({ id }) => `${id}/2001`);
            const { timetables } = runScenario({ courses, pins });
            const description = JSON.stringify({
              firstTime,
              secondTime,
              secondSchedule,
              pin,
            });
            expect(validSchedules(timetables).sort(), description).toEqual(
              expected,
            );

            const preview = runScenario({ preview: { courses, pins } });
            expect(
              preview.timetables.map(selectedSections).sort(),
              description,
            ).toEqual(expected);
          }
        }
      }
    },
  );

  it("preserves class-gap scoring when meetings start at the same time", () => {
    const score = createTimetableScorer("sortByWaitingTime");
    const early = {
      courseCode: "EARLY",
      mainComponents: [section("1001", { days: "M", time: "800-900" })],
      secondaryComponents: {},
    };
    const short = {
      courseCode: "SHORT",
      mainComponents: [section("2001", { days: "M", time: "1000-1100" })],
      secondaryComponents: {},
    };
    const long = {
      courseCode: "LONG",
      mainComponents: [section("3001", { days: "M", time: "1000-1200" })],
      secondaryComponents: {},
    };

    expect(score([early, short, long])).toEqual({
      waitingTime: 0,
      classDays: 1,
    });
    expect(score([early, long, short])).toEqual({
      waitingTime: -60,
      classDays: 1,
    });
    expect(score([early])).toEqual({ waitingTime: 0, classDays: 1 });
  });

  it("keeps all meetings in a main section and selects linked labs, tutorials, and seminars", () => {
    const item = course(
      "LINKED",
      [
        section("3101", { sectionNumber: "1" }),
        section("0", { sectionNumber: "1", days: "W" }),
        section("3102", { sectionNumber: "2" }),
      ],
      {
        labs: [
          section("3201", { type: "LAB", days: "T" }),
          section("3211", { type: "LAB", days: "T" }),
          section("3202", { type: "LAB", days: "T" }),
        ],
        tutorials: [section("3301", { type: "TUT", days: "R" })],
        seminars: [section("3401", { type: "SEM", days: "F" })],
      },
    );
    const result = runScenario({ courses: [item] });
    expect(validSchedules(result.timetables)).toEqual([
      "3101/3101/3201/3301/3401",
      "3101/3101/3211/3301/3401",
      "3102/3202",
    ]);
    const pinned = runScenario({ courses: [item], pins: ["LINKED LAB 3211"] });
    expect(validSchedules(pinned.timetables)).toEqual([
      "3101/3101/3211/3301/3401",
    ]);
  });

  it("uses a duration pin for the main section and its secondary components", () => {
    const item = course(
      "TERMS",
      [section("3101"), section("3201", { duration: "3" })],
      {
        labs: [
          section("3301", { type: "LAB", days: "T" }),
          section("3401", { type: "LAB", days: "T", duration: "3" }),
        ],
      },
    );
    const result = runScenario({ courses: [item], pins: ["TERMS DURATION 3"] });
    expect(validSchedules(result.timetables)).toEqual(["3201/3401"]);
  });

  it("rejects a lecture and its own overlapping lab regardless of weekday encoding", () => {
    const item = course("INTERNAL", [section("3101", { days: "MW" })], {
      labs: [
        section("3201", { type: "LAB", days: "W F" }),
        section("3211", { type: "LAB", days: "F" }),
      ],
    });
    const result = runScenario({ courses: [item] });
    expect(validSchedules(result.timetables)).toEqual(["3101/3211"]);
    expect(result.signals.conflict).toBeNull();
  });

  it("honors blocked slots and flags the least-blocked override when every option is blocked", () => {
    const courses = [
      course("BLOCKED", [
        section("1001", { time: "800-900" }),
        section("1002", { time: "830-930" }),
      ]),
    ];
    const ordinary = runScenario({ courses, blocked: { M: [0] } });
    expect(validSchedules(ordinary.timetables)).toEqual(["1002"]);
    expect(ordinary.signals.overridden).toBe(false);

    const overridden = runScenario({ courses, blocked: { M: [0, 1] } });
    expect(validSchedules(overridden.timetables)).toEqual(["1002"]);
    expect(overridden.signals.overridden).toBe(true);
  });

  it("returns all minimum-conflict ties and flags their conflicting sections", () => {
    const courses = [
      course("FIRST", [section("1001", { time: "800-900" })]),
      course("SECOND", [
        section("2001", { time: "800-830" }),
        section("2001", { time: "830-900" }),
        section("2002", { time: "800-830" }),
        section("2003", { time: "830-900" }),
      ]),
    ];
    const { timetables, metrics, signals } = runScenario({ courses });
    expect(metrics.validTimetablesFound).toBe(0);
    expect(timetables.map(selectedSections)).toEqual([
      "1001/2002",
      "1001/2003",
    ]);
    expect(
      timetables.map(({ hasConflicts, conflictKeys }) => [
        hasConflicts,
        [...conflictKeys],
      ]),
    ).toEqual([
      [true, ["FIRST|1001", "SECOND|2002"]],
      [true, ["FIRST|1001", "SECOND|2003"]],
    ]);
    expect(signals.conflict.pinTargets).toEqual([
      "FIRST MAIN 1001",
      "SECOND MAIN 2002",
    ]);
  });

  it.each([
    [
      "fallback-internal-clash",
      ["2001/1002"],
      ["FIXED MAIN 2001", "CHOICE MAIN 1002"],
    ],
    ["fallback-only-internal-clash", [], null],
  ])(
    "excludes internally clashing options in %s",
    (id, schedules, pinTargets) => {
      const workload = workloads.find((entry) => entry.id === id);
      const { timetables, metrics, signals } = runScenario(workload);
      expect(metrics.validTimetablesFound).toBe(0);
      expect(timetables.map(selectedSections)).toEqual(schedules);
      expect(timetables.every(({ hasConflicts }) => hasConflicts)).toBe(true);
      expect(signals.conflict?.pinTargets ?? null).toEqual(pinTargets);
    },
  );

  it("returns the empty calendar for a course with no eligible sections", () => {
    const result = runScenario({
      courses: [course("FIRST", [section("1001")]), course("UNAVAILABLE", [])],
    });
    expect(result.timetables).toEqual([{ courses: [] }]);
    expect(result.metrics.totalCombinationsProcessed).toBe(0);
    expect(result.signals.conflict).toBeNull();
  });

  it.each([
    ["default", ["2001", "2002", "2003"]],
    ["sortByWaitingTime", ["2003", "2001", "2002"]],
    ["minimizeClassDays", ["2002", "2003", "2001"]],
  ])(
    "ranks schedules with mixed weekday formatting under %s",
    (sort, expected) => {
      const courses = [
        course("FIRST", [section("1001", { days: "M TW" })]),
        course("SECOND", [
          section("2001", { days: "R" }),
          section("2002", { days: "W", time: "900-930" }),
          section("2003", { days: "T", time: "830-900" }),
        ]),
      ];
      const result = runScenario({ courses, sort });
      expect(validSchedules(result.timetables)).toEqual(
        expected.map((id) => `1001/${id}`),
      );
    },
  );

  it("returns all 262,144 valid timetables above the former search cap", () => {
    const workload = workloads.find(({ id }) => id === "cap-rank-days");
    const result = runScenario({ ...workload, sort: "default" });
    expect(result.timetables).toHaveLength(8 ** 6);
    expect(result.metrics.validTimetablesFound).toBe(8 ** 6);
    expect(result.signals.truncation).toBe(false);
    expect(result.signals.conflict).toBeNull();
  });

  it("returns every linked option when one course has more than 50,000 combinations", () => {
    const options = (count, offset, days, type) =>
      Array.from({ length: count }, (_, index) =>
        section(String(offset + index), { days, type }),
      );
    const item = course("LINKED", [section("1001")], {
      labs: options(40, 2000, "T", "LAB"),
      tutorials: options(40, 3000, "W", "TUT"),
      seminars: options(32, 4000, "R", "SEM"),
    });
    const result = runScenario({ courses: [item] });
    expect(result.metrics.validTimetablesFound).toBe(40 * 40 * 32);
    expect(selectedSections(result.timetables[0])).toBe("1001/2000/3000/4000");
    expect(selectedSections(result.timetables.at(-1))).toBe(
      "1001/2039/3039/4031",
    );
  });

  it("finds all valid timetables beyond the former search cap in generation and preview", () => {
    const workload = workloads.find(({ id }) => id === "solution-after-cap");
    const result = runScenario(workload);
    expect(result.timetables).toHaveLength(16 ** 4);
    expect(result.metrics.validTimetablesFound).toBe(16 ** 4);
    expect(selectedSections(result.timetables[0])).toBe(
      workload.knownSolution.join("/"),
    );
    expect(result.signals.truncation).toBe(false);
    expect(result.signals.conflict).toBeNull();

    const preview = runScenario({ preview: { courses: workload.courses } });
    expect(preview.timetables).toHaveLength(16 ** 4);
    expect(selectedSections(preview.timetables[0])).toBe(
      workload.knownSolution.join("/"),
    );
  });

  it("previews additional courses and pins without modifying results, inputs, or UI signals", () => {
    loadScenario({
      courses: [
        course("FIRST", [
          section("1001"),
          section("1002", { time: "900-930" }),
        ]),
      ],
      blocked: { M: [2] },
      pins: ["FIRST MAIN 1001"],
    });
    generateTimetables("default");
    const originalResults = getValidTimetables();
    const originalMetrics = getGenerationPerformance();
    const originalCourses = structuredClone(getCourseData());
    const originalPins = getPinnedComponents();
    const originalSlots = structuredClone(getTimeSlots());
    const additionalCourses = [
      course("SECOND", [section("2001"), section("2002", { time: "830-900" })]),
    ];
    const originalAdditionalCourses = structuredClone(additionalCourses);
    const onEvent = vi.fn();
    const events = [
      "conflict",
      "overridden",
      "truncation",
      "snackbar",
      "requestSetTimetableIndex",
    ];
    for (const event of events) eventBus.on(event, onEvent);
    try {
      expect(
        validSchedules(
          previewTimetables(additionalCourses, ["SECOND MAIN 2002"]),
        ),
      ).toEqual(["1001/2002"]);
      expect(getValidTimetables()).toBe(originalResults);
      expect(getGenerationPerformance()).toEqual(originalMetrics);
      expect(getCourseData()).toEqual(originalCourses);
      expect(getPinnedComponents()).toEqual(originalPins);
      expect(getTimeSlots()).toEqual(originalSlots);
      expect(additionalCourses).toEqual(originalAdditionalCourses);
      expect(onEvent).not.toHaveBeenCalled();
    } finally {
      for (const event of events) eventBus.off(event, onEvent);
    }
  });
});
