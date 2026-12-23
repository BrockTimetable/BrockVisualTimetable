// @vitest-environment jsdom
import { Calendar } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import { expect, it } from "vitest";
import {
  createCalendarEvents,
  getDaysOfWeek,
} from "../../createCalendarEvents";
import { section } from "../__eval__/catalogs";

it("renders a Monday meeting on its only Toronto calendar date", () => {
  const meeting = section("1001", {
    startDate: "1788753600",
    endDate: "1788753600",
  });
  const events = createCalendarEvents(
    {
      courses: [{ courseCode: "FIRST", mainComponents: [meeting] }],
    },
    getDaysOfWeek,
  );
  const calendar = new Calendar(document.createElement("div"), {
    plugins: [dayGridPlugin],
    initialView: "dayGridWeek",
    initialDate: "2026-09-07",
    events,
  });
  try {
    expect({
      startRecur: events[0].startRecur,
      endRecur: events[0].endRecur,
      occurrences: calendar
        .getEvents()
        .map(({ startStr }) => startStr.slice(0, 10)),
    }).toEqual({
      startRecur: "2026-09-07",
      endRecur: "2026-09-08",
      occurrences: ["2026-09-07"],
    });
  } finally {
    calendar.destroy();
  }
});
