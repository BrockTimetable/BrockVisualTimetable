let timeBlockEvents = [];
import { updateExportData } from "./ExportCal";
import { getTorontoCalendarDate } from "./calendarDate";
import {
  formatMeetingClock,
  parseMeetingTime,
} from "./timetableGeneration/utils/timeUtils";

export const createCalendarEvents = (
  timetable,
  getDaysOfWeek,
  courseColors = {},
) => {
  const newEvents = [];

  // Set of "courseCode|componentId" keys for components that are part of an
  // unavoidable conflict, so their calendar events can be highlighted.
  const conflictKeys = timetable?.conflictKeys;

  /*
    Note: In cases where we have multiple main course components, (such as two LECs)
    the components will have the same ID and as such we have to append an index counter
    to create unique IDs for each calendar event.
    */
  const getUniqueId = (baseId) => {
    let counter = 1;
    let uniqueId = baseId;
    while (newEvents.some((event) => event.id === uniqueId)) {
      uniqueId = `${baseId}-${counter}`;
      counter++;
    }
    return uniqueId;
  };
  const createEvent = (course, component) => {
    const uniqueId = getUniqueId(component.id);
    const customColor = courseColors[course.courseCode] || "default";
    const isConflicting =
      conflictKeys?.has(`${course.courseCode}|${component.id}`) ?? false;
    const event = {
      id: uniqueId,
      title: `${course.courseCode} ${component.type} ${
        /^\d+$/.test(component.sectionNumber)
          ? ` ${component.sectionNumber}`
          : ""
      }`,
      daysOfWeek: getDaysOfWeek(component.schedule.days || "M T W R F"),
      startRecur: formatDate(component.schedule.startDate, false),
      endRecur: formatDate(component.schedule.endDate, true),
      description: component.instructor,
      color: customColor,
      extendedProps: {
        courseCode: course.courseCode,
        componentId: component.id,
        courseName: course.courseName || "",
        isPinned: component.pinned,
        isMain: component.isMain ?? false,
        isConflicting,
      },
    };

    const interval = parseMeetingTime(component.schedule.time);
    if (interval) {
      event.startTime = formatMeetingClock(interval[0]);
      event.endTime = formatMeetingClock(interval[1]);
    } else {
      event.allDay = true;
    }

    newEvents.push(event);
  };

  const addTimeBlockEvent = (block) => {
    newEvents.push({
      id: `block-${block.id}`,
      title: block.title || "",
      daysOfWeek: getDaysOfWeek(block.daysOfWeek),
      startTime: block.startTime,
      endTime: block.endTime,
      startRecur: block.startRecur,
      endRecur: "9999-12-31",
      color: "grey",
      extendedProps: {
        isBlocked: true,
      },
    });
  };

  timeBlockEvents.forEach(addTimeBlockEvent);

  if (!timetable || !timetable.courses) {
    return newEvents;
  }

  timetable.courses.forEach((course) => {
    for (const component of course.mainComponents ?? []) {
      component.isMain = true;
      createEvent(course, component);
    }

    const { lab, tutorial, seminar } = course.secondaryComponents ?? {};
    for (const component of [lab, tutorial, seminar]) {
      if (component) createEvent(course, component);
    }
  });

  updateExportData(timetable);
  return newEvents;
};

export const getDaysOfWeek = (days) => {
  const dayMap = {
    M: "1",
    T: "2",
    W: "3",
    R: "4",
    F: "5",
    S: "6",
    U: "0",
  };

  return days
    .replace(/\s+/g, "")
    .split("")
    .map((day) => dayMap[day]);
};

const formatDate = (timestamp, isEndDate) => {
  if (
    timestamp == null ||
    timestamp === "" ||
    !Number.isFinite(Number(timestamp))
  ) {
    return undefined;
  }
  const date = getTorontoCalendarDate(timestamp);
  // FullCalendar uses an exclusive end. Include the last Toronto calendar day.
  if (isEndDate) {
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
};

export const getTimeBlockEvents = () => {
  return timeBlockEvents;
};

export const addTimeBlockEvent = (block) => {
  timeBlockEvents.push(block);
};

export const removeTimeBlockEvent = (blockId) => {
  timeBlockEvents = timeBlockEvents.filter((block) => block.id !== blockId);
};

export const clearAllTimeBlockEvents = () => {
  timeBlockEvents = [];
};

export const updateTimeBlockEventTitle = (blockId, newTitle) => {
  const blockIndex = timeBlockEvents.findIndex((block) => block.id === blockId);
  if (blockIndex !== -1) {
    timeBlockEvents[blockIndex].title = newTitle || "";
  }
};

export const isEventPinned = (event) => {
  return event.extendedProps && event.extendedProps.isPinned;
};
