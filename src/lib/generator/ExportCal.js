import { trackCalendarExportCompleted } from "@/lib/metrics";
import {
  parseMeetingDays,
  parseMeetingTime,
} from "./timetableGeneration/utils/timeUtils";

const ICS_TIMEZONE = "America/Toronto";
const calendarDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: ICS_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
let cachedTimetableData;
export function exportCal({ durationCount } = {}) {
  const blob = new Blob([generateICSFileData()], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "BrockTimetable.ics";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();

  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  trackCalendarExportCompleted({
    courseCount: cachedTimetableData?.courses?.length,
    durationCount,
  });
}

function generateICSFileData() {
  let ICSData =
    "BEGIN:VCALENDAR\n" +
    "VERSION:2.0\n" +
    "PRODID:-//Brock Timetable//Brock Timetable//EN\n" +
    "CALSCALE:GREGORIAN\n" +
    "BEGIN:VTIMEZONE\n" +
    "TZID:America/Toronto\n" +
    "X-LIC-LOCATION:America/Toronto\n" +
    "BEGIN:DAYLIGHT\n" +
    "TZOFFSETFROM:-0500\n" +
    "TZOFFSETTO:-0400\n" +
    "TZNAME:EDT\n" +
    "DTSTART:19700308T020000\n" +
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\n" +
    "END:DAYLIGHT\n" +
    "BEGIN:STANDARD\n" +
    "TZOFFSETFROM:-0400\n" +
    "TZOFFSETTO:-0500\n" +
    "TZNAME:EST\n" +
    "DTSTART:19701101T020000\n" +
    "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\n" +
    "END:STANDARD\n" +
    "END:VTIMEZONE\n";
  for (const course of cachedTimetableData.courses) {
    const { courseCode, mainComponents, secondaryComponents } = course;
    const { lab, seminar, tutorial } = secondaryComponents ?? {};
    for (const component of [...mainComponents, lab, seminar, tutorial]) {
      if (component) ICSData += addComponent(component, courseCode);
    }
  }
  ICSData = ICSData + "END:VCALENDAR";
  return ICSData;
}

// Use UTC for date arithmetic on Toronto wall-clock values. The result is
// intentionally written without a Z suffix because the event carries a TZID.
function getTorontoCalendarDate(timestamp) {
  const parts = calendarDateFormatter.formatToParts(new Date(timestamp * 1000));
  const { year, month, day } = Object.fromEntries(
    parts.map(({ type, value }) => [type, Number(value)]),
  );
  return new Date(Date.UTC(year, month - 1, day));
}

function findPreciseEventLocalTime(baseTimestamp, daysArray, minutes) {
  const dayMap = {
    U: 0,
    M: 1,
    T: 2,
    W: 3,
    R: 4,
    F: 5,
    S: 6,
  };
  const baseDate = getTorontoCalendarDate(baseTimestamp);
  const baseDay = baseDate.getUTCDay();
  const firstDay = daysArray[0];
  const targetDay = daysArray.slice(1).reduce((nearestDay, day) => {
    const candidateDay = dayMap[day];
    const candidateDistance = (candidateDay - baseDay + 7) % 7;
    const nearestDistance = (nearestDay - baseDay + 7) % 7;
    return candidateDistance < nearestDistance ? candidateDay : nearestDay;
  }, dayMap[firstDay]);
  const daysUntil = (targetDay - baseDay + 7) % 7;
  baseDate.setUTCDate(baseDate.getUTCDate() + daysUntil);
  baseDate.setUTCHours(Math.floor(minutes / 60), minutes % 60);

  return generateICSUtcTimestampFromDate(baseDate).slice(0, -1);
}

function generateICSEvent(
  startLocalTime,
  endLocalTime,
  endReoccurTimestamp,
  days,
  title,
  description,
) {
  const dayICSMap = {
    U: "SU",
    M: "MO",
    T: "TU",
    W: "WE",
    R: "TH",
    F: "FR",
    S: "SA",
  };
  let EventData = "BEGIN:VEVENT\n";
  EventData = EventData + "UID:" + self.crypto.randomUUID() + "\n";
  EventData =
    EventData + "DTSTAMP:" + generateICSUtcTimestampFromDate(new Date()) + "\n";
  EventData =
    EventData + "DTSTART;TZID=" + ICS_TIMEZONE + ":" + startLocalTime + "\n";
  EventData =
    EventData + "DTEND;TZID=" + ICS_TIMEZONE + ":" + endLocalTime + "\n";
  EventData =
    EventData +
    "RRULE:FREQ=WEEKLY;" +
    "UNTIL=" +
    generateICSUtcTimestampFromDate(new Date(endReoccurTimestamp * 1000)) +
    ";BYDAY=";
  const validDays = days
    .filter((day) => dayICSMap[day])
    .map((day) => dayICSMap[day]);
  for (let i = 0; i < validDays.length; i++) {
    EventData = EventData + validDays[i];
    if (i != validDays.length - 1) {
      EventData = EventData + ",";
    }
  }
  EventData = EventData + ";\n";
  EventData = EventData + "SUMMARY:" + title + "\n";
  if (description) {
    EventData = EventData + "DESCRIPTION:" + description + "\n";
  }
  EventData = EventData + "END:VEVENT\n";

  return EventData;
}

function addComponent(component, courseCode) {
  const interval = parseMeetingTime(component.schedule.time);
  if (!interval) return "";
  const [startMinute, endMinute] = interval;
  const componentDays = parseMeetingDays(component.schedule.days);
  if (!componentDays.length) return "";
  const firstStartLocalTime = findPreciseEventLocalTime(
    component.schedule.startDate,
    componentDays,
    startMinute,
  );
  const firstEndLocalTime = findPreciseEventLocalTime(
    component.schedule.startDate,
    componentDays,
    endMinute,
  );
  return generateICSEvent(
    firstStartLocalTime,
    firstEndLocalTime,
    component.schedule.endDate,
    componentDays,
    courseCode + " " + component.type,
    component.instructor,
  );
}

function generateICSUtcTimestampFromDate(date) {
  const pad = (n) => String(n).padStart(2, "0");

  const year = date.getUTCFullYear();
  const month = pad(date.getUTCMonth() + 1);
  const day = pad(date.getUTCDate());
  const hours = pad(date.getUTCHours());
  const minutes = pad(date.getUTCMinutes());
  const seconds = pad(date.getUTCSeconds());

  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

export function updateExportData(timetableData) {
  cachedTimetableData = timetableData;
}
