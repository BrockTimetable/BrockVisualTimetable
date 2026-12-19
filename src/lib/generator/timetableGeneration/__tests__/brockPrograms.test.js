import { afterEach, describe, expect, it } from "vitest";
import { auditPublishedSchedules } from "../__eval__/attendanceOracle";
import { brockProgramWorkloads } from "../__eval__/brockPrograms";
import { loadScenario, runScenario } from "../__eval__/runScenario";

const mixedWeekdayCases = [
  {
    id: "brock-kinesiology-winter-2027",
    courses: ["KINE2P08", "PHYS1P90"],
    pins: ["PHYS1P90 LAB 5170403"],
  },
  {
    id: "brock-nursing-fall-2026",
    courses: ["BIOL1P93", "PSYC1F90"],
    pins: [
      "BIOL1P93 MAIN 2857101",
      "PSYC1F90 MAIN 5280101",
      "PSYC1F90 SEM 5280208",
    ],
  },
  {
    id: "brock-nursing-winter-2027",
    courses: ["BIOL1P94", "PSYC1F90"],
    pins: ["PSYC1F90 MAIN 5280101", "PSYC1F90 SEM 5280235"],
  },
];

// The production baseline misses these overlaps. The solver PR tightens the audit to zero.
const baselineMissedConflicts = {
  "brock-kinesiology-winter-2027": 306,
  "brock-nursing-fall-2026": 2858,
  "brock-nursing-winter-2027": 657,
};

afterEach(() => loadScenario({}));

describe("Brock published Fall/Winter 2026–27 sections", () => {
  it.each(brockProgramWorkloads)("checks $id", (workload) => {
    const { timetables, metrics, signals } = runScenario(workload);
    const audit = auditPublishedSchedules(timetables);
    expect(audit.checked).toBe(metrics.validTimetablesFound);

    if (workload.expectedConflict) {
      const [first, second] = workload.expectedConflict;
      expect(audit.checked).toBe(0);
      expect(
        signals.conflict?.pairs.some(
          ({ a, b }) =>
            (a.courseCode === first && b.courseCode === second) ||
            (a.courseCode === second && b.courseCode === first),
        ),
      ).toBe(true);
      return;
    }

    const codes = workload.courses.map(({ courseCode }) => courseCode);
    expect(
      timetables.every(
        ({ courses }) =>
          courses.length === codes.length &&
          codes.every((code) =>
            courses.some(({ courseCode }) => courseCode === code),
          ),
      ),
    ).toBe(true);
    expect(audit.checked).toBeGreaterThan(0);
    expect(audit.missedConflicts, JSON.stringify(audit.example)).toBe(
      baselineMissedConflicts[workload.id] ?? 0,
    );
    expect(signals.conflict).toBeNull();
  });

  it.fails.each(mixedWeekdayCases)(
    "rejects mixed weekday clashes in $id",
    ({ id, courses, pins }) => {
      const workload = brockProgramWorkloads.find(
        (scenario) => scenario.id === id,
      );
      const { timetables, signals } = runScenario({
        courses: workload.courses.filter(({ courseCode }) =>
          courses.includes(courseCode),
        ),
        pins,
      });
      expect(auditPublishedSchedules(timetables).checked).toBe(0);
      expect(timetables.length).toBeGreaterThan(0);
      expect(timetables.every((timetable) => timetable.hasConflicts)).toBe(
        true,
      );
      expect(signals.conflict?.pairs).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            a: expect.objectContaining({ courseCode: courses[0] }),
            b: expect.objectContaining({ courseCode: courses[1] }),
          }),
        ]),
      );
    },
  );
});
