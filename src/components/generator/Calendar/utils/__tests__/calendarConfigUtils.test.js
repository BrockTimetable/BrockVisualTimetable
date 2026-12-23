// @vitest-environment jsdom
import { Calendar } from "@fullcalendar/core";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { getFullCalendarConfig } from "../calendarConfigUtils";

describe("getFullCalendarConfig visible hours", () => {
  const viewRange = {
    start: new Date(2026, 8, 7),
    end: new Date(2026, 8, 12),
  };
  const earlyMeeting = {
    daysOfWeek: ["1"],
    startRecur: "2026-09-07",
    endRecur: "2026-09-08",
    startTime: "06:30",
    endTime: "18:30",
  };
  const defaultHours = {
    slotMinTime: "08:00:00",
    slotMaxTime: "23:00:00",
  };

  it("shows the full early meeting and rounds a late meeting out to a half hour", () => {
    const lateMeeting = {
      daysOfWeek: ["5"],
      startRecur: "2026-09-11",
      endRecur: "2026-09-12",
      startTime: "22:00",
      endTime: "23:40",
    };
    expect(
      getFullCalendarConfig({ events: [earlyMeeting, lateMeeting], viewRange }),
    ).toMatchObject({
      slotMinTime: "06:30:00",
      slotMaxTime: "24:00:00",
      slotDuration: "00:30:00",
    });
  });

  it.each([
    ["ends before the visible week", { endRecur: "2026-09-07" }],
    [
      "starts at the exclusive view end",
      { startRecur: "2026-09-12", endRecur: undefined, daysOfWeek: ["6"] },
    ],
    [
      "meets only before its recurrence starts",
      { startRecur: "2026-09-08", endRecur: "2026-09-12" },
    ],
    ["meets only on its exclusive recurrence end", { daysOfWeek: ["2"] }],
    ["is all-day", { allDay: true }],
    ["is untimed", { startTime: undefined, endTime: undefined }],
    ["is a time block", { extendedProps: { isBlocked: true } }],
    ["fits the usual hours", { startTime: "08:00", endTime: "23:00" }],
  ])("keeps the usual hours when the event %s", (_label, event) => {
    expect(
      getFullCalendarConfig({
        events: [{ ...earlyMeeting, ...event }],
        viewRange,
      }),
    ).toMatchObject(defaultHours);
  });

  it("keeps the usual hours without courses or before the visible week is known", () => {
    expect(getFullCalendarConfig({ viewRange })).toMatchObject(defaultHours);
    expect(getFullCalendarConfig({ events: [earlyMeeting] })).toMatchObject(
      defaultHours,
    );
  });

  it("renders an early row and removes it when FullCalendar moves to a week without that meeting", () => {
    const element = document.createElement("div");
    const events = [{ ...earlyMeeting, title: "NURS4L01 clinical" }];
    const config = getFullCalendarConfig({ events, viewRange });
    const calendar = new Calendar(element, {
      plugins: config.plugins,
      events,
      firstDay: config.firstDay,
      initialView: config.initialView,
      initialDate: "2026-09-07",
      slotMinTime: config.slotMinTime,
      slotMaxTime: config.slotMaxTime,
      slotDuration: config.slotDuration,
    });
    try {
      const earlyRow = () =>
        element.querySelector('.fc-timegrid-slot[data-time="06:30:00"]');
      calendar.render();
      expect(earlyRow()).toBeTruthy();
      expect(element.querySelector(".fc-event-title")?.textContent).toBe(
        "NURS4L01 clinical",
      );

      calendar.next();
      const nextConfig = getFullCalendarConfig({
        events,
        viewRange: {
          start: calendar.view.activeStart,
          end: calendar.view.activeEnd,
        },
      });
      calendar.setOption("slotMinTime", nextConfig.slotMinTime);
      expect(earlyRow()).toBeNull();
      expect(element.querySelector(".fc-event-title")).toBeNull();
    } finally {
      calendar.destroy();
    }
  });
});

describe("getFullCalendarConfig mobile views", () => {
  it("defaults mobile to the weekly calendar grid", () => {
    const config = getFullCalendarConfig({ isMobile: true });

    expect(config.initialView).toBe("timeGridWeek");
    expect(config.height).toBe(835);
  });

  it("uses the compact schedule layout when selected on mobile", () => {
    const config = getFullCalendarConfig({
      isMobile: true,
      calendarView: "listWeek",
    });

    expect(config.initialView).toBe("timeGridWeek");
    expect(config.height).toBe("auto");

    const content = config.eventContent({
      event: {
        start: new Date("2026-09-28T09:00:00"),
        end: new Date("2026-09-28T10:00:00"),
        title: "Blocked time",
        extendedProps: { isBlocked: true },
      },
      view: { type: "listWeek" },
      timeText: "9:00am - 10:00am",
    });

    expect(content.props.className).toBe("calendar-list-event-content");
  });

  it.each([30, 60, 90, 120])(
    "renders %i-minute course events identically on mobile and desktop",
    (duration) => {
      const eventInfo = {
        event: {
          start: new Date("2026-09-28T09:00:00"),
          end: new Date(
            new Date("2026-09-28T09:00:00").getTime() + duration * 60000,
          ),
          title: "COSC1P02 LEC 1",
          extendedProps: {
            courseName: "Introduction to Computer Science",
            description: "Nishat, Rahnuma Islam",
            isPinned: true,
          },
        },
        view: { type: "timeGridWeek" },
        timeText: "9:00am - 10:00am",
      };
      const mobile = renderToStaticMarkup(
        getFullCalendarConfig({ isMobile: true }).eventContent(eventInfo),
      );
      const desktop = renderToStaticMarkup(
        getFullCalendarConfig({ isMobile: false }).eventContent(eventInfo),
      );

      expect(mobile).toBe(desktop);
      expect(mobile).toContain(eventInfo.timeText);
      expect(mobile).toContain(eventInfo.event.title);
      expect(mobile).toContain("lucide-pin");
      expect(mobile.includes(eventInfo.event.extendedProps.courseName)).toBe(
        duration >= 90,
      );
      expect(mobile.includes(eventInfo.event.extendedProps.description)).toBe(
        duration >= 90,
      );
    },
  );

  it.each([30, 90])(
    "renders %i-minute blocked events identically on mobile and desktop",
    (duration) => {
      const eventInfo = {
        event: {
          start: new Date("2026-09-28T09:00:00"),
          end: new Date(
            new Date("2026-09-28T09:00:00").getTime() + duration * 60000,
          ),
          title: "A blocked time label longer than twenty-five characters",
          extendedProps: { isBlocked: true },
        },
        view: { type: "timeGridWeek" },
        timeText: "9:00am - 10:30am",
      };
      const mobile = renderToStaticMarkup(
        getFullCalendarConfig({ isMobile: true }).eventContent(eventInfo),
      );
      const desktop = renderToStaticMarkup(
        getFullCalendarConfig({ isMobile: false }).eventContent(eventInfo),
      );

      expect(mobile).toBe(desktop);
      expect(mobile).toContain("lucide-ban");
      expect(mobile.includes(eventInfo.timeText)).toBe(duration >= 90);
      expect(mobile.includes(`${eventInfo.event.title.slice(0, 25)}...`)).toBe(
        duration >= 90,
      );
    },
  );
});
