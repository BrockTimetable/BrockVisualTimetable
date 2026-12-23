import { resolveSectionIds } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getBaseComponentId } from "./componentIDUtils";
import { filterPinned } from "./filterUtils";
import { blockedMeetingMinutes, parseMeetingDays } from "./timeUtils";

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

export function combinationBlockCost(combination, timeSlots) {
  const { mainComponents, secondaryComponents } = combination;
  let cost = blockedFraction(mainComponents, timeSlots);
  for (const component of Object.values(secondaryComponents)) {
    if (component) cost += blockedFraction([component], timeSlots);
  }
  return cost;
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
  { pinnedComponents = getPinnedComponents(), markPinned = true } = {},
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
  // Pins can narrow the choices without changing which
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
    const components = sections.filter(inDuration);
    return {
      requiredByPin: pins.some(([, pinType]) => pinType === type),
      components,
      allowed: filterPins(components, type),
    };
  });

  const combinations = [];
  for (const mainComponents of mainGroups) {
    const [main] = mainComponents;
    if (!allowedMain.has(main)) continue;
    const { duration } = main.schedule;
    const soleMain =
      mainCounts.get(duration) === 1 && getBaseComponentId(main.id) !== "0";
    const choices = [];
    for (const group of secondaryGroups) {
      const linked = group.components.filter((component) =>
        matchesSecondary(main, component, soleMain),
      );
      if (!linked.length && !group.requiredByPin) {
        choices.push([null]);
        continue;
      }
      const allowed = linked.filter((component) =>
        group.allowed.has(component),
      );
      if (!allowed.length) break;
      choices.push(allowed);
    }
    if (choices.length !== secondaryGroups.length) continue;
    const [labs, tutorials, seminars] = choices;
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
