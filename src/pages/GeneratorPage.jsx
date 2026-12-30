import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useContext,
} from "react";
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
import ConflictDialog from "@/components/generator/Dialogs/ConflictDialog";
import { trackPageView } from "@/lib/metrics";
import {
  storeCourseData,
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
import { readTimetableSelection } from "@/lib/urlState/timetableSelection";
import { getInitialPlan, savePlannerDraft } from "@/lib/urlState/plannerDraft";
import { loadPlanCourses } from "@/lib/urlState/restorePlan";
import { Button } from "@/components/ui/button";
import {
  createPlanState,
  tryEncodePlanState,
  syncEncodedPlanUrl,
  buildPinStringsFromIds,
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
  const { courseColors, restoreCourseColors } = useContext(CourseColorsContext);
  const [timetables, setTimetables] = useState([]);
  const [generationPending, setGenerationPending] = useState(false);
  const [initialPlan] = useState(getInitialPlan);
  const [restoringPlan, setRestoringPlan] = useState(Boolean(initialPlan));
  const [restoreFailure, setRestoreFailure] = useState(null);
  const [restoreNotice, setRestoreNotice] = useState([]);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const restoreLocked = restoringPlan || Boolean(restoreFailure);
  const shareBaseline = useRef(undefined);
  const lastDraftConstraints = useRef(null);
  const draftSaved = useRef(false);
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

  // timeBlockEvents is a singleton, so mutations don't trigger React effects.
  // Bumping this version lets the URL sync effect observe time block changes.
  const onTimeBlockChange = useCallback(
    () => setTimeBlockVersion((v) => v + 1),
    [],
  );

  const displayMatches =
    displayed?.source === timetables &&
    displayed.duration === selectedDuration &&
    displayed.index === currentTimetableIndex;
  const currentTimetable = displayMatches ? displayed.timetable : null;
  const shareExportPending =
    restoreLocked || generationPending || !currentTimetable?.courses?.length;

  // Suppress the close warning after a successful button copy while the copied
  // link still matches the live timetable state. The URL's `s` parameter is the
  // shared snapshot; manual copying from the address bar can't be detected.
  useEffect(() => {
    if (!currentTimetable?.courses?.length) return undefined;

    const handleBeforeUnload = (event) => {
      if (draftSaved.current) return;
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
    enabled: !restoreLocked,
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
      clearAllTimeBlockEvents();
      reinitializeTimeSlots();
      setAddedCourses([]);
      setTimetables([]);
      setSelectedDuration("");
      setDurations([]);
      setSortOption("default");
    };
  }, []);

  // Wait for the calendar's selected option before serializing its section key.
  // Empty results still have constraints that can be shared or recovered.
  const waitingForSelection = Boolean(
    timetables.length && (!displayMatches || displayed.pending),
  );
  useLayoutEffect(() => {
    if (restoreLocked) return;
    const settled = !generationPending && !waitingForSelection;
    const state = createPlanState({
      addedCourses,
      sortOption,
      currentTimetableIndex: settled ? currentTimetableIndex : 0,
      currentTimetable: settled ? currentTimetable : null,
      timetableType,
      term,
      timeBlockEvents: getTimeBlockEvents(),
      selectedDuration,
      courseColors,
    });
    // Save edited constraints while a new option is being generated. A pending
    // calendar view alone should not replace the draft's exact section choice.
    const constraints = JSON.stringify({
      ...state,
      i: undefined,
      selection: undefined,
    });
    if (
      !settled &&
      (lastDraftConstraints.current === null ||
        lastDraftConstraints.current === constraints)
    )
      return;
    const encoded = tryEncodePlanState(state);
    if (encoded === undefined) return;
    lastDraftConstraints.current = constraints;
    if (settled) syncEncodedPlanUrl(state.c.length ? encoded : null);

    // Opening someone else's link leaves the existing local draft available.
    // Editing that plan makes it the active draft.
    if (initialPlan?.source === "share") {
      shareBaseline.current ??= encoded;
      if (shareBaseline.current === encoded && !draftSaved.current) return;
    }
    const hasDraft =
      state.c.length ||
      state.tb.length ||
      state.sort ||
      state.tt !== "UG" ||
      state.term !== "FW";
    draftSaved.current = savePlannerDraft(hasDraft ? encoded : null);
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
    restoreLocked,
    generationPending,
    waitingForSelection,
    timetables,
    initialPlan,
  ]);

  const restorePlan = useCallback(
    async (state, signal) => {
      const { courses, colors, missingCourses, unavailableCourses } =
        await loadPlanCourses(state, signal);
      signal.throwIfAborted();

      // A failed request gives no evidence about whether a course or pin exists.
      // Keep the source snapshot intact until every lookup has a definite result.
      if (unavailableCourses.length) {
        setRestoreFailure(
          `Course data could not be loaded for ${unavailableCourses.join(", ")}.`,
        );
        return;
      }

      clearAllCourseData();
      clearAllPins();
      clearAllTimeBlockEvents();
      reinitializeTimeSlots();
      for (const { course, duration } of courses) {
        storeCourseData(course);
        addPinnedComponent(`${course.courseCode} DURATION ${duration}`);
      }
      const { pinStrings, missingPinIds } = buildPinStringsFromIds(
        state.p,
        courses,
      );
      pinStrings.forEach(addPinnedComponent);

      for (const [index, block] of state.tb.entries()) {
        addTimeBlockEvent({
          id: `restore-${index}-${block.d}`,
          title: block.n,
          daysOfWeek: block.d,
          startTime: block.s,
          endTime: block.e,
          startRecur: "1970-01-01",
          endRecur: "9999-12-31",
        });
        const [sh, sm] = block.s.split(":").map(Number);
        const [eh, em] = block.e.split(":").map(Number);
        const start = (sh - 8) * 2 + sm / 30;
        const end = (eh - 8) * 2 + em / 30;
        const slots = Array.from({ length: end - start }, (_, i) => start + i);
        setBlockedTimeSlots({ [block.d]: slots });
      }

      const restoredDurations = [
        ...new Set(courses.map(({ durationLabel }) => durationLabel)),
      ];
      const savedDuration =
        restoredDurations.find((d) => d.split("-")[2] === state.sd) ??
        restoredDurations.at(-1) ??
        "";
      const savedRange = getDurationViewRange(savedDuration);
      const sortMap = { w: "sortByWaitingTime", d: "minimizeClassDays" };
      const sort = sortMap[state.sort] ?? "default";
      const changed = missingCourses.length || missingPinIds.length;

      // A legacy index only identifies a selection for the original constraints.
      const [result, selection] = await Promise.all([
        courses.length
          ? requestTimetables(sort, undefined, { notifyNoResults: false })
          : [],
        state.v < 4 && !changed && courses.length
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
      if (signal.aborted) return;
      if (!result) {
        setRestoreFailure("Timetable generation could not finish.");
        return;
      }

      let restored = null;
      const savedSections = readTimetableSelection(selection);
      if (savedSections && result.length) {
        const availableCodes = new Set(
          courses.map(({ course }) => course.courseCode),
        );
        const availableSections = savedSections.filter((section) =>
          availableCodes.has(section.split(":")[0]),
        );
        if (availableSections.length) {
          try {
            restored = await restoreTimetableSelection(
              result,
              JSON.stringify(availableSections),
              savedRange,
              signal,
            );
          } catch (error) {
            if (!signal.aborted)
              console.warn("Could not find the selected sections:", error);
          }
        }
      }
      if (signal.aborted) return;

      const messages = [];
      if (missingCourses.length)
        messages.push(
          `Courses no longer offered: ${missingCourses.join(", ")}.`,
        );
      if (missingPinIds.length)
        messages.push(
          `Section pins no longer available: ${missingPinIds.join(", ")}.`,
        );
      if (courses.length && !result.length) {
        messages.push(
          "There are no timetables for the recovered constraints. Try changing a course, pin, or time block.",
        );
      } else if (result.length && !restored && (state.v < 4 || selection)) {
        messages.push(
          "The saved sections could not be restored together. Showing available timetables.",
        );
      }
      setRestoreNotice(messages);
      setTimetableType(state.tt);
      setTerm(state.term);
      setSortOption(sort);
      setAddedCourses(courses.map(({ label }) => label));
      setDurations(restoredDurations);
      setSelectedDuration(savedDuration);
      onTimeBlockChange();
      restoreCourseColors(colors);
      setTimetables(restored?.results ?? result);
      setCurrentTimetableIndex(restored?.index ?? 0);
    },
    [onTimeBlockChange, restoreCourseColors],
  );

  useEffect(() => {
    if (!initialPlan) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    // Defer work so StrictMode's discarded effect cannot start a restore.
    queueMicrotask(async () => {
      if (signal.aborted) return;
      try {
        const state = decodeState(initialPlan.encoded);
        if (
          !state ||
          state.c.some((label) => !/^[A-Z]{4} \d[A-Z]\d{2} D\d+$/.test(label))
        ) {
          setRestoreNotice(["This saved timetable could not be read."]);
        } else {
          await restorePlan(state, signal);
        }
      } catch (error) {
        if (!signal.aborted) {
          console.warn("Could not open the saved timetable:", error);
          setRestoreFailure("The saved timetable could not be loaded.");
        }
      } finally {
        if (!signal.aborted) setRestoringPlan(false);
      }
    });
    return () => controller.abort();
  }, [initialPlan, restoreAttempt, restorePlan]);

  const planName =
    initialPlan?.source === "draft" ? "local draft" : "shared timetable";
  const showRestoreNotice =
    !restoreLocked &&
    !noticeDismissed &&
    (restoreNotice.length > 0 || initialPlan?.source === "draft");

  return (
    <div className="generator-page flex min-h-dvh flex-col bg-background">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-3 sm:px-5">
        <NavbarComponent />
        <ShareFeatureBanner />
        {restoreFailure && (
          <section
            className="workspace-surface mb-3 p-4"
            aria-label="Timetable recovery"
          >
            <p role="alert">
              {restoreFailure} Your {planName} is still saved.
            </p>
            <Button
              className="mt-2"
              variant="outline"
              onClick={() => {
                setRestoringPlan(true);
                setRestoreFailure(null);
                setRestoreAttempt((attempt) => attempt + 1);
              }}
            >
              Retry opening timetable
            </Button>
          </section>
        )}
        {showRestoreNotice && (
          <section
            className="workspace-surface mb-3 flex items-start justify-between gap-3 p-4"
            aria-label="Timetable recovery"
          >
            <div role="status">
              <p className="font-semibold">
                {restoreNotice.length
                  ? "Timetable recovery details"
                  : "Recovered your local draft"}
              </p>
              {restoreNotice.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setNoticeDismissed(true)}
            >
              Dismiss
            </Button>
          </section>
        )}
        <div className="pb-8 md:grid md:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] md:items-start md:gap-4">
          <aside inert={restoreLocked ? "" : undefined}>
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
              aria-busy={generationPending || restoringPlan}
              inert={restoreLocked ? "" : undefined}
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
            {(generationPending || restoringPlan) && (
              <p role="status" className="workspace-meta mt-2">
                {restoringPlan
                  ? `Opening ${planName}…`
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
