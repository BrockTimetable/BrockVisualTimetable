import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useContext,
} from "react";
import { useSnackbar } from "notistack";
import { Check } from "lucide-react";
import {
  NavbarComponent,
  CalendarComponent,
  InputFormBottomComponent,
  InputFormTopComponent,
} from "@/components/generator";
import { CourseDetailsProvider } from "@/lib/contexts/generator/CourseDetailsContext";
import {
  CourseColorsProvider,
  CourseColorsContext,
} from "@/lib/contexts/generator/CourseColorsContext";
import { defaultColorForIndex } from "@/lib/contexts/generator/courseColorPalette";
import ConflictDialog from "@/components/generator/Dialogs/ConflictDialog";
import MultiLineSnackbar from "@/components/sitewide/MultiLineSnackbar";
import { trackPageView } from "@/lib/metrics";
import {
  storeCourseData,
  getCourseData,
  clearAllCourseData,
} from "@/lib/generator/courseData";
import {
  clearAllPins,
  addPinnedComponent,
  getPinnedComponents,
} from "@/lib/generator/pinnedComponents";
import {
  addTimeBlockEvent,
  getTimeBlockEvents,
  clearAllTimeBlockEvents,
} from "@/lib/generator/createCalendarEvents";
import {
  setBlockedTimeSlots,
  reinitializeTimeSlots,
} from "@/lib/generator/timeSlots";
import { getCourse } from "@/lib/generator/fetchData";
import {
  cancelTimetableGeneration,
  requestLegacySelection,
  requestTimetables,
  restoreTimetableSelection,
} from "@/lib/generator/timetableGeneration/timetableWorkerClient";
import { getDurationViewRange } from "@/components/generator/Calendar/utils/calendarViewUtils";
import {
  removeAddedCourse,
  findCourseLabelByCode,
} from "@/lib/generator/courseActions";
import { decodeState } from "@/lib/urlState/urlEncoder";
import {
  syncUrlToState,
  parseCourseLabel,
  buildPinStringsFromIds,
  buildDurationLabel,
} from "@/lib/urlState/urlStateUtils";
import eventBus from "@/lib/eventBus";
import FooterComponent from "@/components/sitewide/FooterComponent";
import TimetableFreshness from "@/components/generator/TimetableFreshness";
import ShareFeatureBanner from "@/components/sitewide/ShareFeatureBanner";
import { usePageMeta } from "@/lib/usePageMeta";
import { useScheduleWebMcp } from "@/lib/webmcp/useScheduleWebMcp";

const conflictSignature = (info) =>
  info
    ? info.involvedCourses
        .map((c) => c.courseCode)
        .sort()
        .join(",")
    : null;

// A conflict is "acknowledged" (kept hidden) only while it matches the exact
// set of courses the user pinned AND every one of those pins is still in place.
// Unpinning an overlapped component drops a pin, so the dialog reopens.
const isConflictAcknowledged = (acknowledged, info) => {
  if (!acknowledged) return false;
  if (acknowledged.signature !== conflictSignature(info)) return false;
  if (!acknowledged.pinTargets || acknowledged.pinTargets.length === 0) {
    return true;
  }
  const pinned = getPinnedComponents();
  return acknowledged.pinTargets.every((pin) => pinned.includes(pin));
};

function GeneratorPageContent() {
  usePageMeta({
    title: "Brock Visual TimeTable",
    description:
      "Generate conflict-free Brock University timetables, compare schedule options, block unavailable times, pin classes, and export your calendar.",
    url: "https://brocktimetable.com/",
  });

  useEffect(() => {
    trackPageView({
      page: "Generator",
      title: "Brock Visual TimeTable",
    });
  }, []);
  const { enqueueSnackbar } = useSnackbar();
  const { courseColors, restoreCourseColors } = useContext(CourseColorsContext);
  const [timetables, setTimetables] = useState([]);
  const [generationPending, setGenerationPending] = useState(false);
  const [restoringLink, setRestoringLink] = useState(() =>
    new URLSearchParams(window.location.search).has("s"),
  );
  const [displayed, setDisplayed] = useState(null);
  const [selectedDuration, setSelectedDuration] = useState("");
  const [durations, setDurations] = useState([]);
  const [sortOption, setSortOption] = useState("default");
  const [addedCourses, setAddedCourses] = useState([]);
  const [currentTimetableIndex, setCurrentTimetableIndex] = useState(0);
  const [timetableType, setTimetableType] = useState("UG");
  const [term, setTerm] = useState("FW");
  const [timeBlockVersion, setTimeBlockVersion] = useState(0);
  const [shareComplete, setShareComplete] = useState(false);
  const [conflictInfo, setConflictInfo] = useState(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const conflictInfoRef = useRef(null);
  const acknowledgedRef = useRef(null);
  const copiedTimetableStateRef = useRef(null);

  // Capture the shared-state param synchronously at first render. The URL sync
  // effect runs before the restore effect on mount and (with no courses yet)
  // strips ?s=, so we must read it before that happens.
  const initialEncodedRef = useRef(undefined);
  if (initialEncodedRef.current === undefined) {
    initialEncodedRef.current = new URLSearchParams(window.location.search).get(
      "s",
    );
  }

  // timeBlockEvents is a singleton, so mutations don't trigger React effects.
  // Bumping this version lets the URL sync effect observe time block changes.
  const onTimeBlockChange = useCallback(
    () => setTimeBlockVersion((v) => v + 1),
    [],
  );

  const currentTimetable =
    displayed?.source === timetables &&
    displayed.duration === selectedDuration &&
    displayed.index === currentTimetableIndex
      ? displayed.timetable
      : null;
  const shareExportPending =
    restoringLink || generationPending || !currentTimetable?.courses?.length;

  // Suppress the close warning after a successful button copy while the copied
  // link still matches the live timetable state. The URL's `s` parameter is the
  // shared snapshot; manual copying from the address bar can't be detected.
  useEffect(() => {
    if (!currentTimetable?.courses?.length) return undefined;

    const handleBeforeUnload = (event) => {
      const currentTimetableState = new URL(
        window.location.href,
      ).searchParams.get("s");
      const copiedTimetableState = copiedTimetableStateRef.current;
      if (
        copiedTimetableState !== null &&
        copiedTimetableState === currentTimetableState
      ) {
        return;
      }

      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [currentTimetable]);

  useEffect(() => {
    setShareComplete(false);
  }, [
    addedCourses,
    currentTimetable,
    currentTimetableIndex,
    selectedDuration,
    timeBlockVersion,
  ]);

  const currentStep = addedCourses.length === 0 ? 0 : shareComplete ? 2 : 1;

  // WebMCP is a progressive enhancement: this hook is inert in browsers that
  // do not expose document.modelContext, while WebMCP-aware agents get the
  // same state mutations and generated options as the visible application.
  useScheduleWebMcp({
    timetables,
    setTimetables,
    addedCourses,
    setAddedCourses,
    timetableType,
    setTimetableType,
    term,
    setTerm,
    sortOption,
    selectedDuration,
    setSelectedDuration,
    setDurations,
    setCurrentTimetableIndex,
    onTimeBlockChange,
    courseColors,
  });

  useEffect(() => {
    conflictInfoRef.current = conflictInfo;
  }, [conflictInfo]);

  // Surface unavoidable conflicts emitted by the generator. The dialog opens
  // automatically for a new conflict, stays closed once "Pin & Ignore" has
  // acknowledged that exact set of courses, and can be reopened from the
  // calendar's conflict indicator.
  useEffect(() => {
    const handleConflict = (info) => {
      setConflictInfo(info);
      if (!info) {
        // Conflict resolved: forget the acknowledgement so a brand-new conflict
        // (even with the same courses) warns again. Generation emits exactly one
        // terminal conflict state, so "Pin & Ignore" + regeneration re-emits the
        // same signature (kept closed) rather than a transient null.
        acknowledgedRef.current = null;
        setConflictDialogOpen(false);
        return;
      }
      if (!isConflictAcknowledged(acknowledgedRef.current, info)) {
        setConflictDialogOpen(true);
      }
    };
    const handleOpenConflictDialog = () => {
      if (conflictInfoRef.current) {
        setConflictDialogOpen(true);
      }
    };
    eventBus.on("conflict", handleConflict);
    eventBus.on("openConflictDialog", handleOpenConflictDialog);
    return () => {
      eventBus.off("conflict", handleConflict);
      eventBus.off("openConflictDialog", handleOpenConflictDialog);
    };
  }, []);

  const handlePinAndIgnoreConflict = () => {
    const info = conflictInfoRef.current;
    const pinTargets = info?.pinTargets ?? [];
    acknowledgedRef.current = {
      signature: conflictSignature(info),
      pinTargets,
    };
    setConflictDialogOpen(false);

    // Lock the conflicting sections in place so they display a pin icon and the
    // arrangement survives further regeneration. Unpinning any of them later
    // drops a pin, which reopens this dialog (see isConflictAcknowledged).
    if (pinTargets.length) {
      pinTargets.forEach((pin) => addPinnedComponent(pin));
      void requestTimetables(sortOption, setTimetables);
    }
  };

  const handleRemoveConflictCourse = (courseCode) => {
    const courseLabel = findCourseLabelByCode(addedCourses, courseCode);
    if (!courseLabel) return;
    // Regeneration emits a fresh "conflict" event (null or a new set), which
    // updates or closes the dialog via handleConflict above.
    removeAddedCourse(courseLabel, {
      addedCourses,
      setAddedCourses,
      setTimetables,
      sortOption,
    });
  };

  // Clear all state when component unmounts
  useEffect(() => {
    const onPending = (pending) => setGenerationPending(pending);
    eventBus.on("timetableGenerationPending", onPending);
    return () => {
      eventBus.off("timetableGenerationPending", onPending);
      cancelTimetableGeneration();
      clearAllCourseData();
      clearAllPins();
      setAddedCourses([]);
      setTimetables([]);
      setSelectedDuration("");
      setDurations([]);
      setSortOption("default");
    };
  }, []);

  // Keep the URL in sync with the current constraints and selected option.
  useLayoutEffect(() => {
    if (
      restoringLink ||
      generationPending ||
      (addedCourses.length && !currentTimetable)
    )
      return;
    syncUrlToState({
      addedCourses,
      sortOption,
      currentTimetableIndex,
      currentTimetable,
      timetableType,
      term,
      timeBlockEvents: getTimeBlockEvents(),
      selectedDuration,
      courseColors,
    });
  }, [
    addedCourses,
    sortOption,
    currentTimetableIndex,
    timetableType,
    term,
    timeBlockVersion,
    selectedDuration,
    courseColors,
    currentTimetable,
    restoringLink,
    generationPending,
  ]);

  const showError = useCallback(() => {
    enqueueSnackbar(
      <MultiLineSnackbar message="Error: The shared timetable does not exist or is no longer being offered." />,
      { variant: "error" },
    );
  }, [enqueueSnackbar]);

  // Restoration is all-or-nothing: any failure wipes everything back to a blank
  // slate, drops the ?s= param, and shows the single error snackbar.
  const resetToBlankSlate = useCallback(() => {
    cancelTimetableGeneration();
    clearAllCourseData();
    clearAllPins();
    clearAllTimeBlockEvents();
    reinitializeTimeSlots();
    restoreCourseColors({});
    setAddedCourses([]);
    setTimetables([]);
    setCurrentTimetableIndex(0);
    setSortOption("default");
    setTimetableType("UG");
    setTerm("FW");
    setSelectedDuration("");
    setDurations([]);
    const url = new URL(window.location.href);
    url.searchParams.delete("s");
    history.replaceState(null, "", url);
  }, [restoreCourseColors]);

  const restoreFromUrlState = useCallback(
    async (encoded, signal) => {
      // Step 1: Decode
      const state = decodeState(encoded);
      if (!state) {
        showError();
        return;
      }

      // Step 2: Restore term and timetableType
      setTimetableType(state.tt);
      setTerm(state.term);

      // Step 3: Restore time blocks (singleton events + blocked slot grid)
      for (const [i, block] of state.tb.entries()) {
        const blockObj = {
          id: `restore-${Date.now()}-${i}-${block.d}`,
          title: block.n || "",
          daysOfWeek: block.d,
          startTime: block.s,
          endTime: block.e,
          startRecur: "1970-01-01",
          endRecur: "9999-12-31",
        };
        addTimeBlockEvent(blockObj);

        const [sh, sm] = block.s.split(":").map(Number);
        const [eh, em] = block.e.split(":").map(Number);
        const slotStart = (sh - 8) * 2 + sm / 30;
        const slotEnd = (eh - 8) * 2 + em / 30;
        const slots = [];
        for (let s = slotStart; s < slotEnd; s++) slots.push(s);
        setBlockedTimeSlots({ [block.d]: slots });
      }

      // Step 4: Load all courses sequentially (mirrors a normal add, including
      // the DURATION pin that scopes generation to the right academic duration).
      // Collect each course's duration label so the timeline options can be
      // rebuilt — restore bypasses InputFormTopComponent, which normally does it.
      const restoredDurations = [];
      try {
        for (const courseLabel of state.c) {
          const { cleanCourseCode, duration } = parseCourseLabel(courseLabel);
          const courseData = await getCourse(
            cleanCourseCode,
            state.tt,
            state.term,
          );
          if (signal.aborted) return;
          storeCourseData(courseData);
          setAddedCourses((prev) => [...prev, courseLabel]);
          addPinnedComponent(`${cleanCourseCode} DURATION ${duration}`);

          const durationLabel = buildDurationLabel(courseData, duration);
          if (durationLabel && !restoredDurations.includes(durationLabel)) {
            restoredDurations.push(durationLabel);
          }
        }
      } catch (e) {
        if (signal.aborted) return;
        resetToBlankSlate();
        showError();
        return;
      }

      // Step 5: Apply section pins, verifying every ID exists in fetched data.
      const { pinStrings, allFound } = buildPinStringsFromIds(
        state.p,
        getCourseData(),
      );
      if (!allFound) {
        resetToBlankSlate();
        showError();
        return;
      }
      pinStrings.forEach((pin) => addPinnedComponent(pin));

      const savedDuration =
        restoredDurations.find((d) => d.split("-")[2] === state.sd) ??
        restoredDurations[restoredDurations.length - 1] ??
        "";
      const savedRange = getDurationViewRange(savedDuration);

      // Older links identify a position in the deployed generator's results.
      const sortMap = { w: "sortByWaitingTime", d: "minimizeClassDays" };
      const sort = sortMap[state.sort] ?? "default";
      setSortOption(sort);
      const [result, selection] = await Promise.all([
        requestTimetables(sort, undefined, { notifyNoResults: false }),
        state.v < 4
          ? requestLegacySelection(
              sort,
              savedRange,
              state.i ?? 0,
              signal,
            ).catch((error) => {
              if (!signal.aborted)
                console.warn(
                  "Could not resolve the older timetable link:",
                  error,
                );
              return null;
            })
          : state.selection,
      ]);
      if (!result || signal.aborted) return;

      // Step 7: Verify generation produced a real timetable.
      if (!result.length) {
        resetToBlankSlate();
        showError();
        return;
      }

      let restored = null;
      if (selection) {
        try {
          restored = await restoreTimetableSelection(
            result,
            selection,
            savedRange,
            signal,
          );
        } catch (error) {
          if (!signal.aborted)
            console.warn("Could not find the selected sections:", error);
        }
      }
      if (signal.aborted) return;
      if (!restored && (state.v < 4 || selection)) {
        enqueueSnackbar(
          "The saved sections could not be restored together. Showing available timetables for these courses.",
          { variant: "warning" },
        );
      }

      setDurations(restoredDurations);
      setSelectedDuration(savedDuration);

      // Default colors are deterministic by add order, so rebuild them and layer
      // the stored overrides (the only colors actually encoded) on top.
      const restoredColors = {};
      state.c.forEach((label, i) => {
        restoredColors[parseCourseLabel(label).cleanCourseCode] =
          defaultColorForIndex(i);
      });
      Object.assign(restoredColors, state.col || {});
      restoreCourseColors(restoredColors);

      setTimetables(restored?.results ?? result);
      setCurrentTimetableIndex(restored?.index ?? 0);
    },
    [resetToBlankSlate, showError, restoreCourseColors, enqueueSnackbar],
  );

  // Restore from a shared URL once on mount.
  useEffect(() => {
    const encoded = initialEncodedRef.current;
    if (!encoded) {
      setRestoringLink(false);
      return;
    }
    const controller = new AbortController();
    // Defer initial work so StrictMode's discarded effect does not mutate course data.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        await restoreFromUrlState(encoded, controller.signal);
      } finally {
        if (!controller.signal.aborted) setRestoringLink(false);
      }
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="generator-page flex min-h-dvh flex-col bg-background">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-3 sm:px-5">
        <NavbarComponent />
        <ShareFeatureBanner />
        <div className="pb-8 md:grid md:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] md:items-start md:gap-4">
          <aside inert={restoringLink ? "" : undefined}>
            <div className="workspace-surface mt-3 overflow-hidden md:mt-0">
              <div className="workspace-header border-b border-border/70 px-4 py-4">
                <p className="workspace-page-title">Build your timetable</p>
                <ol
                  className="mt-4 flex items-center gap-2"
                  aria-label="Timetable progress"
                >
                  {["Add courses", "Review", "Share"].map((step, index) => {
                    const isComplete = index < currentStep;
                    const isCurrent = index === currentStep;
                    return (
                      <li
                        key={step}
                        aria-current={isCurrent ? "step" : undefined}
                        className={`workspace-meta flex min-w-0 items-center gap-1.5 ${isCurrent || isComplete ? "text-foreground" : "text-muted-foreground"}`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${isComplete ? "border-primary bg-primary text-primary-foreground" : isCurrent ? "border-primary text-primary" : "border-border"}`}
                        >
                          {isComplete ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            index + 1
                          )}
                        </span>
                        <span className="truncate">{step}</span>
                        {index < 2 && (
                          <span
                            className="mx-0.5 h-px w-3 shrink-0 bg-border sm:w-5"
                            aria-hidden="true"
                          />
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <InputFormTopComponent
                setTimetables={setTimetables}
                setSelectedDuration={setSelectedDuration}
                setDurations={setDurations}
                sortOption={sortOption}
                setSortOption={setSortOption}
                addedCourses={addedCourses}
                setAddedCourses={setAddedCourses}
                timetableType={timetableType}
                setTimetableType={setTimetableType}
                term={term}
                setTerm={setTerm}
              />
              <InputFormBottomComponent
                addedCourses={addedCourses}
                setAddedCourses={setAddedCourses}
                setTimetables={setTimetables}
                timetables={timetables}
                durations={durations}
                sortOption={sortOption}
                shareExportPending={shareExportPending}
                displayedTimetable={currentTimetable}
                onShareComplete={(timetableUrl) => {
                  copiedTimetableStateRef.current = new URL(
                    timetableUrl,
                  ).searchParams.get("s");
                  setShareComplete(true);
                }}
                onExportComplete={() => setShareComplete(true)}
              />
            </div>
          </aside>
          <main className="mt-3 min-w-0 md:mt-0">
            <div
              className="workspace-surface overflow-hidden"
              aria-busy={generationPending || restoringLink}
              inert={restoringLink ? "" : undefined}
            >
              <CalendarComponent
                timetables={timetables}
                setTimetables={setTimetables}
                selectedDuration={selectedDuration}
                setSelectedDuration={setSelectedDuration}
                durations={durations}
                sortOption={sortOption}
                currentTimetableIndex={currentTimetableIndex}
                setCurrentTimetableIndex={setCurrentTimetableIndex}
                onTimeBlockChange={onTimeBlockChange}
                term={term}
                generationPending={generationPending}
                onDisplayedTimetableChange={setDisplayed}
              />
            </div>
            {(generationPending || restoringLink) && (
              <p role="status" className="workspace-meta mt-2">
                {restoringLink
                  ? "Opening shared timetable…"
                  : "Generating timetables…"}
              </p>
            )}
          </main>
        </div>
        <ConflictDialog
          open={conflictDialogOpen}
          onClose={handlePinAndIgnoreConflict}
          conflictInfo={conflictInfo}
          onRemoveCourse={handleRemoveConflictCourse}
        />
        <FooterComponent>
          <TimetableFreshness timetableType={timetableType} term={term} />
        </FooterComponent>
      </div>
    </div>
  );
}

// The page body lives inside the providers so it can read/restore course colors
// (CourseColorsContext) alongside the timetable state it already owns.
function GeneratorPage() {
  return (
    <CourseDetailsProvider>
      <CourseColorsProvider>
        <GeneratorPageContent />
      </CourseColorsProvider>
    </CourseDetailsProvider>
  );
}

export default GeneratorPage;
