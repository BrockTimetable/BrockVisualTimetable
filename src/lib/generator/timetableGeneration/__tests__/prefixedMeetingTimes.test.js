import { afterEach, describe, expect, it, vi } from "vitest";
import { trackCalendarExportCompleted } from "@/lib/metrics";
import { describeOption } from "@/lib/webmcp/scheduleOptions";
import {
  createCalendarEvents,
  getDaysOfWeek,
} from "../../createCalendarEvents";
import { getCourseData } from "../../courseData";
import { exportCal } from "../../ExportCal";
import { getTimeSlots } from "../../timeSlots";
import { course, section } from "../__eval__/catalogs";
import { loadScenario, runScenario } from "../__eval__/runScenario";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";
import { timetableAt } from "../packedTimetables";
import { generatePacked } from "../workerOperations";

vi.mock("@/lib/metrics", () => ({
  trackCalendarExportCompleted: vi.fn(),
}));

function runSync(scenario) {
  const { timetables, metrics, signals } = runScenario(scenario);
  return {
    timetables,
    validCount: metrics.validTimetablesFound,
    conflict: signals.conflict,
    overridden: signals.overridden,
  };
}

function runPacked(scenario) {
  loadScenario(scenario);
  const { data, validCount, conflictInfo, overridden } = generatePacked({
    courses: Object.values(getCourseData()),
    timeSlots: getTimeSlots(),
    pins: [],
    sort: "default",
  });
  return {
    validCount,
    timetables: Array.from({ length: data.length }, (_, row) =>
      timetableAt(data, row),
    ),
    conflict: conflictInfo,
    overridden,
  };
}

const syn = section("1001", { type: "SYN", time: "SYN 800-830" });
const lecture = course("LECT", [section("2001")]);

afterEach(() => loadScenario({}));

describe.each([
  ["synchronous generator", runSync],
  ["packed worker generator", runPacked],
])("%s", (_, run) => {
  it("flags overlapping Monday SYN and lecture meetings", () => {
    const result = run({ courses: [course("SYNC", [syn]), lecture] });
    const events = createCalendarEvents(result.timetables[0], getDaysOfWeek);
    expect(result.validCount).toBe(0);
    expect(result.timetables).toHaveLength(1);
    expect(result.conflict.pairs).toHaveLength(1);
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event).toMatchObject({
        daysOfWeek: ["1"],
        startTime: "08:00",
        endTime: "08:30",
        extendedProps: { isConflicting: true },
      });
    }
  });

  it.each([
    ["SYN", "SYN 800-830"],
    ["HYF", "HYF 800 - 830"],
  ])("honors the Monday 08:00 block for %s", (type, time) => {
    const result = run({
      courses: [
        course("SYNC", [
          section("1001", { type, time }),
          section("1002", { type, time: `${type} 830-900` }),
        ]),
      ],
      blocked: { M: [0] },
    });
    expect(result.validCount).toBe(1);
    expect(result.timetables[0].courses[0].mainComponents[0].id).toBe("1002");
    expect(result.overridden).toBe(false);
  });

  it.each([
    ["SYN", "SYN"],
    ["HYF", ""],
    ["ASY", "ASY"],
  ])(
    "keeps untimed %s meetings all-day and free of conflicts",
    (type, time) => {
      const result = run({
        courses: [course("ONLINE", [section("1001", { type, time })]), lecture],
      });
      expect(result.validCount).toBe(1);
      const [event] = createCalendarEvents(result.timetables[0], getDaysOfWeek);
      expect(event.allDay).toBe(true);
      expect(event.startTime).toBeUndefined();
    },
  );
});

it("keeps the original ordering when resolving a positional shared link", () => {
  loadScenario({});
  const courses = [
    course("SYNC", [
      syn,
      section("1002", { type: "SYN", time: "SYN 830-900" }),
    ]),
    lecture,
  ];
  expect(
    resolveLegacyLinkSelection({
      courses,
      timeSlots: getTimeSlots(),
      pins: [],
      sort: "default",
      index: 0,
    }),
  ).toBe('["LECT:2001:::","SYNC:1001:::"]');
});

it("includes prefixed secondary meetings in calendar events and schedule descriptions", () => {
  const {
    timetables: [timetable],
  } = runSync({
    courses: [
      course("HYBRID", [section("1001", { type: "ASY", time: "ASY" })], {
        labs: [section("2001", { type: "HYF", time: "HYF 845 - 930" })],
      }),
    ],
  });
  const [main, lab] = createCalendarEvents(timetable, getDaysOfWeek);
  expect(main.allDay).toBe(true);
  expect(lab).toMatchObject({ startTime: "08:45", endTime: "09:30" });
  expect(describeOption("hybrid", timetable, {})).toMatchObject({
    earliestStart: "08:45",
    latestEnd: "09:30",
  });
});

it("exports prefixed meeting times as Toronto wall-clock times", async () => {
  const {
    timetables: [timetable],
  } = runSync({
    courses: [
      course("SYNC", [syn]),
      course("ONLINE", [section("2001", { type: "ASY", time: "ASY" })]),
    ],
  });
  createCalendarEvents(timetable, getDaysOfWeek);
  const capture = vi.spyOn(URL, "createObjectURL");
  vi.stubGlobal("document", {
    createElement: () => ({ style: {}, click: vi.fn() }),
    body: { appendChild: vi.fn(), removeChild: vi.fn() },
  });
  vi.stubGlobal("self", globalThis);
  try {
    exportCal();
    const [blob] = capture.mock.calls[0];
    const calendar = await blob.text();
    expect(calendar).toContain("DTSTART;TZID=America/Toronto:20250908T080000");
    expect(calendar).toContain("DTEND;TZID=America/Toronto:20250908T083000");
    expect(calendar).not.toContain("SUMMARY:ONLINE");
    expect(trackCalendarExportCompleted).toHaveBeenCalledWith({
      courseCount: 2,
      durationCount: 1,
    });
  } finally {
    capture.mockRestore();
    vi.unstubAllGlobals();
  }
});
