// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useScheduleWebMcp } from "../useScheduleWebMcp";
import { getCourse } from "@/lib/generator/fetchData";
import {
  course,
  section,
} from "@/lib/generator/timetableGeneration/__eval__/catalogs";
import { loadScenario } from "@/lib/generator/timetableGeneration/__eval__/runScenario";
import { trackWebMcpAvailable, trackWebMcpToolCompleted } from "@/lib/metrics";

vi.mock("@/lib/metrics", () => ({
  trackWebMcpAvailable: vi.fn(),
  trackWebMcpToolCompleted: vi.fn(),
  trackWebMcpToolFailed: vi.fn(),
}));
vi.mock("@/lib/generator/fetchData", () => ({ getCourse: vi.fn() }));

const setters = {
  setTimetables: vi.fn(),
  setAddedCourses: vi.fn(),
  setTimetableType: vi.fn(),
  setTerm: vi.fn(),
  setSelectedDuration: vi.fn(),
  setDurations: vi.fn(),
  setCurrentTimetableIndex: vi.fn(),
  onTimeBlockChange: vi.fn(),
};

function Harness() {
  useScheduleWebMcp({
    timetables: [],
    addedCourses: [],
    timetableType: "UG",
    term: "FW",
    sortOption: "default",
    courseColors: {},
    ...setters,
  });
  return null;
}

afterEach(() => {
  loadScenario({});
  delete document.modelContext;
  vi.clearAllMocks();
});

describe("useScheduleWebMcp", () => {
  it("reports time-block overrides when previewing a course addition", async () => {
    const fixed = course("FIXD1P01", [section("1001")]);
    const other = course("OTHR1P01", [
      section("2001"),
      section("2002", { time: "900-930" }),
    ]);
    getCourse.mockResolvedValue(other);
    loadScenario({ courses: [fixed], blocked: { M: [2] } });
    const registerTool = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool },
    });

    render(<Harness />);
    const preview = registerTool.mock.calls
      .map(([definition]) => definition)
      .find(({ name }) => name === "previewCourseAddition");
    const runPreview = async () =>
      JSON.parse(await preview.execute({ courses: ["OTHR 1P01 D2"] }));

    expect(await runPreview()).toMatchObject({
      ok: true,
      conflictFreeOptions: 1,
      timeBlocksOverridden: true,
    });
    loadScenario({ courses: [fixed] });
    expect(await runPreview()).toMatchObject({
      ok: true,
      conflictFreeOptions: 1,
      timeBlocksOverridden: false,
    });
    expect(setters.setTimetables).not.toHaveBeenCalled();
    expect(setters.onTimeBlockChange).not.toHaveBeenCalled();
  });

  it("registers the complete schedule-management tool surface when WebMCP is available", async () => {
    const registerTool = vi.fn(() => Promise.resolve());
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool },
    });

    const { unmount } = render(<Harness />);
    await waitFor(() => expect(registerTool).toHaveBeenCalledTimes(15));
    expect(trackWebMcpAvailable).toHaveBeenCalledTimes(1);

    expect(
      registerTool.mock.calls.map(([definition]) => definition.name),
    ).toEqual([
      "searchCourses",
      "createSchedule",
      "addCourses",
      "previewCourseAddition",
      "removeCourses",
      "setSchedulePreferences",
      "setUnavailableTimes",
      "pinSections",
      "unpinSections",
      "searchScheduleOptions",
      "getScheduleOptionDetails",
      "compareScheduleOptions",
      "selectScheduleOption",
      "getCurrentSchedule",
      "exportSchedule",
    ]);

    const currentScheduleTool = registerTool.mock.calls
      .map(([definition]) => definition)
      .find(({ name }) => name === "getCurrentSchedule");
    await currentScheduleTool.execute({});
    expect(trackWebMcpToolCompleted).toHaveBeenCalledWith(
      expect.objectContaining({ toolName: "getCurrentSchedule" }),
    );

    unmount();
    expect(
      registerTool.mock.calls.every(([, options]) => options.signal.aborted),
    ).toBe(true);
  });
});
