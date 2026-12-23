import { useState, useMemo, useEffect } from "react";
import { visibleTimetables } from "@/lib/generator/timetableGeneration/timetableWorkerClient";
import { getVisibleTimetables } from "../utils/calendarViewUtils";

export function useVisibleTimetables(timetables, range) {
  const immediate = useMemo(() => {
    if (!range || timetables.length === 0) return timetables;
    return Array.isArray(timetables)
      ? getVisibleTimetables(timetables, range)
      : null;
  }, [timetables, range]);
  const [view, setView] = useState(null);
  useEffect(() => {
    if (immediate) return;
    let cancelled = false;
    visibleTimetables(timetables, range).then(
      (results) => {
        if (!cancelled) setView({ timetables, range, results });
      },
      (error) => {
        if (!cancelled) {
          console.error(
            "Could not filter timetables to the calendar view:",
            error,
          );
          setView({ timetables, range, results: timetables });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [immediate, timetables, range]);

  const results =
    immediate ||
    (view?.timetables === timetables && view.range === range
      ? view.results
      : null);
  return { results: results ?? timetables, pending: !results };
}
