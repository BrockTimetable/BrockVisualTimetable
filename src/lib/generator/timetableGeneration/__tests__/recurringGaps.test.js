import { describe, expect, it } from "vitest";
import { getCourseData } from "@/lib/generator/courseData";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { timetableSelectionKey } from "@/lib/urlState/timetableSelection";
import {
  describeMeeting,
  getScheduleMetrics,
} from "@/lib/webmcp/scheduleOptions";
import { course, section } from "../__eval__/catalogs";
import { runScenario } from "../__eval__/runScenario";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";
import { timetableAt } from "../packedTimetables";
import { createTimetableScorer } from "../utils/sortUtils";
import { generatePacked, queryPacked } from "../workerOperations";

describe("recurring timetable gaps", () => {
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
            time: "HYF 1000-1100",
            endDate: "1775188800",
            duration: "1",
          }),
        ]),
        course("WINTER", [
          section("3001", {
            time: "SYN 1300-1400",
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
    const metrics = getScheduleMetrics(timetable);
    expect(metrics).toMatchObject({
      totalGapMinutes: 180,
      largestGapMinutes: 120,
    });
    expect(metrics.meetings.map(describeMeeting)).toEqual([
      {
        courseCode: "FALL",
        type: "LEC",
        sectionId: "1001",
        day: "M",
        start: "08:00",
        end: "09:00",
      },
      {
        courseCode: "YEAR",
        type: "LEC",
        sectionId: "2001",
        day: "M",
        start: "10:00",
        end: "11:00",
      },
      {
        courseCode: "WINTER",
        type: "LEC",
        sectionId: "3001",
        day: "M",
        start: "13:00",
        end: "14:00",
      },
    ]);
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
});
