import { resolveSectionIds } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getBaseComponentId } from "./componentIDUtils";
import { filterPinned } from "./filterUtils";
import { blockedMeetingMinutes, parseMeetingDays } from "./timeUtils";
import { emitTimetableOverridden } from "./UIEventsUtils";

function groupMainSections(sections) {
  const groups = Object.create(null);
  const seen = new Set();
  for (const section of resolveSectionIds(sections)) {
    const { id, type, schedule } = section;
    const { days, time, startDate, endDate, duration } = schedule;
    const key = JSON.stringify([
      id,
      type,
      parseMeetingDays(days),
      time?.replace(/\s/g, ""),
      String(startDate),
      String(endDate),
      duration,
    ]);
    if (seen.has(key)) continue;
    seen.add(key);
    const groupId = getBaseComponentId(id);
    (groups[groupId] ??= []).push(section);
  }
  return Object.values(groups);
}

function blockedFraction(components, timeSlots) {
  let total = 0;
  let blocked = 0;
  for (const { schedule } of components) {
    const minutes = blockedMeetingMinutes(schedule, timeSlots);
    total += minutes.total;
    blocked += minutes.blocked;
  }
  return total === 0 ? 0 : blocked / total;
}

function preferredOptions(options) {
  const available = options.filter(({ cost }) => cost === 0);
  if (available.length) return { cost: 0, options: available };
  const best = options.reduce((first, next) =>
    next.cost < first.cost ? next : first,
  );
  return { cost: best.cost, options: [best] };
}

function linkCode(component) {
  const id = getBaseComponentId(component.id);
  return id.charAt(Math.min(3, id.length - 1));
}

function matchesSecondary(main, secondary, soleMain) {
  if (secondary.schedule.duration !== main.schedule.duration) return false;

  const secondaryType = secondary.secondaryType ?? main.secondaryType;
  if (secondaryType === "C") return true;
  if (secondaryType === "E" && main.courseSection && secondary.courseSection) {
    return main.courseSection === secondary.courseSection;
  }

  // Previously imported timetables only have the component IDs.
  return soleMain || linkCode(secondary) === linkCode(main);
}

export const generateSingleCourseCombinations = (
  course,
  timeSlots,
  {
    pinnedComponents = getPinnedComponents(),
    emitOverride = true,
    markPinned = true,
  } = {},
) => {
  const { courseCode, courseName } = course;
  const pins = pinnedComponents
    .map((pin) => pin.split(" "))
    .filter(([code]) => code === courseCode);
  const duration = pins.find(([, type]) => type === "DURATION")?.[2];
  const inDuration = (section) =>
    !duration || section.schedule.duration === duration;
  const filterPins = (sections, type) =>
    new Set(
      filterPinned(sections, courseCode, type, pinnedComponents, markPinned),
    );

  const mainGroups = groupMainSections(course.sections.filter(inDuration));
  const allowedMain = filterPins(mainGroups.flat(), "MAIN");
  // Pins and time blocks can narrow the choices without changing which
  // secondary sections the catalog links to a lecture.
  const mainCounts = new Map();
  for (const [main] of mainGroups) {
    const { duration } = main.schedule;
    mainCounts.set(duration, (mainCounts.get(duration) ?? 0) + 1);
  }

  const secondaryGroups = [
    ["LAB", course.labs],
    ["TUT", course.tutorials],
    ["SEM", course.seminars],
  ].map(([type, sections]) => {
    const options = sections.filter(inDuration);
    const allowed = filterPins(options, type);
    return {
      requiredByPin: pins.some(([, pinType]) => pinType === type),
      options: options.map((component) => ({
        component,
        allowed: allowed.has(component),
        cost: blockedFraction([component], timeSlots),
      })),
    };
  });

  const families = [];
  for (const mainComponents of mainGroups) {
    const [main] = mainComponents;
    if (!allowedMain.has(main)) continue;
    const { duration } = main.schedule;
    const soleMain =
      mainCounts.get(duration) === 1 && getBaseComponentId(main.id) !== "0";
    let cost = blockedFraction(mainComponents, timeSlots);
    const choices = [];
    for (const group of secondaryGroups) {
      const linked = group.options.filter(({ component }) =>
        matchesSecondary(main, component, soleMain),
      );
      if (!linked.length && !group.requiredByPin) {
        choices.push([null]);
        continue;
      }
      const allowed = linked.filter((option) => option.allowed);
      if (!allowed.length) break;
      const preferred = preferredOptions(allowed);
      cost += preferred.cost;
      choices.push(preferred.options.map(({ component }) => component));
    }
    if (choices.length === secondaryGroups.length) {
      families.push({ mainComponents, choices, cost });
    }
  }

  if (!families.length) return [];
  // Override blocks only when every complete, pinned choice uses blocked time.
  const selected = preferredOptions(families);
  if (selected.cost > 0 && emitOverride) emitTimetableOverridden();
  const combinations = [];
  for (const {
    mainComponents,
    choices: [labs, tutorials, seminars],
  } of selected.options) {
    for (const seminar of seminars) {
      for (const tutorial of tutorials) {
        for (const lab of labs) {
          const combination = {
            courseCode,
            mainComponents,
            secondaryComponents: { lab, tutorial, seminar },
          };
          if (courseName) combination.courseName = courseName;
          combinations.push(combination);
        }
      }
    }
  }
  return combinations;
};
