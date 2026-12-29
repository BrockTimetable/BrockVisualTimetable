import ReactGA from "react-ga4";

const GA_MEASUREMENT_ID = "G-M2NP1M6YSK";
const isAnalyticsEnabled = import.meta.env.PROD;

let initialized = false;
let webMcpAvailabilityTracked = false;

const cleanParams = (params) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  );

export const initializeAnalytics = () => {
  if (!isAnalyticsEnabled || initialized) return;

  // Route components send page views. Schedule edits also change the URL, so
  // browser-history page views are disabled in the GA4 web stream.
  ReactGA.initialize(GA_MEASUREMENT_ID, {
    gtagOptions: { send_page_view: false },
  });
  initialized = true;
};

export const trackPageView = ({ page, title }) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event(
    "page_view",
    cleanParams({
      page_name: page,
      page_title: title,
      page_path:
        typeof window === "undefined" ? undefined : window.location.pathname,
      page_location:
        typeof window === "undefined" ? undefined : window.location.href,
    }),
  );
};

export const trackCourseAddResult = ({
  result,
  failureReason,
  subjectCode,
  courseLevel,
  duration,
  term,
  timetableType,
  courseCount,
}) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event(
    "course_add_result",
    cleanParams({
      result,
      failure_reason: failureReason,
      subject_code: subjectCode,
      course_level: courseLevel,
      duration,
      term,
      timetable_type: timetableType,
      course_count: courseCount,
    }),
  );
};

export const trackScheduleGenerated = ({
  trigger,
  term,
  timetableType,
  courseCount,
  resultCount,
  sortOption,
}) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event(
    "schedule_generated",
    cleanParams({
      trigger,
      term,
      timetable_type: timetableType,
      course_count: courseCount,
      result_count: resultCount,
      sort_option: sortOption,
      has_results: resultCount > 0 ? "true" : "false",
    }),
  );
};

export const trackCalendarExportCompleted = ({
  courseCount,
  durationCount,
}) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event(
    "calendar_export_completed",
    cleanParams({
      course_count: courseCount,
      duration_count: durationCount,
      export_path: "ics_download",
    }),
  );
};

export const trackWebMcpAvailable = () => {
  if (!isAnalyticsEnabled || webMcpAvailabilityTracked) return;

  initializeAnalytics();
  webMcpAvailabilityTracked = true;
  ReactGA.event("webmcp_available");
};

export const trackWebMcpToolCompleted = ({
  toolName,
  durationMs,
  resultCount,
}) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event(
    "webmcp_tool_completed",
    cleanParams({
      tool_name: toolName,
      duration_ms: durationMs,
      result_count: resultCount,
    }),
  );
};

export const trackWebMcpToolFailed = ({ toolName, durationMs }) => {
  if (!isAnalyticsEnabled) return;

  initializeAnalytics();
  ReactGA.event("webmcp_tool_failed", {
    tool_name: toolName,
    duration_ms: durationMs,
  });
};
