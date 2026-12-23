import { describe, expect, it } from "vitest";
import { getTimeSlots } from "@/lib/generator/timeSlots";
import { course, section } from "../__eval__/catalogs";
import { resolveLegacyLinkSelection } from "../legacyLinkSelection";
import { componentsConflict } from "../utils/validateUtils";
import { generatePacked } from "../workerOperations";

const unixSeconds = (date) => String(Date.parse(date) / 1000);
const dates = (start, end) => ({
  startDate: unixSeconds(start),
  endDate: unixSeconds(end),
});
const firstWindow = dates("2026-09-07T00:00-04:00", "2026-09-11T00:00-04:00");
const secondWindow = dates("2026-09-11T00:00-04:00", "2026-09-18T00:00-04:00");

function input(secondSections, window = firstWindow) {
  return {
    courses: [
      course("FIRST", [section("1001", window)]),
      course("SECOND", secondSections),
    ],
    timeSlots: getTimeSlots(),
    pins: [],
    sort: "default",
  };
}

describe("clashes on recurring meeting dates", () => {
  it.each([
    ["Friday-only intersection", firstWindow, false],
    [
      "Monday at the inclusive end",
      dates("2026-09-07T00:00-04:00", "2026-09-14T00:00-04:00"),
      true,
    ],
  ])("generates or flags the packed timetable for a %s", (_, window, clash) => {
    const payload = input([section("2001", secondWindow)], window);
    const { validCount, conflictInfo, data } = generatePacked(payload);

    expect({
      validCount,
      returned: data.length,
      conflictPairs: conflictInfo?.pairs.length ?? 0,
    }).toEqual({
      validCount: clash ? 0 : 1,
      returned: 1,
      conflictPairs: clash ? 1 : 0,
    });
  });

  it.each([
    ["spring forward", "2026-03-07T00:00-05:00", "2026-03-09T00:00-04:00"],
    ["fall back", "2026-10-31T00:00-04:00", "2026-11-02T00:00-05:00"],
  ])("finds the last weekday across %s in Toronto", (_, start, end) => {
    const meeting = {
      ...dates(start, end),
      days: ["M", "T"],
      startMinute: 480,
      endMinute: 510,
    };
    expect(componentsConflict(meeting, { ...meeting, days: ["M"] })).toBe(true);
    expect(componentsConflict(meeting, { ...meeting, days: ["T"] })).toBe(
      false,
    );
  });

  it("uses the Toronto weekday when the UTC date is already the next day", () => {
    const friday = "2026-09-12T01:00Z";
    const meeting = {
      ...dates(friday, friday),
      days: ["F", "S"],
      startMinute: 480,
      endMinute: 510,
    };
    expect(componentsConflict(meeting, { ...meeting, days: ["F"] })).toBe(true);
    expect(componentsConflict(meeting, { ...meeting, days: ["S"] })).toBe(
      false,
    );
  });

  it("keeps the deployed first result for a positional shared link", () => {
    const payload = input([
      section("2001", secondWindow),
      section("2002", { ...secondWindow, days: "F" }),
    ]);
    expect(
      resolveLegacyLinkSelection({ ...payload, range: null, index: 0 }),
    ).toBe('["FIRST:1001:::","SECOND:2002:::"]');
  });

  it("keeps the deployed fallback order for a positional shared link", () => {
    const payload = input([
      section("2001", secondWindow),
      section("2002", firstWindow),
    ]);
    expect(
      resolveLegacyLinkSelection({ ...payload, range: null, index: 0 }),
    ).toBe('["FIRST:1001:::","SECOND:2001:::"]');
  });
});
