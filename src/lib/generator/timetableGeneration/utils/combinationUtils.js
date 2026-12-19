import {
  filterComponentsAgainstTimeSlots,
  filterPinned,
  filterByDuration,
} from "./filterUtils";
import { getBaseComponentId } from "./componentIDUtils";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";

function* linkedOptions(labs, tutorials, seminars) {
  for (const seminar of seminars) {
    for (const tutorial of tutorials) {
      for (const lab of labs) yield [lab, tutorial, seminar];
    }
  }
}

export const generateSingleCourseCombinations = (
  course,
  timeSlots,
  {
    pinnedComponents = getPinnedComponents(),
    emitOverride = true,
    markPinned = true,
    combineSecondaries = linkedOptions,
  } = {},
) => {
  const durationFilter = pinnedComponents.find((p) => {
    const [pinnedCourse, type] = p.split(" ");
    return pinnedCourse === course.courseCode && type === "DURATION";
  });

  let validMainComponents = course.sections;
  if (durationFilter) {
    const duration = durationFilter.split(" ")[2];
    validMainComponents = filterByDuration(validMainComponents, duration);
  }

  const { availableGroups: mainAvailable } = filterComponentsAgainstTimeSlots(
    validMainComponents,
    timeSlots,
    { emitOverride },
  );

  validMainComponents = filterPinned(
    mainAvailable,
    course.courseCode,
    "MAIN",
    pinnedComponents,
    markPinned,
  );

  if (validMainComponents.length === 0) {
    return [];
  }

  const groupedMainComponents = Object.values(
    validMainComponents.reduce((acc, component) => {
      const groupId = getBaseComponentId(component.id);
      if (!acc[groupId]) acc[groupId] = [];
      acc[groupId].push(component);
      return acc;
    }, {}),
  );

  const processSecondary = (type, items) => {
    const { availableGroups } = filterComponentsAgainstTimeSlots(
      items,
      timeSlots,
      { emitOverride },
    );

    const filtered = filterPinned(
      availableGroups,
      course.courseCode,
      type,
      pinnedComponents,
      markPinned,
    );
    return filtered;
  };

  const labs = durationFilter
    ? filterByDuration(course.labs, durationFilter.split(" ")[2])
    : course.labs;
  const tutorials = durationFilter
    ? filterByDuration(course.tutorials, durationFilter.split(" ")[2])
    : course.tutorials;
  const seminars = durationFilter
    ? filterByDuration(course.seminars, durationFilter.split(" ")[2])
    : course.seminars;

  const validLabs = processSecondary("LAB", labs);
  const validTutorials = processSecondary("TUT", tutorials);
  const validSeminars = processSecondary("SEM", seminars);

  const singleCourseCombinations = [];

  groupedMainComponents.forEach((mainComponentGroup) => {
    const mainComponentDuration = mainComponentGroup[0].schedule.duration;
    const isOnlyMainSection = validMainComponents.length === 1;

    const getMatchingCharIndex = (componentId) =>
      Math.min(3, componentId.length - 1);
    const mainBaseId = getBaseComponentId(mainComponentGroup[0].id);

    const matchSecondary = (secondaries) =>
      secondaries.filter((comp) => {
        const compBase = getBaseComponentId(comp.id);
        return (
          comp.schedule.duration === mainComponentDuration &&
          ((isOnlyMainSection && mainBaseId !== "0") ||
            compBase.charAt(getMatchingCharIndex(compBase)) ===
              mainBaseId.charAt(getMatchingCharIndex(mainBaseId)))
        );
      });

    const validLabsForMainComponent = matchSecondary(validLabs);
    const validTutorialsForMainComponent = matchSecondary(validTutorials);
    const validSeminarsForMainComponent = matchSecondary(validSeminars);

    const pinnedLab = pinnedComponents.find(
      (p) =>
        p.includes("LAB") &&
        !p.includes("LABR") &&
        p.split(" ")[0] === course.courseCode,
    );
    const pinnedTut = pinnedComponents.find(
      (p) => p.includes("TUT") && p.split(" ")[0] === course.courseCode,
    );
    const pinnedSem = pinnedComponents.find(
      (p) => p.includes("SEM") && p.split(" ")[0] === course.courseCode,
    );

    const isLabValid =
      !pinnedLab ||
      validLabsForMainComponent.some(
        (lab) => getBaseComponentId(lab.id) === pinnedLab.split(" ")[2],
      );
    const isTutValid =
      !pinnedTut ||
      validTutorialsForMainComponent.some(
        (tut) => getBaseComponentId(tut.id) === pinnedTut.split(" ")[2],
      );
    const isSemValid =
      !pinnedSem ||
      validSeminarsForMainComponent.some(
        (sem) => getBaseComponentId(sem.id) === pinnedSem.split(" ")[2],
      );

    if (!isLabValid || !isTutValid || !isSemValid) {
      return;
    }

    const labOptions = validLabsForMainComponent.length
      ? validLabsForMainComponent
      : [null];
    const tutorialOptions = validTutorialsForMainComponent.length
      ? validTutorialsForMainComponent
      : [null];
    const seminarOptions = validSeminarsForMainComponent.length
      ? validSeminarsForMainComponent
      : [null];

    for (const [lab, tutorial, seminar] of combineSecondaries(
      labOptions,
      tutorialOptions,
      seminarOptions,
    )) {
      const courseCombination = {
        courseCode: course.courseCode,
        mainComponents: mainComponentGroup,
        secondaryComponents: { lab, tutorial, seminar },
      };
      if (course.courseName) {
        courseCombination.courseName = course.courseName;
      }
      singleCourseCombinations.push(courseCombination);
    }
  });

  return singleCourseCombinations;
};
