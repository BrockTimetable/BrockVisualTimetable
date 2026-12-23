let courseData = {};

/*
Note: In cases where we have multiple main course components, (such as two LECs)
the additional components by default have a section ID of "0". In order to associate
the two components together the "0" id is replaced with the primary main course component ID.
*/
export const resolveSectionIds = (sections) =>
  sections.map((section) => {
    if (section.id === "0") {
      const matchingSection = sections.find(
        (s) =>
          s.id !== "0" &&
          s.schedule.duration === section.schedule.duration &&
          (s.courseSection ?? s.sectionNumber) ===
            (section.courseSection ?? section.sectionNumber),
      );
      if (matchingSection) {
        return { ...section, id: matchingSection.id };
      }
    }
    return section;
  });

const initializeCourseData = (courseCode) => {
  if (!courseData[courseCode]) {
    courseData[courseCode] = {
      sections: [],
      labs: [],
      tutorials: [],
      seminars: [],
    };
  }
};

export const storeCourseData = (course) => {
  const { courseCode, courseName, sections, labs, tutorials, seminars } =
    course;

  initializeCourseData(courseCode);

  courseData[courseCode].courseCode = courseCode;
  courseData[courseCode].courseName = courseName || "";
  courseData[courseCode].sections.push(...sections);
  courseData[courseCode].sections = resolveSectionIds(
    courseData[courseCode].sections,
  );
  courseData[courseCode].labs.push(...labs);
  courseData[courseCode].tutorials.push(...tutorials);
  courseData[courseCode].seminars.push(...seminars);
};

export const getCourseData = () => courseData;

export const removeCourseData = (courseCode) => {
  const sanitizedCourseCode = courseCode.replace(" ", "");
  delete courseData[sanitizedCourseCode];
};

export const clearAllCourseData = () => {
  courseData = {};
};
