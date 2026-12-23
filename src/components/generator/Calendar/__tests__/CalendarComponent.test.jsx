/* @vitest-environment jsdom */
import React from "react";
import PropTypes from "prop-types";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import CalendarComponent from "../CalendarComponent";
import {
  clearAllCourseData,
  storeCourseData,
} from "@/lib/generator/courseData";
import { CourseDetailsContext } from "@/lib/contexts/generator/CourseDetailsContext";
import {
  CourseColorsContext,
  CourseColorsProvider,
} from "@/lib/contexts/generator/CourseColorsContext";
import {
  clearAllPins,
  getPinnedComponents,
} from "@/lib/generator/pinnedComponents";
import {
  getTimeBlockEvents,
  removeTimeBlockEvent,
} from "@/lib/generator/createCalendarEvents";
import { getTimeSlots, reinitializeTimeSlots } from "@/lib/generator/timeSlots";

const mocks = vi.hoisted(() => ({
  enqueueSnackbar: vi.fn(),
  gotoDate: vi.fn(),
  selection: null,
}));

let isMobileViewport = false;

vi.mock("notistack", () => ({
  useSnackbar: () => ({
    enqueueSnackbar: mocks.enqueueSnackbar,
  }),
}));

vi.mock("@/lib/generator/timetableGeneration/timetableGeneration", () => ({
  generateTimetables: vi.fn(),
  getValidTimetables: vi.fn(() => []),
}));

vi.mock("@fullcalendar/react", async () => {
  const React = await import("react");

  const MockFullCalendar = React.forwardRef(function MockFullCalendar(
    {
      events = [],
      eventClick,
      datesSet,
      select,
      selectAllow,
      initialView,
      weekends,
      slotMinTime,
      slotMaxTime,
    },
    ref,
  ) {
    const [viewType, setViewType] = React.useState(
      initialView || "timeGridWeek",
    );
    const [weekOffset, setWeekOffset] = React.useState(0);
    const changeView = React.useCallback((nextView) => {
      setViewType(nextView);
    }, []);

    React.useImperativeHandle(
      ref,
      () => ({
        getApi: () => ({
          gotoDate: mocks.gotoDate,
          view: { type: viewType },
          changeView,
        }),
      }),
      [changeView, viewType],
    );

    React.useEffect(() => {
      datesSet?.({
        start: new Date(2024, 8, 2 + weekOffset),
        end: new Date(2024, 8, 9 + weekOffset),
      });
    }, [datesSet, weekOffset]);

    return (
      <div
        aria-label="Calendar events"
        data-view-type={viewType}
        data-weekends={weekends}
        data-slot-min-time={slotMinTime}
        data-slot-max-time={slotMaxTime}
      >
        <button
          type="button"
          onClick={() => {
            const [startStr, endStr] = mocks.selection;
            const selection = {
              startStr,
              endStr,
              start: new Date(startStr),
              end: new Date(endStr),
              jsEvent: { clientX: 120, clientY: 160 },
            };
            if (selectAllow?.(selection)) select?.(selection);
          }}
        >
          Block Friday afternoon
        </button>
        <button type="button" onClick={() => setWeekOffset(weekOffset + 7)}>
          Show following week
        </button>
        {events.map((event) => (
          <button
            key={event.id}
            type="button"
            onClick={(jsEvent) =>
              eventClick?.({
                event,
                jsEvent,
                el: jsEvent.currentTarget,
              })
            }
          >
            {event.title.trim()}
          </button>
        ))}
      </div>
    );
  });

  MockFullCalendar.propTypes = {
    events: PropTypes.array,
    initialView: PropTypes.string,
    weekends: PropTypes.bool,
    eventClick: PropTypes.func,
    datesSet: PropTypes.func,
    select: PropTypes.func,
    selectAllow: PropTypes.func,
    slotMinTime: PropTypes.string,
    slotMaxTime: PropTypes.string,
  };

  return {
    default: MockFullCalendar,
  };
});

const timetable = {
  courses: [
    {
      courseCode: "COSC1P02",
      courseName: "Introduction to Computer Science",
      duration: "2",
      mainComponents: [
        {
          id: "3591102",
          type: "LEC",
          sectionNumber: "1",
          instructor: "Ada Lovelace",
          schedule: {
            days: "M W",
            time: "0900-1000",
            startDate: 1725321600,
            endDate: 1732924800,
          },
        },
      ],
      secondaryComponents: {
        lab: {
          id: "3591103",
          type: "LAB",
          sectionNumber: "5",
          instructor: "Grace Hopper",
          schedule: {
            days: "F",
            time: "1400-1600",
            startDate: 1725321600,
            endDate: 1732924800,
          },
        },
      },
    },
  ],
};

const duration = "1725321600-1732924800-2";

const alternateTimetable = {
  courses: [
    {
      ...timetable.courses[0],
      mainComponents: [
        {
          ...timetable.courses[0].mainComponents[0],
          id: "3592102",
          sectionNumber: "2",
          schedule: {
            ...timetable.courses[0].mainComponents[0].schedule,
            time: "1000-1100",
          },
        },
      ],
      secondaryComponents: {
        lab: {
          ...timetable.courses[0].secondaryComponents.lab,
          id: "3592103",
          sectionNumber: "6",
          schedule: {
            ...timetable.courses[0].secondaryComponents.lab.schedule,
            time: "1600-1800",
          },
        },
      },
    },
  ],
};

const nursingTimetable = {
  courses: [
    {
      courseCode: "NURS4L01",
      mainComponents: [
        {
          id: "nursing-clinical",
          type: "CLI",
          sectionNumber: "1",
          schedule: {
            days: "M",
            time: "0630-1830",
            startDate: Date.parse("2024-09-02T04:00:00Z") / 1000,
            endDate: Date.parse("2024-09-02T04:00:00Z") / 1000,
          },
        },
      ],
    },
  ],
};

function renderCalendar(initialProps = {}) {
  const setTimetables = vi.fn();
  const setSelectedDuration = vi.fn();
  const setCourseDetails = vi.fn();
  const setCalendarUpdateHandler = vi.fn();
  const onTimeBlockChange = vi.fn();

  // currentTimetableIndex is owned by the parent (GeneratorPage) now, so the
  // test hosts it in a small stateful harness to drive the navigation buttons.
  function CalendarHarness({ timetables = [timetable], ...rest }) {
    const [currentTimetableIndex, setCurrentTimetableIndex] = React.useState(0);

    return (
      <CalendarComponent
        timetables={timetables}
        setTimetables={setTimetables}
        selectedDuration={duration}
        setSelectedDuration={setSelectedDuration}
        durations={[duration]}
        sortOption="default"
        currentTimetableIndex={currentTimetableIndex}
        setCurrentTimetableIndex={setCurrentTimetableIndex}
        onTimeBlockChange={onTimeBlockChange}
        {...rest}
      />
    );
  }

  CalendarHarness.propTypes = {
    timetables: PropTypes.array,
  };

  const calendarTree = (props) => (
    <CourseDetailsContext.Provider
      value={{ courseDetails: [], setCourseDetails }}
    >
      <CourseColorsContext.Provider
        value={{
          courseColors: {},
          updateCourseColor: vi.fn(),
          getDefaultColorForCourse: vi.fn(() => "#E74C3C"),
          initializeCourseColor: vi.fn(),
          setCalendarUpdateHandler,
        }}
      >
        <CalendarHarness {...props} />
      </CourseColorsContext.Provider>
    </CourseDetailsContext.Provider>
  );
  const { rerender } = render(calendarTree(initialProps));

  return {
    rerenderCalendar: (props) => rerender(calendarTree(props)),
    setTimetables,
    setSelectedDuration,
    setCalendarUpdateHandler,
    onTimeBlockChange,
  };
}

function CalendarUpdateHandlerProbe() {
  const renderCount = React.useRef(0);
  const { setCalendarUpdateHandler } = React.useContext(CourseColorsContext);

  renderCount.current += 1;
  if (renderCount.current > 10) {
    throw new Error(
      "Course color handler registration caused repeated re-renders",
    );
  }

  React.useEffect(() => {
    setCalendarUpdateHandler(() => vi.fn());
  }, [setCalendarUpdateHandler]);

  return <div>Calendar update handler registered</div>;
}

describe("CalendarComponent user interactions", () => {
  beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: query === "(max-width: 639px)" && isMobileViewport,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  beforeEach(() => {
    isMobileViewport = false;
    mocks.selection = ["2024-09-06T14:00:00", "2024-09-06T16:00:00"];
    clearAllPins();
    getTimeBlockEvents().forEach((block) => removeTimeBlockEvent(block.id));
    reinitializeTimeSlots();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    clearAllCourseData();
  });

  it("keeps the calendar mounted when the first generated results arrive", async () => {
    const { rerenderCalendar } = renderCalendar({
      timetables: [],
      generationPending: true,
    });
    const pendingCalendar = screen.getByLabelText("Calendar events");
    expect(pendingCalendar.dataset.slotMinTime).toBe("08:00:00");
    expect(pendingCalendar.dataset.slotMaxTime).toBe("23:00:00");

    rerenderCalendar({ timetables: [timetable] });

    expect(
      await screen.findByRole("button", { name: "COSC1P02 LEC 1" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Calendar events")).toBe(pendingCalendar);
  });

  it("keeps time-block editing available when selected courses yield zero schedules", async () => {
    storeCourseData({
      courseCode: "COSC1P02",
      sections: timetable.courses[0].mainComponents,
      labs: [],
      tutorials: [],
      seminars: [],
    });
    const { rerenderCalendar } = renderCalendar({ timetables: [] });

    expect(screen.getByText("No schedules yet")).toBeTruthy();
    expect(screen.queryByText("Your week is clear")).toBeNull();
    expect(screen.getByRole("button", { name: "Next schedule" }).disabled).toBe(
      true,
    );
    expect(
      screen.getByRole("button", { name: "View no timetables generated info" }),
    ).toBeTruthy();

    await userEvent.click(
      screen.getByRole("button", { name: "Block Friday afternoon" }),
    );
    expect(getTimeBlockEvents()).toEqual([
      expect.objectContaining({
        daysOfWeek: "F",
        startTime: "14:00",
        endTime: "16:00",
      }),
    ]);

    clearAllCourseData();
    rerenderCalendar({ timetables: [] });
    expect(screen.getByLabelText("Calendar events")).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "View no timetables generated info",
      }),
    ).toBeNull();

    removeTimeBlockEvent(getTimeBlockEvents()[0].id);
    rerenderCalendar({ timetables: [] });
    expect(screen.getByText("Your week is clear")).toBeTruthy();
  });

  it("navigates to the course week after reopening the same duration", async () => {
    const { rerenderCalendar } = renderCalendar();
    await waitFor(() => expect(mocks.gotoDate).toHaveBeenCalledTimes(1));

    rerenderCalendar({ timetables: [] });
    expect(screen.getByText("Your week is clear")).toBeTruthy();

    rerenderCalendar({ timetables: [], generationPending: true });
    await waitFor(() => expect(mocks.gotoDate).toHaveBeenCalledTimes(2));
  });

  it("pins and unpins a course component when the user clicks its calendar event", async () => {
    renderCalendar();

    const lectureEvent = await screen.findByRole("button", {
      name: "COSC1P02 LEC 1",
    });

    await userEvent.click(lectureEvent);
    expect(getPinnedComponents()).toContain("COSC1P02 MAIN 3591102");

    await userEvent.click(lectureEvent);
    expect(getPinnedComponents()).not.toContain("COSC1P02 MAIN 3591102");
  });

  it("pins secondary course components using their component type and base id", async () => {
    renderCalendar();

    await userEvent.click(
      (await screen.findAllByRole("button", { name: "COSC1P02 LAB 5" }))[0],
    );

    expect(getPinnedComponents()).toEqual(["COSC1P02 LAB 3591103"]);
  });

  it("moves between generated timetable results with the calendar navigation buttons", async () => {
    renderCalendar({
      timetables: [timetable, alternateTimetable],
    });

    expect(await screen.findByText("1 of 2")).toBeTruthy();

    const navButtons = document
      .querySelector("#calendarNavButtons")
      .querySelectorAll("button");

    const nextButton = navButtons[2];
    await userEvent.click(nextButton);
    expect(await screen.findByText("2 of 2")).toBeTruthy();

    const previousButton = navButtons[1];
    await userEvent.click(previousButton);
    await waitFor(() => expect(screen.getByText("1 of 2")).toBeTruthy());
  });

  it("expands for the selected timetable's clinical week and contracts on navigation", async () => {
    renderCalendar({ timetables: [nursingTimetable, timetable] });
    const calendar = screen.getByLabelText("Calendar events");
    await waitFor(() => expect(calendar.dataset.slotMinTime).toBe("06:30:00"));
    expect(calendar.dataset.slotMaxTime).toBe("23:00:00");
    expect(screen.getByRole("button", { name: "NURS4L01 CLI 1" })).toBeTruthy();

    await userEvent.click(
      screen.getByRole("button", { name: "Next schedule" }),
    );
    await waitFor(() => expect(calendar.dataset.slotMinTime).toBe("08:00:00"));

    await userEvent.click(
      screen.getByRole("button", { name: "Previous schedule" }),
    );
    await waitFor(() => expect(calendar.dataset.slotMinTime).toBe("06:30:00"));

    await userEvent.click(
      screen.getByRole("button", { name: "Show following week" }),
    );
    await waitFor(() => expect(calendar.dataset.slotMinTime).toBe("08:00:00"));
  });

  it("keeps desktop block selections on the original slot indices when hours expand", async () => {
    const { onTimeBlockChange } = renderCalendar({
      timetables: [nursingTimetable],
    });
    const calendar = screen.getByLabelText("Calendar events");
    await waitFor(() => expect(calendar.dataset.slotMinTime).toBe("06:30:00"));
    const selectTime = screen.getByRole("button", {
      name: "Block Friday afternoon",
    });

    for (const [start, end] of [
      ["06:30", "07:00"],
      ["07:30", "08:30"],
      ["21:30", "22:30"],
      ["22:00", "23:00"],
    ]) {
      mocks.selection = [`2024-09-06T${start}:00`, `2024-09-06T${end}:00`];
      await userEvent.click(selectTime);
      expect(getTimeBlockEvents()).toEqual([]);
      expect(onTimeBlockChange).not.toHaveBeenCalled();
    }

    mocks.selection = ["2024-09-06T08:00:00", "2024-09-06T08:30:00"];
    await userEvent.click(selectTime);
    expect(getTimeBlockEvents()).toEqual([
      expect.objectContaining({
        daysOfWeek: "F",
        startTime: "8:00",
        endTime: "8:30",
      }),
    ]);
    expect(getTimeSlots().F.slice(0, 2)).toEqual([true, false]);
    expect(onTimeBlockChange).toHaveBeenCalledTimes(1);
  });

  it("toggles between calendar and schedule views on mobile", async () => {
    isMobileViewport = true;
    renderCalendar();

    expect(screen.getByLabelText("Calendar events").dataset.viewType).toBe(
      "timeGridWeek",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Switch to schedule view" }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Calendar events").dataset.viewType).toBe(
        "listWeek",
      );
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Switch to calendar view" }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Calendar events").dataset.viewType).toBe(
        "timeGridWeek",
      );
    });
  });

  it.each(["Saturday", "Sunday"])(
    "shows %s blocks on mobile even with a weekday-only timetable",
    async (day) => {
      isMobileViewport = true;
      const { rerenderCalendar } = renderCalendar();
      const calendar = screen.getByLabelText("Calendar events");
      expect(calendar.dataset.weekends).toBe("false");

      await userEvent.click(screen.getByRole("button", { name: "Block time" }));
      await userEvent.click(screen.getByRole("button", { name: "Clear" }));
      await userEvent.click(screen.getByRole("button", { name: day }));
      await userEvent.type(screen.getByRole("textbox"), "Weekend job");
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Block time",
        }),
      );
      rerenderCalendar({ timetables: [timetable, alternateTimetable] });

      expect(
        await screen.findByRole("button", { name: "Weekend job" }),
      ).toBeTruthy();
      expect(calendar.dataset.weekends).toBe("true");

      const block = getTimeBlockEvents()[0];
      removeTimeBlockEvent(block.id);
      rerenderCalendar({ timetables: [timetable] });
      await waitFor(() => expect(calendar.dataset.weekends).toBe("false"));
    },
  );

  it("creates a blocked time slot when the user selects time on the calendar", async () => {
    const { setTimetables } = renderCalendar();

    await userEvent.click(
      screen.getByRole("button", { name: "Block Friday afternoon" }),
    );

    expect(getTimeBlockEvents()).toEqual([
      expect.objectContaining({
        daysOfWeek: "F",
        startTime: "14:00",
        endTime: "16:00",
      }),
    ]);
    expect(setTimetables).toHaveBeenCalled();
  });

  it("does not re-render repeatedly when registering the calendar update handler", () => {
    render(
      <CourseColorsProvider>
        <CalendarUpdateHandlerProbe />
      </CourseColorsProvider>,
    );

    expect(screen.getByText("Calendar update handler registered")).toBeTruthy();
  });
});
