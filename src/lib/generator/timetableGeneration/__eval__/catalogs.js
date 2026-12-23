import biology from "../__tests__/__mocks__/BIOL2P02.json";
import computerScience from "../__tests__/__mocks__/COSC1P02.json";
import computerScienceSeminars from "../__tests__/__mocks__/COSC1P50.json";
import history from "../__tests__/__mocks__/HIST4P29.json";
import { brockProgramWorkloads } from "./brockPrograms";

export function section(
  id,
  {
    days = "M",
    time = "800-830",
    duration = "2",
    startDate = "1756872000",
    endDate = "1764651600",
    type = "LEC",
    sectionNumber = id,
  } = {},
) {
  return {
    id,
    type,
    sectionNumber,
    schedule: { days, time, duration, startDate, endDate },
  };
}

export function course(courseCode, sections, secondary = {}) {
  return {
    courseCode,
    sections,
    labs: [],
    tutorials: [],
    seminars: [],
    ...secondary,
  };
}

function syntheticCourses(days, sectionsPerCourse) {
  return days.map((day, courseIndex) =>
    course(
      `TEST${courseIndex + 1}`,
      Array.from({ length: sectionsPerCourse }, (_, index) => {
        const hour = 8 + ((index + courseIndex) % 8);
        return section(String((courseIndex + 1) * 100 + index), {
          days: day,
          time: `${hour}00-${hour}30`,
        });
      }),
    ),
  );
}

const brockCourses = [
  biology,
  history,
  computerScience,
  computerScienceSeminars,
];
const forcedConflict = [
  course("FIRST", [section("1001")]),
  course("SECOND", [section("2001")]),
  ...syntheticCourses(["T", "W", "R", "F"], 8),
];

const internalClash = [
  course("FIXED", [section("2001", { days: "MT" })]),
  course("CHOICE", [
    section("1001"),
    section("1001", { days: "R", time: "900-1000" }),
    section("1001", { days: "R", time: "930-1030" }),
    section("1002", { days: "T" }),
  ]),
];

// The first lecture clashes with all 16 SECOND sections. Its subtree contains
// 16⁴ schedules, so the former cap stopped before trying FIRST 1002.
const lateSolution = [
  course("FIRST", [section("1001"), section("1002", { days: "U" })]),
  course(
    "SECOND",
    Array.from({ length: 16 }, (_, index) => section(String(2000 + index))),
  ),
  ...syntheticCourses(["T", "W", "R"], 16),
];

export const workloads = [
  {
    id: "friday-only-intersection",
    description: "Two Monday meetings whose dates intersect only on Friday",
    courses: [
      course("FIRST", [
        section("1001", { startDate: "1788753600", endDate: "1789099200" }),
      ]),
      course("SECOND", [
        section("2001", { startDate: "1789099200", endDate: "1789704000" }),
      ]),
    ],
  },
  {
    id: "prefixed-timed-clash",
    description: "SYN and HYF sections with an overlapping Monday meeting",
    courses: [
      course("FIRST", [section("1001", { type: "SYN", time: "SYN 800-830" })]),
      course("SECOND", [section("2001", { type: "HYF", time: "HYF 815-845" })]),
    ],
  },
  {
    id: "brock-four-courses",
    description: "Four Brock courses with lectures, labs, and seminars",
    courses: brockCourses,
  },
  {
    id: "brock-pins-and-blocks",
    description:
      "Brock courses with duration and seminar pins, time blocks, and wait-time ranking",
    courses: brockCourses,
    pins: [
      ...brockCourses.map(({ courseCode }) => `${courseCode} DURATION 2`),
      "COSC1P50 SEM 2422204",
    ],
    blocked: {
      W: [11, 12, 13, 14, 15, 16, 17, 18],
      R: [12, 13, 14, 15, 16, 17, 18, 19],
    },
    sort: "sortByWaitingTime",
  },
  {
    id: "brock-preview",
    description: "Preview adding a pinned Brock course to three loaded courses",
    courses: brockCourses.slice(0, 3),
    preview: {
      courses: [computerScienceSeminars],
      pins: ["COSC1P50 SEM 2422204"],
    },
  },
  {
    id: "cap-many-clashes",
    description: "Six courses compete for the same eight time slots",
    courses: syntheticCourses(Array(6).fill("M"), 8),
  },
  {
    id: "cap-rank-waiting",
    description:
      "262,144 valid schedules ranked by a variable gap between two Monday classes",
    courses: [
      course(
        "MORNING",
        Array.from({ length: 8 }, (_, index) =>
          section(String(1000 + index), {
            time: `${8 + index}00-${8 + index}30`,
          }),
        ),
      ),
      course("EVENING", [section("2000", { time: "1800-1830" })]),
      ...syntheticCourses(["T", "W", "R", "F", "S"], 8),
    ],
    sort: "sortByWaitingTime",
  },
  {
    id: "cap-rank-days",
    description: "262,144 valid schedules ranked by class days",
    courses: ["M", "T", "W", "R", "F", "S"].map((day, courseIndex) =>
      course(
        `TEST${courseIndex + 1}`,
        Array.from({ length: 8 }, (_, index) =>
          section(String((courseIndex + 1) * 100 + index), {
            days: index % 2 ? `${day} U` : day,
            // Sunday meetings are staggered so every section combination is valid.
            time: `${8 + courseIndex}00-${8 + courseIndex}30`,
          }),
        ),
      ),
    ),
    sort: "minimizeClassDays",
  },
  {
    id: "conflict-fallback",
    description:
      "4,096 candidates with an unavoidable clash and tied fallback schedules",
    courses: forcedConflict,
  },
  {
    id: "fallback-internal-clash",
    description:
      "Only one of two cross-course fallback ties is internally compatible",
    courses: internalClash,
  },
  {
    id: "fallback-only-internal-clash",
    description:
      "Pinning the internally conflicting section leaves no usable schedule",
    courses: internalClash,
    pins: ["CHOICE MAIN 1001"],
  },
  {
    id: "solution-after-cap",
    description:
      "65,536 valid schedules beyond the former 50,000-candidate search cap",
    courses: lateSolution,
    knownSolution: ["1002", "2000", "100", "200", "300"],
  },
  {
    id: "minute-precision",
    description: "An off-grid end time overlaps one option and abuts another",
    courses: [
      course("FIRST", [section("1001", { time: "900-945" })]),
      course("SECOND", [
        section("2001", { time: "930-1000" }),
        section("2002", { time: "945-1000" }),
      ]),
    ],
  },
  ...brockProgramWorkloads,
];
