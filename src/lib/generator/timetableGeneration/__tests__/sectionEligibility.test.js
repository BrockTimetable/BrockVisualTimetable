import { afterEach, describe, expect, it } from "vitest";
import { getCourseData } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { brockProgramWorkloads } from "../__eval__/brockPrograms";
import { course, section } from "../__eval__/catalogs";
import { loadScenario, runScenario } from "../__eval__/runScenario";
import { timetableAt } from "../packedTimetables";
import { generatePacked } from "../workerOperations";

function publishedCourse(code) {
  return brockProgramWorkloads
    .flatMap(({ courses }) => courses)
    .find(({ courseCode }) => courseCode === code);
}

function runPacked(scenario) {
  loadScenario(scenario);
  const preview = scenario.preview;
  const result = generatePacked({
    courses: [...Object.values(getCourseData()), ...(preview?.courses ?? [])],
    pins: [...getPinnedComponents(), ...(preview?.pins ?? [])],
    timeSlots: getTimeSlots(),
    sort: scenario.sort,
    preview: Boolean(preview),
  });
  return {
    ...result,
    timetables: Array.from({ length: result.data.length }, (_, row) =>
      timetableAt(result.data, row),
    ),
  };
}

function rows({ timetables }) {
  return timetables.map(({ courses }) =>
    courses.map(({ mainComponents, secondaryComponents }) => [
      ...mainComponents.map(({ id, type, schedule }) => [
        id,
        type,
        schedule.time,
      ]),
      ...Object.values(secondaryComponents).map(
        (component) => component?.id ?? null,
      ),
    ]),
  );
}

afterEach(() => loadScenario({}));

describe.each([
  ["synchronous generator", runScenario],
  ["packed worker generator", runPacked],
])("%s", (_, run) => {
  const itis = publishedCourse("ITIS1P97");

  it("keeps lab links when a lecture is pinned", () => {
    const result = run({
      courses: [itis],
      pins: ["ITIS1P97 MAIN 4412105"],
    });

    expect(rows(result)).toEqual([
      [[["4412105", "LEC", "1600-1800"], "4412402", null, null]],
    ]);
  });

  it("skips the ITIS lecture when its only lab is blocked and other lectures fit", () => {
    const result = run({
      courses: [itis],
      blocked: { F: [12, 13] },
    });

    expect(result.timetables.length).toBeGreaterThan(0);
    for (const {
      courses: [option],
    } of result.timetables) {
      expect(option.mainComponents[0].id).not.toBe("4412105");
      expect(option.secondaryComponents.lab).not.toBeNull();
    }
    expect(result.signals?.overridden ?? result.overridden).toBe(false);
  });

  it("keeps the blocked lab and reports the override when its lecture is pinned", () => {
    const result = run({
      courses: [itis],
      pins: ["ITIS1P97 MAIN 4412105"],
      blocked: { F: [12, 13] },
    });

    expect(rows(result)).toEqual([
      [[["4412105", "LEC", "1600-1800"], "4412402", null, null]],
    ]);
    expect(result.signals?.overridden ?? result.overridden).toBe(true);
  });

  it("deduplicates BIOL 3P03 meetings after resolving placeholder IDs", () => {
    const lecture = section("3802101", {
      sectionNumber: "1",
      days: "R",
      time: "900 -1000",
    });
    const second = section("3802101", {
      type: "LEC2",
      sectionNumber: "1",
      days: "W",
      time: "1300-1400",
    });
    const biol = course(
      "BIOL3P03",
      [{ ...lecture, id: "0" }, lecture, { ...second, id: "0" }, second],
      {
        labs: [
          section("3801401", { type: "LAB", days: "W", time: "1400-1700" }),
        ],
      },
    );

    expect(rows(run({ courses: [biol] }))).toEqual([
      [
        [
          ["3802101", "LEC", "900 -1000"],
          ["3802101", "LEC2", "1300-1400"],
          "3801401",
          null,
          null,
        ],
      ],
    ]);
  });

  it("previews the same BIOL 1P91 sections as the generator without changing the source rows", () => {
    const biol = publishedCourse("BIOL1P91");
    const input = structuredClone(biol);
    const generated = run({ courses: [biol] });
    const preview = run({ preview: { courses: [biol] } });

    expect(preview.timetables).toHaveLength(64);
    expect(rows(preview)).toEqual(rows(generated));
    for (const {
      courses: [option],
    } of preview.timetables) {
      expect(option.mainComponents.map(({ type }) => type)).toEqual([
        "LEC",
        "LEC2",
      ]);
    }
    expect(biol).toEqual(input);
  });

  it("rejects a minute-level overlap but accepts a lecture at the exact end time", () => {
    const result = run({
      courses: [
        course("FIRST", [section("1001", { time: "900-945" })]),
        course("SECOND", [
          section("2001", { time: "930-1000" }),
          section("2002", { time: "945-1000" }),
        ]),
      ],
    });
    expect(rows(result)).toEqual([
      [
        [["1001", "LEC", "900-945"], null, null, null],
        [["2002", "LEC", "945-1000"], null, null, null],
      ],
    ]);
  });

  it("blocks a meeting that overlaps part of a half-hour block", () => {
    const result = run({
      courses: [
        course("FIRST", [
          section("1001", { time: "900-945" }),
          section("1002", { time: "845-930" }),
        ]),
      ],
      blocked: { M: [3] },
    });
    expect(rows(result)).toEqual([
      [[["1002", "LEC", "845-930"], null, null, null]],
    ]);
  });
});

it("ranks packed results with minute gaps in stable order", () => {
  const extras = (day) =>
    Array.from({ length: 8 }, (_, i) =>
      section(String(3000 + i), { days: day }),
    );
  const scenario = {
    courses: [
      course("FIRST", [section("1001", { time: "900-945" })]),
      course("SECOND", [
        section("2001", { time: "1015-1100" }),
        section("2002", { time: "1000-1100" }),
        section("2003", { time: "945-1100" }),
      ]),
      course("THIRD", extras("T")),
      course("FOURTH", extras("W")),
    ],
    sort: "sortByWaitingTime",
  };
  const generated = runScenario(scenario);
  const packed = runPacked(scenario);
  expect(packed.validCount).toBe(192);
  expect(
    [0, 64, 128].map(
      (row) => packed.timetables[row].courses[1].mainComponents[0].id,
    ),
  ).toEqual(["2003", "2002", "2001"]);
  expect(rows(packed)).toEqual(rows(generated));
});
