// @vitest-environment jsdom
/* eslint-disable react/prop-types -- Test doubles only consume planner-owned props. */
import { StrictMode, useEffect } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GeneratorPage from "../GeneratorPage";
import eventBus from "@/lib/eventBus";
import { getCourse } from "@/lib/generator/fetchData";
import { getCourseData } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getTimeBlockEvents } from "@/lib/generator/createCalendarEvents";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import {
  requestLegacySelection,
  requestTimetables,
  restoreTimetableSelection,
} from "@/lib/generator/timetableGeneration/timetableWorkerClient";
import { decodeState, encodeState } from "@/lib/urlState/urlEncoder";
import { savePlannerDraft } from "@/lib/urlState/plannerDraft";
import cosc from "@/lib/generator/timetableGeneration/__tests__/__mocks__/COSC1P02.json";

vi.mock("@/components/generator", () => ({
  NavbarComponent: () => null,
  InputFormTopComponent: ({
    addedCourses,
    sortOption,
    setSortOption,
    timetableType,
    term,
  }) => (
    <>
      <output>
        {[...addedCourses, sortOption, timetableType, term].join(" / ")}
      </output>
      <button onClick={() => setSortOption("minimizeClassDays")}>
        Change sort
      </button>
    </>
  ),
  InputFormBottomComponent: () => null,
  CalendarComponent: ({
    timetables,
    selectedDuration,
    currentTimetableIndex,
    setCurrentTimetableIndex,
    onDisplayedTimetableChange,
  }) => {
    useEffect(() => {
      onDisplayedTimetableChange({
        source: timetables,
        duration: selectedDuration,
        index: currentTimetableIndex,
        timetable: timetables.at(currentTimetableIndex),
        pending: false,
      });
    }, [
      timetables,
      selectedDuration,
      currentTimetableIndex,
      onDisplayedTimetableChange,
    ]);
    return (
      <button onClick={() => setCurrentTimetableIndex(1)}>Next schedule</button>
    );
  },
}));
vi.mock("@/components/generator/Dialogs/ConflictDialog", () => ({
  default: () => null,
}));
vi.mock("@/components/sitewide/FooterComponent", () => ({
  default: () => null,
}));
vi.mock("@/components/sitewide/ShareFeatureBanner", () => ({
  default: () => null,
}));
vi.mock("@/lib/generator/fetchData", () => ({ getCourse: vi.fn() }));
vi.mock("@/lib/generator/timetableGeneration/timetableWorkerClient", () => ({
  cancelTimetableGeneration: vi.fn(),
  requestTimetables: vi.fn(),
  requestLegacySelection: vi.fn(),
  restoreTimetableSelection: vi.fn(),
}));
vi.mock("@/lib/webmcp/useScheduleWebMcp", () => ({
  useScheduleWebMcp: vi.fn(),
}));

const DRAFT_KEY = "brock-timetable:planner-draft";
const courseLabel = "COSC 1P02 D2";
const block = { d: "F", s: "13:00", e: "14:00", n: "Work" };
const savedPlan = {
  c: [courseLabel],
  p: ["2417101"],
  tb: [block],
  tt: "UG",
  term: "FW",
  sort: "d",
  sd: "2",
  col: { COSC1P02: "#7847CE" },
};
const selection = (section) => JSON.stringify([`COSC1P02:${section}:::`]);
const results = ["2417101", "2417102"].map((id) => ({
  courses: [{ courseCode: "COSC1P02", mainComponents: [{ id }] }],
}));
const openLink = (state) => {
  const encoded = encodeState(state);
  window.history.replaceState(null, "", `/?s=${encoded}`);
  return encoded;
};
const urlState = () =>
  decodeState(new URLSearchParams(window.location.search).get("s"));
const openPlanner = () =>
  render(
    <StrictMode>
      <GeneratorPage />
    </StrictMode>,
  );

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  // Vitest 3 can expose Node 26's storage instead of jsdom's browser storage.
  vi.stubGlobal("localStorage", globalThis.jsdom.window.localStorage);
  window.localStorage.clear();
  vi.resetAllMocks();
  vi.mocked(getCourse).mockResolvedValue(cosc);
  vi.mocked(requestTimetables).mockResolvedValue(results);
  vi.mocked(restoreTimetableSelection).mockImplementation(
    async (options, key) => ({
      results: options,
      index: key === selection("2417102") ? 1 : 0,
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("planner recovery", () => {
  it("keeps usable courses, pins, blocks and settings when courses and pins have changed", async () => {
    vi.mocked(getCourse).mockRejectedValueOnce({ response: { status: 404 } });
    openLink({
      ...savedPlan,
      c: ["HIST 4P29 D2", courseLabel],
      p: ["2416101", "2417101", "9999999"],
      selection: JSON.stringify(["COSC1P02:2417101:::", "HIST4P29:9999999:::"]),
    });
    openPlanner();

    await screen.findByText("Courses no longer offered: HIST 4P29 D2.");
    screen.getByText("Section pins no longer available: 2416101, 9999999.");
    expect(getPinnedComponents()).toEqual([
      "COSC1P02 DURATION 2",
      "COSC1P02 MAIN 2417101",
    ]);
    expect(getTimeBlockEvents()).toEqual([
      expect.objectContaining({ title: "Work" }),
    ]);
    expect(getTimeSlots().F.slice(9, 13)).toEqual([false, true, true, false]);
    await waitFor(() =>
      expect(urlState()).toMatchObject({
        ...savedPlan,
        v: 4,
        selection: selection("2417101"),
      }),
    );
    expect(restoreTimetableSelection).toHaveBeenCalledWith(
      results,
      selection("2417101"),
      expect.any(Object),
      expect.any(AbortSignal),
    );
    expect(getCourse).toHaveBeenCalledTimes(2);
  });

  it("retains blocks and preferences when the saved duration is no longer offered", async () => {
    openLink({ ...savedPlan, c: ["COSC 1P02 D9"], p: [] });
    openPlanner();

    await screen.findByText("Courses no longer offered: COSC 1P02 D9.");
    expect(getCourseData()).toEqual({});
    expect(requestTimetables).not.toHaveBeenCalled();
    expect(getTimeBlockEvents()).toHaveLength(1);
    screen.getByText("minimizeClassDays / UG / FW");
  });

  it("preserves the exact shared source and existing draft across an outage, then retries", async () => {
    const existingDraft = encodeState({ ...savedPlan, term: "SU" });
    savePlannerDraft(existingDraft);
    vi.mocked(getCourse)
      .mockRejectedValueOnce({ response: { status: 404 } })
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce({ response: { status: 404 } });
    const encoded = openLink({
      ...savedPlan,
      c: ["HIST 4P29 D2", courseLabel],
    });
    openPlanner();

    await screen.findByText(/Course data could not be loaded for COSC 1P02 D2/);
    expect(new URLSearchParams(window.location.search).get("s")).toBe(encoded);
    expect(window.localStorage.getItem(DRAFT_KEY)).toBe(existingDraft);
    expect(getCourseData()).toEqual({});
    expect(getPinnedComponents()).toEqual([]);
    expect(getTimeBlockEvents()).toEqual([]);
    expect(screen.queryByText(/Courses no longer offered/)).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Retry opening timetable" }),
    );
    await screen.findByText("Courses no longer offered: HIST 4P29 D2.");
    await waitFor(() => expect(urlState()?.c).toEqual([courseLabel]));
    expect(window.localStorage.getItem(DRAFT_KEY)).toBe(existingDraft);
  });

  it("autosaves a shared plan after editing it and restores the exact option at a bare URL", async () => {
    openLink({ ...savedPlan, p: [], selection: selection("2417101") });
    const first = openPlanner();
    await waitFor(() => {
      expect(
        screen
          .getByRole("button", { name: "Next schedule" })
          .closest("[inert]"),
      ).toBeNull();
      expect(urlState()?.selection).toBe(selection("2417101"));
    });
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next schedule" }));
    await waitFor(() =>
      expect(decodeState(window.localStorage.getItem(DRAFT_KEY))).toMatchObject(
        {
          ...savedPlan,
          p: [],
          i: 1,
          selection: selection("2417102"),
        },
      ),
    );
    first.unmount();
    window.history.replaceState(null, "", "/");
    openPlanner();

    await screen.findByText("Recovered your local draft");
    await waitFor(() =>
      expect(urlState()?.selection).toBe(selection("2417102")),
    );
    expect(getTimeBlockEvents()).toHaveLength(1);
  });

  it("autosaves edited preferences even while generation is pending", async () => {
    const first = openPlanner();
    act(() => eventBus.emit("timetableGenerationPending", true));
    fireEvent.click(screen.getByRole("button", { name: "Change sort" }));
    expect(decodeState(window.localStorage.getItem(DRAFT_KEY))).toMatchObject({
      c: [],
      sort: "d",
    });
    expect(window.location.search).toBe("");
    first.unmount();
    openPlanner();

    await screen.findByText("Recovered your local draft");
    screen.getByText("minimizeClassDays / UG / FW");
    expect(getCourse).not.toHaveBeenCalled();
  });

  it("keeps a failed draft recoverable after a network error and a second visit", async () => {
    const encoded = encodeState(savedPlan);
    savePlannerDraft(encoded);
    vi.mocked(getCourse).mockRejectedValueOnce(new Error("Network error"));
    const first = openPlanner();
    await screen.findByText(/Your local draft is still saved/);
    expect(window.location.search).toBe("");
    expect(window.localStorage.getItem(DRAFT_KEY)).toBe(encoded);

    first.unmount();
    openPlanner();
    await screen.findByText("Recovered your local draft");
    expect(getPinnedComponents()).toContain("COSC1P02 MAIN 2417101");
  });

  it("keeps constraints when generation finds no timetable", async () => {
    vi.mocked(requestTimetables).mockResolvedValue([]);
    openLink(savedPlan);
    openPlanner();

    await screen.findByText(
      /There are no timetables for the recovered constraints/,
    );
    expect(urlState()).toMatchObject(savedPlan);
    expect(getPinnedComponents()).toContain("COSC1P02 MAIN 2417101");
  });

  it.each([
    [2, 0],
    [3, 6],
  ])("resolves legacy v%i links through the legacy worker", async (v, i) => {
    vi.mocked(requestLegacySelection).mockResolvedValue(selection("2417102"));
    openLink({ ...savedPlan, v, i });
    openPlanner();

    await waitFor(() =>
      expect(urlState()).toMatchObject({
        v: 4,
        selection: selection("2417102"),
        i: 1,
      }),
    );
    expect(requestLegacySelection).toHaveBeenCalledWith(
      "minimizeClassDays",
      expect.any(Object),
      i,
      expect.any(AbortSignal),
    );
  });

  it("does not replay a legacy index against changed constraints", async () => {
    openLink({ ...savedPlan, v: 3, i: 6, p: ["9999999"] });
    openPlanner();

    await screen.findByText("Section pins no longer available: 9999999.");
    expect(requestLegacySelection).not.toHaveBeenCalled();
    await waitFor(() => expect(urlState()?.i).toBe(0));
  });
});
