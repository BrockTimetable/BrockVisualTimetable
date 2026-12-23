# Timetable Generation Documentation

This document explains how timetable generation works in this project. It is the major and critical part of the project and as such has its own documentation separate from the rest of the project.

## Evaluating changes

Use the repository's Node version (`.nvmrc`) and install dependencies with `npm ci`.

```sh
npm run eval:timetable
npm run bench:timetable -- --out .codex/timetable-eval/baseline.json
```

The correctness suite runs the original regression tests and checks exact schedule sets against an independent half-hour occupancy oracle for 300 small catalogs. It also covers linked components, pins, blocks and overrides, sorting, conflict fallback, complete searches above the former cap, and preview isolation.

After modifying the solver, run the correctness suite again and compare performance on the same machine and Node version.

```sh
npm run eval:timetable
npm run bench:timetable -- --baseline .codex/timetable-eval/baseline.json --out .codex/timetable-eval/after.json
```

Use `--list` to see the workloads. Repeat `--case ID` to select multiple cases. For example, `npm run bench:timetable -- --case cap-rank-waiting --samples 25` runs only the wait-time ranking workload.

Each workload runs three warm-ups and 15 measured runs by default. The report saves raw timings, median and 95th percentile latency, the machine and revision, and the candidate and result counts. It times the generator in Node using the application's entry points. Fixture setup, fetching, application startup, and calendar rendering are outside the timed window. Preview results have no public processed-candidate counter.

A comparison marks changes to the workload input and to the ordered schedule results or warning flags. Review an output change before interpreting a time improvement. The `solution-after-cap` fixture has 65,536 valid schedules past the former 50,000-candidate cap, so a comparison with the capped baseline reports an output change. The processed count now measures complete schedules reached after pruning partial schedules.

### Browser workers and result storage

The browser sends the current course data, pins, and time blocks to a worker. The same search used by the Node eval writes each result as a row of section-option indexes. A typed array records the result order when ranking is requested. The calendar materializes individual timetables as the user navigates, keeping a small cache of recently read results.

Calendar deduplication, export variant counts, and WebMCP preference ranking run in workers for these compact results. A new generation request cancels the previous one. Preview requests are independent of the current calendar. For browser comparisons, measure elapsed time through view filtering separately from time spent on the UI thread. The Node benchmark measures solver work and excludes worker startup, message transfer, and calendar view filtering.

Shared links store the selected section IDs separately from the user's pins. For older links that only store a position, a worker resolves that position using the deployed generator's ordering and candidate limit. The current generator then selects those sections if they still form an available timetable. If the sections can no longer be restored together, the calendar opens the available results and displays a warning.

### Lean reference model

Install [Lean with Elan](https://lean-lang.org/install/) and make `lake` available on your PATH. The [verification project](../verification/timetable/lean-toolchain) pins its own toolchain and uses the Lean standard library.

```sh
npm run eval:timetable:lean
npm run eval:timetable:lean -- --case solution-after-cap
```

The command compiles the [Lean model and proofs](../verification/timetable/BrockTimetable.lean) and compares its ordered valid schedules and fallback ties against the JavaScript search on the benchmark workloads. Each choice is identified by its index in its course group, so the comparison also checks counts and ordering when two choices have the same meeting times.

- `mem_solve_iff` proves that a timetable appears in the reference results exactly when it chooses one eligible option per course and has no internal or cross-course meeting clashes.
- `mem_leastConflicting_iff` proves that the fallback contains every timetable of internally compatible options tied at the lowest positive cross-course clash count.
- The [CLI](../verification/timetable/Main.lean) parses raw meeting days and clock times, including `M WR` weekdays and timed `SYN` and `HYF` prefixes. The comparison passes Toronto calendar day numbers from JavaScript. Lean checks whether a shared weekday occurs within the inclusive intersection and whether the half-open clock intervals overlap.

The comparison takes eligible section groups from the production preprocessor, after section linking, pins, duration filters, and time blocks. The proofs cover the Lean search and fallback on those groups. The regular JavaScript eval covers preprocessing, user-selected ranking, and calendar integration.

### Brock program workloads

The Fall 2026 and Winter 2027 workloads use representative first-year course choices from the program calendar and published Fall/Winter section records. They include core courses and sample context credits or electives. The course lists represent possible student choices. Seat availability, individual registration, and section restrictions are outside the snapshot.

| Program                 | Published course requirements                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| Computer Science        | [BSc Honours, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10355)             |
| Business Administration | [BBA, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10189)                     |
| Kinesiology             | [BKin, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10124)                    |
| Psychology              | [BA Comprehensive Stream, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10175) |
| Biological Sciences     | [BSc Honours, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10331)             |
| Nursing                 | [BScN, Year 1](https://calendar.brocku.ca/preview_program.php?catoid=23&poid=10130)                    |

The [section snapshot](../src/lib/generator/timetableGeneration/__eval__/fixtures/brock-fall-winter-2026.csv) was retrieved December 19, 2026 from [BrockTimetable's public Fall/Winter data](https://brocktimetable.connorbernard.com/api/getCourse?courseCode=COSC1P02&timetableType=UG&session=FW), which showed a [December 6 import](https://brocktimetable.connorbernard.com/api/dataAge?timetableType=UG&session=FW). It retains all sections and meeting rows for each selected duration, including both terms of the full-year Psychology course, and omits instructor names. [Brock Registrar timetable](https://brocku.ca/guides-and-timetables/timetables/)

The benchmark independently checks overlaps in every program result the generator labels valid. That audit runs after timing and reports how many schedules have missed clashes, plus an example pair. The Biology Physics variant exercises an unavoidable published clash between BIOL 1P96 and PHYS 1P91. Three regression specs cover clashes involving mixed weekday formats such as `M WR` and `TW F`.

## timetableGeneration Directory

The timetableGeneration directory is the location within the project that strictly only holds all the code necessary to generate timetables. Timetable generation code is the code that actually creates the valid set of combinations of courses. It does NOT include things like creating the events in the calendar or adding them.

- [**src/GeneratorPage/scripts/timetableGeneration**:](#docs) This is the location of the timetableGeneration directory.

## Understanding Flow of Timetable Generation

Here is a basic high-level diagram example of how timetable options are generated:

![Timetable Generation Flow Diagram](./images/TimetableGenerationFlow.png "Timetable Generation Flow Diagram")

## timetableGeneration.js

In the timetableGeneration directory you will notice a file named timetableGeneration.js this is the entry point of the timetable generation process. It runs the high level flow of timetable generation as seen in the diagram above by bringing all the smaller chunks/modules (referred to as "utils" in this project) together.

- **generateTimetables()**: This is the main timetable generation function. It runs the flow of generating timetables and handles time-block overrides by regenerating timetables if the user time-blocked all available timetable options. This function is called from multiple parts of the project whenever timetable need to be generated.

- **getValidTimetables()**: Simple getter function which returns the current valid timetables.

- **getGenerationPerformance()**: Simple getter function for performance metrics (used internally for debugging)

## Utils

The timetable generation process is made up of multiple small utility modules ("utils") that each handle a focused part of the logic.

### **timeUtils.js**

Handles all operations related to time conversion and slot availability:

- **`timeToSlot(timeString)`**: Converts a human-readable time string like `"830"` or `"1430"` into a slot index, where each slot represents a 30-minute block starting from 8:00 AM.
- **`isSlotAvailable(timeSlots, day, start, end)`**: Checks whether a specific time range on a given day is available (i.e., not blocked).
- **`calculateBlockedPercentage(component, timeSlots)`**: Calculates how much of a component's scheduled time is blocked in the user's availability map.

---

### **filterUtils.js**

Filters down component options based on user constraints:

- **`filterComponentsAgainstTimeSlots(components, timeSlots, enableFallback)`**: Returns only the groups of components that fit within the user’s time availability.
- **`filterPinned(components, courseCode, componentType)`**: If the user has pinned components, this filters down to only those components or ones matching pinned base IDs.
- **`filterByDuration(components, duration)`**: Filters components that match a specified semester duration.

---

### **combinationUtils.js**

Generates options for each course.

- **`generateSingleCourseCombinations(course, timeSlots, options)`**: Applies pins and time blocks and enumerates linked lecture, lab, tutorial, and seminar choices.

---

### **searchUtils.js**

**`searchTimetables(courseCombinations, options)`** adds course options in order. Both passes exclude internally conflicting options. The first pass stops exploring a partial timetable as soon as two selected courses clash. If the complete search finds no conflict-free timetable, the fallback keeps every timetable tied for the fewest reported cross-course clashes. If a course has only internally conflicting options, the search returns no schedules. Cached pairwise checks are shared across branches.

---

### **validateUtils.js**

Prepares meeting intervals and checks for shared weekdays, overlapping dates, and overlapping times.

---

### **sortUtils.js**

**`sortTimetables(timetables, sortOption)`** calculates waiting time and class-day scores once per timetable before sorting.

---

### **UIEventsUtils.js**

Centralizes UI-related functions for UI changes such as notification related to the timetable generation process.

- **`emitNoValidTimetablesFound()`**: Triggers a UI error notification when no valid timetables can be generated.
- **`emitTimetableOverridden()`**: Triggers a UI warning when user-defined time blocks are overridden to make generation possible.
- **`clearOverriddenFlag()`**: Clears the time-block override notice before a new search.
- **`sortTimetableIndexReset(newSort, prevSort)`**: Resets the UI’s current timetable index when the sort option changes. Although it does not directly notify the user it is a UI Event driven state change.

---

### **componentIDUtils.js**

Handles component ID parsing:

- **`getBaseComponentId(componentId)`**: Strips any suffixes (like "-1", "-2") from component IDs to determine the "base" component. This is used to group related components across types and sections.
