// Brock uses one character per weekday, with optional whitespace between codes.
export const parseMeetingDays = (days) =>
  (days ?? "").replace(/\s/g, "").split("");

const slotStart = 8 * 60;
const slotMinutes = 30;

function clockMinutes(time) {
  if (!/^\d{3,4}$/.test(time)) return NaN;
  const hours = Number(time.slice(0, -2));
  const minutes = Number(time.slice(-2));
  return minutes < 60 && (hours < 24 || (hours === 24 && minutes === 0))
    ? hours * 60 + minutes
    : NaN;
}

export function parseMeetingTime(time) {
  const [start, end, extra] = (time ?? "")
    .trimStart()
    .replace(/^(SYN|HYF)\s*/, "")
    .replace(/\s/g, "")
    .split("-");
  const startMinute = clockMinutes(start);
  const endMinute = clockMinutes(end);
  return extra === undefined && startMinute < endMinute
    ? [startMinute, endMinute]
    : null;
}

export function formatMeetingClock(minutes) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const remainder = String(minutes % 60).padStart(2, "0");
  return `${hours}:${remainder}`;
}

export function blockedMeetingMinutes({ days, time }, timeSlots) {
  const interval = parseMeetingTime(time);
  if (!interval) return { total: 0, blocked: 0 };
  const [start, end] = interval;
  const weekdays = parseMeetingDays(days);
  let blocked = 0;
  for (const day of weekdays) {
    const slots = timeSlots[day];
    if (!slots) continue;
    const first = Math.max(0, Math.floor((start - slotStart) / slotMinutes));
    const last = Math.min(
      slots.length,
      Math.ceil((end - slotStart) / slotMinutes),
    );
    for (let slot = first; slot < last; slot++) {
      if (!slots[slot]) continue;
      const from = slotStart + slot * slotMinutes;
      blocked += Math.min(end, from + slotMinutes) - Math.max(start, from);
    }
  }
  return { total: weekdays.length * (end - start), blocked };
}

// The original calendar slot conversion is used when resolving positional links.
export const timeToSlot = (time) => {
  const timeCache = {
    800: 0,
    830: 1,
    900: 2,
    930: 3,
    1000: 4,
    1030: 5,
    1100: 6,
    1130: 7,
    1200: 8,
    1230: 9,
    1300: 10,
    1330: 11,
    1400: 12,
    1430: 13,
    1500: 14,
    1530: 15,
    1600: 16,
    1630: 17,
    1700: 18,
    1730: 19,
    1800: 20,
    1830: 21,
    1900: 22,
    1930: 23,
    2000: 24,
    2030: 25,
    2100: 26,
    2130: 27,
  };

  if (Object.prototype.hasOwnProperty.call(timeCache, time)) {
    return timeCache[time];
  }

  const [hours, minutes] =
    time.length === 3
      ? [parseInt(time[0]), parseInt(time[1] + "0")]
      : [parseInt(time.slice(0, 2)), parseInt(time.slice(2))];

  return (hours - 8) * 2 + (minutes === 30 ? 1 : 0);
};

export function legacyMeetingMinutes(time) {
  if (!time || /[a-zA-Z]/.test(time)) return null;
  return time
    .split("-")
    .map((part) => timeToSlot(part.trim()) * slotMinutes + slotStart);
}

export const isSlotAvailable = (timeSlots, day, startSlot, endSlot) => {
  const slots = timeSlots[day];
  for (let i = startSlot; i < endSlot; i++) {
    if (slots[i]) return false;
  }
  return true;
};

export const calculateBlockedPercentage = (component, timeSlots) => {
  const { days, time } = component.schedule;
  if (!time || /[a-zA-Z]/.test(time)) return 100;

  const [startSlot, endSlot] = time.split("-").map((t) => timeToSlot(t.trim()));

  let totalSlots = 0;
  let blockedSlots = 0;

  for (const day of parseMeetingDays(days)) {
    for (let slot = startSlot; slot < endSlot; slot++) {
      totalSlots++;
      if (timeSlots[day][slot]) {
        blockedSlots++;
      }
    }
  }

  return (blockedSlots / totalSlots) * 100;
};
