/* @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getDataFreshness } from "@/lib/generator/fetchData";
import FooterComponent from "@/components/sitewide/FooterComponent";
import TimetableFreshness from "../TimetableFreshness";

vi.mock("@/lib/generator/fetchData", () => ({ getDataFreshness: vi.fn() }));

const refreshedAt = "2026-12-02T01:00:00.000Z";

function plannerFooter(timetableType, term) {
  return (
    <FooterComponent>
      <TimetableFreshness timetableType={timetableType} term={term} />
    </FooterComponent>
  );
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows the Toronto date and discards an outstanding request when the selection changes", async () => {
  let resolveSummer;
  getDataFreshness
    .mockResolvedValueOnce({ refreshedAt })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSummer = resolve;
        }),
    )
    .mockResolvedValueOnce({ refreshedAt: null });

  const { rerender } = render(plannerFooter("UG", "FW"));
  const date = await screen.findByText("Dec 1, 2026");
  expect(date.getAttribute("datetime")).toBe(refreshedAt);
  expect(date.closest("p").nextElementSibling).toBe(
    screen.getByRole("link", { name: "View on GitHub" }),
  );
  expect(getDataFreshness).toHaveBeenLastCalledWith(
    "UG",
    "FW",
    expect.any(AbortSignal),
  );

  rerender(plannerFooter("UG", "SU"));
  expect(screen.queryByText("Dec 1, 2026")).toBeNull();
  expect(getDataFreshness).toHaveBeenLastCalledWith(
    "UG",
    "SU",
    expect.any(AbortSignal),
  );
  const summerSignal = getDataFreshness.mock.lastCall[2];

  rerender(plannerFooter("GR", "SU"));
  expect(getDataFreshness).toHaveBeenLastCalledWith(
    "GR",
    "SU",
    expect.any(AbortSignal),
  );
  expect(summerSignal.aborted).toBe(true);
  await act(async () => resolveSummer({ refreshedAt }));
  expect(
    await screen.findByText("Timetable refresh date unavailable"),
  ).toBeTruthy();
  expect(screen.queryByText("Dec 1, 2026")).toBeNull();
});

it.each([
  ["an older API", () => Promise.reject(new Error("404"))],
  [
    "a response without metadata",
    () => Promise.resolve({ dataAge: "9/13/2024, 10:27:00 AM" }),
  ],
  ["an invalid timestamp", () => Promise.resolve({ refreshedAt: "3" })],
])("shows the unavailable status with %s", async (_description, response) => {
  getDataFreshness.mockImplementationOnce(response);
  render(plannerFooter("UG", "FW"));
  expect(
    await screen.findByText("Timetable refresh date unavailable"),
  ).toBeTruthy();
});
