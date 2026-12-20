import sectionRows from "./fixtures/brock-fall-winter-2026.csv?raw";

const programs = [
  {
    id: "computer-science",
    name: "Computer Science (BSc)",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10355",
    fall: ["COSC1P02", "COSC1P71", "MATH1P66", "CLAS1P91", "SOCI1P90"],
    winter: ["COSC1P03", "MATH1P67", "CLAS1P92", "SOCI1P91", "ASTR1P02"],
  },
  {
    id: "business-administration",
    name: "Business Administration (BBA)",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10189",
    fall: ["ACTG1P91", "ECON1P91", "ITIS1P97", "MGMT1P93", "CLAS1P91"],
    winter: ["ECON1P92", "MGMT1P96", "MATH1P60", "STAT1P98", "CLAS1P92"],
  },
  {
    id: "kinesiology",
    name: "Kinesiology (BKin)",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10124",
    fall: ["KINE1P88", "KINE2P41", "BIOL1P93", "CLAS1P91", "ASTR1P01"],
    winter: ["KINE1P90", "KINE2P08", "PHYS1P90", "CLAS1P92", "ASTR1P02"],
  },
  {
    id: "psychology",
    name: "Psychology (BA), Comprehensive Stream",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10175",
    fall: ["PSYC1F90", "CLAS1P95", "ASTR1P01", "ECON1P91", "MATH1P97"],
    winter: ["PSYC1F90", "CLAS1P97", "ASTR1P02", "ECON1P92", "APCO1P01"],
  },
  {
    id: "biological-sciences",
    name: "Biological Sciences (BSc)",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10331",
    fall: ["BIOL1P91", "CHEM1P91", "BIOL1P96", "MATH1P97", "APCO1P00"],
    winter: ["BIOL1P92", "CHEM1P92", "APCO1P01", "SOCI1P91", "CLAS1P92"],
  },
  {
    id: "nursing",
    name: "Nursing (BScN)",
    calendar:
      "https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10130",
    fall: ["NUSC1P01", "NUSC1P03", "BIOL1P93", "KINE1P99", "PSYC1F90"],
    winter: ["NUSC1P02", "NUSC1P04", "BIOL1P94", "KINE2P09", "PSYC1F90"],
  },
];

const coursesByDuration = new Map();
for (const line of sectionRows.trim().split(/\r?\n/).slice(1)) {
  // The snapshot contains only simple, comma-free schedule fields from the course feed.
  const [
    code,
    duration,
    group,
    id,
    type,
    sectionNumber,
    days,
    time,
    startDate,
    endDate,
  ] = line.split(",");
  const key = `${code}:${duration}`;
  if (!coursesByDuration.has(key)) {
    coursesByDuration.set(key, {
      courseCode: code,
      sections: [],
      labs: [],
      tutorials: [],
      seminars: [],
    });
  }
  coursesByDuration.get(key)[group].push({
    id,
    type,
    sectionNumber,
    schedule: { duration, days, time, startDate, endDate },
  });
}

function publishedCourse(code, duration) {
  const key = `${code}:${duration}`;
  const course = coursesByDuration.get(key);
  if (!course?.sections.length) {
    throw new Error(`Missing Brock section fixture for ${key}`);
  }
  return course;
}

const termWorkloads = programs.flatMap((program) =>
  [
    { term: "fall", year: 2026, duration: "2" },
    { term: "winter", year: 2027, duration: "3" },
  ].map(({ term, year, duration }) => ({
    id: `brock-${program.id}-${term}-${year}`,
    description: `${program.name}, year 1, ${term} ${year}`,
    calendar: program.calendar,
    courses: program[term].map((code) =>
      // Foundations of Psychology spans both terms.
      publishedCourse(code, code === "PSYC1F90" ? "1" : duration),
    ),
  })),
);

const biologyFall = termWorkloads.find(
  ({ id }) => id === "brock-biological-sciences-fall-2026",
);

export const brockProgramWorkloads = [
  ...termWorkloads,
  {
    ...biologyFall,
    id: "brock-biological-sciences-fall-2026-physics-clash",
    description:
      "Biological Sciences with a published conflict between BIOL 1P96 and PHYS 1P91",
    courses: [
      ...biologyFall.courses.slice(0, -1),
      publishedCourse("PHYS1P91", "2"),
    ],
    expectedConflict: ["BIOL1P96", "PHYS1P91"],
  },
];
