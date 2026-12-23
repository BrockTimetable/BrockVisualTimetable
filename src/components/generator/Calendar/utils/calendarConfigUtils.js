import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import { TIME_SLOT_MINUTES } from "@/lib/generator/timeSlots";
import { formatMeetingClock } from "@/lib/generator/timetableGeneration/utils/timeUtils";
import { renderEventContent } from "./calendarUtils.jsx";

const getClockMinutes = (time) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

const getSlotBounds = (events, viewRange) => {
  let firstMinute = 8 * 60;
  let lastMinute = 23 * 60;
  const visibleDays = [];

  if (viewRange) {
    const day = new Date(viewRange.start);
    while (day < viewRange.end) {
      // Recurrence dates are date-only strings. Match the calendar's local day.
      const date = new Date(
        Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()),
      )
        .toISOString()
        .slice(0, 10);
      visibleDays.push({ date, weekday: String(day.getDay()) });
      day.setDate(day.getDate() + 1);
    }
  }

  for (const event of events) {
    const {
      allDay,
      extendedProps,
      startTime,
      endTime,
      daysOfWeek,
      startRecur,
      endRecur,
    } = event;
    if (allDay || extendedProps?.isBlocked || !startTime || !endTime) continue;

    const start = getClockMinutes(startTime);
    const end = getClockMinutes(endTime);
    if (start >= firstMinute && end <= lastMinute) continue;

    const occursThisWeek = visibleDays.some(
      ({ date, weekday }) =>
        daysOfWeek?.includes(weekday) &&
        (!startRecur || date >= startRecur) &&
        (!endRecur || date < endRecur),
    );
    if (occursThisWeek) {
      firstMinute = Math.min(
        firstMinute,
        Math.floor(start / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES,
      );
      lastMinute = Math.max(
        lastMinute,
        Math.ceil(end / TIME_SLOT_MINUTES) * TIME_SLOT_MINUTES,
      );
    }
  }

  return {
    slotMinTime: `${formatMeetingClock(firstMinute)}:00`,
    slotMaxTime: `${formatMeetingClock(lastMinute)}:00`,
  };
};

export const getFullCalendarConfig = ({
  calendarRef,
  showWeekends,
  events = [],
  viewRange,
  handleDatesSet,
  handleEventClick,
  handleSelect,
  handleSelectAllow,
  handleUnselect,
  handleEventMouseEnter,
  handleEventMouseLeave,
  isMobile = false,
  calendarView = "timeGridWeek",
}) => ({
  ref: calendarRef,
  plugins: [timeGridPlugin, listPlugin, interactionPlugin],
  initialView: "timeGridWeek",
  weekends:
    showWeekends ||
    events.some(
      ({ extendedProps, daysOfWeek }) =>
        extendedProps?.isBlocked &&
        daysOfWeek?.some((day) => day === "0" || day === "6"),
    ),
  headerToolbar: false,
  height: isMobile && calendarView === "listWeek" ? "auto" : 835,
  dayHeaderFormat: { weekday: "short" },
  dayHeaderContent: (arg) => {
    if (arg.view.type === "listWeek") {
      return arg.date.toLocaleDateString(undefined, {
        weekday: "long",
      });
    }
    return arg.text.toUpperCase();
  },
  listDayFormat: { weekday: "long" },
  listDaySideFormat: false,
  noEventsContent: "No classes this week",
  ...getSlotBounds(events, viewRange),
  slotDuration: `${formatMeetingClock(TIME_SLOT_MINUTES)}:00`,
  allDaySlot: true,
  allDayText: "ONLINE",
  eventContent: (eventInfo) =>
    renderEventContent(eventInfo, eventInfo.view.type === "listWeek"),
  eventClassNames: (arg) => {
    const classes = [];
    if (arg.event.extendedProps?.isPinned) classes.push("fc-event-pinned");
    if (arg.event.extendedProps?.isConflicting)
      classes.push("fc-event-conflict");
    return classes;
  },
  eventDidMount: (arg) => {
    if (isMobile && arg.view.type === "listWeek") {
      const eventColor = arg.event.backgroundColor || arg.event.borderColor;
      if (eventColor) {
        arg.el.style.setProperty("--calendar-list-event-color", eventColor);
      }
      arg.el.classList.add("fc-list-event-mobile");
    }

    if (arg.event.extendedProps?.isPinned) {
      arg.el.style.borderColor = "transparent";
      arg.el.style.borderWidth = "1px";
      arg.el.style.borderStyle = "solid";
    }
  },
  eventClick: handleEventClick,
  eventMouseEnter: handleEventMouseEnter,
  eventMouseLeave: handleEventMouseLeave,
  datesSet: handleDatesSet,
  selectable: !isMobile,
  selectMinDistance: 25,
  select: handleSelect,
  selectAllow: handleSelectAllow,
  unselect: handleUnselect,
  longPressDelay: 0,
  selectLongPressDelay: 500,
  firstDay: 1,
  events: events,
});
