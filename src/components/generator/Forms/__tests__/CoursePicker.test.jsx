/* @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import InputFormTop from "../InputFormTopComponent";
import { getNameList } from "@/lib/generator/fetchData";

const enqueueSnackbar = vi.hoisted(() => vi.fn());
vi.mock("notistack", () => ({ useSnackbar: () => ({ enqueueSnackbar }) }));
vi.mock("@/lib/generator/fetchData", () => ({
  getCourse: vi.fn(),
  getNameList: vi.fn(),
}));

const summerCourse = "BIOL 1P91 D3";
const fallCourse = "COSC 1P02 D2";

function form(term = "FW", timetableType = "UG") {
  const noop = () => {};
  return (
    <InputFormTop
      term={term}
      timetableType={timetableType}
      setTerm={noop}
      setTimetableType={noop}
      addedCourses={[]}
      setAddedCourses={noop}
      setDurations={noop}
      setSelectedDuration={noop}
      setSortOption={noop}
      setTimetables={noop}
    />
  );
}

function openSearch() {
  return userEvent.click(
    screen.getByRole("combobox", { name: "Search and add a course" }),
  );
}

describe("course picker requests", () => {
  beforeAll(() => {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    getNameList.mockReset();
    enqueueSnackbar.mockClear();
  });

  afterEach(cleanup);

  it.each([
    ["term", "SU", "UG"],
    ["timetable type", "FW", "GR"],
  ])(
    "keeps the current results after a slow response from the previous %s",
    async (_, term, type) => {
      const previous = Promise.withResolvers();
      const current = Promise.withResolvers();
      getNameList
        .mockReturnValueOnce(previous.promise)
        .mockReturnValueOnce(current.promise);

      const { rerender } = render(form());
      rerender(form(term, type));
      expect(getNameList).toHaveBeenLastCalledWith(type, term);

      await act(async () => current.resolve([summerCourse]));
      await act(async () => previous.resolve([fallCourse]));

      await openSearch();
      expect(screen.queryByText(fallCourse)).toBeNull();
      expect(screen.getByText(summerCourse)).toBeTruthy();
    },
  );

  it("ignores a stale failure while the current term is loading", async () => {
    const previous = Promise.withResolvers();
    const current = Promise.withResolvers();
    getNameList
      .mockReturnValueOnce(previous.promise)
      .mockReturnValueOnce(current.promise);

    const { rerender } = render(form());
    rerender(form("SU"));
    await act(async () => previous.reject(new Error("Old request failed")));

    expect(enqueueSnackbar).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Loading courses…");
    expect(screen.queryByRole("alert")).toBeNull();

    await act(async () => current.resolve([summerCourse]));
    await openSearch();
    expect(screen.getByText(summerCourse)).toBeTruthy();
  });

  it("clears the previous search and distinguishes loading from an empty list", async () => {
    const current = Promise.withResolvers();
    getNameList
      .mockResolvedValueOnce([fallCourse])
      .mockReturnValueOnce(current.promise);

    const { rerender } = render(form());
    await screen.findByRole("combobox", { name: "Search and add a course" });
    await openSearch();
    await userEvent.type(
      screen.getByPlaceholderText("Search by code or course name..."),
      "COSC",
    );
    expect(screen.getByText(fallCourse)).toBeTruthy();

    rerender(form("SU"));
    expect(screen.getByRole("status").textContent).toBe("Loading courses…");
    expect(
      screen.getByRole("button", { name: "Search and add a course" }).disabled,
    ).toBe(true);
    expect(screen.queryByText(fallCourse)).toBeNull();
    expect(
      screen.queryByText("No courses are available for this selection."),
    ).toBeNull();

    await act(async () => current.resolve([]));
    expect(screen.getByRole("status").textContent).toBe(
      "No courses are available for this selection.",
    );

    getNameList.mockResolvedValueOnce([fallCourse]);
    rerender(form());
    await screen.findByRole("combobox", { name: "Search and add a course" });
    await openSearch();
    expect(
      screen.getByPlaceholderText("Search by code or course name...").value,
    ).toBe("");
    expect(screen.getByText(fallCourse)).toBeTruthy();
  });

  it("retries the current selection after a recoverable error", async () => {
    const retry = Promise.withResolvers();
    getNameList
      .mockRejectedValueOnce(new Error("Temporary failure"))
      .mockReturnValueOnce(retry.promise);

    render(form("SU", "GR"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn’t load courses.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(getNameList).toHaveBeenCalledTimes(2);
    expect(getNameList).toHaveBeenLastCalledWith("GR", "SU");
    expect(screen.getByRole("status").textContent).toBe("Loading courses…");
    expect(screen.queryByRole("alert")).toBeNull();

    await act(async () => retry.resolve([summerCourse]));
    await openSearch();
    expect(screen.getByText(summerCourse)).toBeTruthy();
  });
});
