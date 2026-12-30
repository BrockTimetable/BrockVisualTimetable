import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { getDataFreshness } from "@/lib/generator/fetchData";

const refreshDateFormat = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "medium",
  timeZone: "America/Toronto",
});

export default function TimetableFreshness({ timetableType, term }) {
  if (
    !term ||
    term === "NOVALUE" ||
    !timetableType ||
    timetableType === "NOVALUE"
  ) {
    return null;
  }

  return (
    <RefreshStatus
      key={`${timetableType}:${term}`}
      timetableType={timetableType}
      term={term}
    />
  );
}

function RefreshStatus({ timetableType, term }) {
  const [refreshedAt, setRefreshedAt] = useState(undefined);

  useEffect(() => {
    const request = new AbortController();
    getDataFreshness(timetableType, term, request.signal).then(
      (data) => {
        if (request.signal.aborted) return;
        const timestamp = data?.refreshedAt;
        const date = typeof timestamp === "string" ? new Date(timestamp) : null;
        setRefreshedAt(
          date &&
            Number.isFinite(date.getTime()) &&
            date.toISOString() === timestamp
            ? timestamp
            : null,
        );
      },
      () => {
        // Freshness is optional when the API is older or temporarily unreachable.
        if (!request.signal.aborted) setRefreshedAt(null);
      },
    );
    return () => request.abort();
  }, [timetableType, term]);

  return (
    <p className="text-xs text-muted-foreground" aria-live="polite">
      {refreshedAt === undefined && "Checking timetable refresh date…"}
      {refreshedAt === null && "Timetable refresh date unavailable"}
      {refreshedAt && (
        <>
          Timetable refreshed{" "}
          <time dateTime={refreshedAt}>
            {refreshDateFormat.format(new Date(refreshedAt))}
          </time>
        </>
      )}
    </p>
  );
}

TimetableFreshness.propTypes = {
  timetableType: PropTypes.string.isRequired,
  term: PropTypes.string.isRequired,
};

RefreshStatus.propTypes = TimetableFreshness.propTypes;
