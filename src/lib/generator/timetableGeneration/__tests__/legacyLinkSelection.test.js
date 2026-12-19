import { describe, it, expect } from "vitest";
import { getCourseData } from "@/lib/generator/courseData";
import { getPinnedComponents } from "@/lib/generator/pinnedComponents";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { loadScenario, workloads } from "../__eval__/runScenario";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";

describe("Position-based share links", () => {
  it("preserves the deployed Biology and Chemistry lab sections at result 17", () => {
    const workload = workloads.find(
      ({ id }) => id === "brock-biological-sciences-winter-2027",
    );
    loadScenario(workload);
    const selection = resolveLegacyLinkSelection({
      courses: Object.values(getCourseData()),
      pins: getPinnedComponents(),
      timeSlots: getTimeSlots(),
      sort: "sortByWaitingTime",
      range: { start: new Date(2027, 0, 11), end: new Date(2027, 0, 18) },
      index: 16,
    });
    expect(JSON.parse(selection)).toEqual(
      expect.arrayContaining([
        "BIOL1P92:2856101:2856401::",
        "CHEM1P92:3021101:3021407::",
      ]),
    );
  });
});
