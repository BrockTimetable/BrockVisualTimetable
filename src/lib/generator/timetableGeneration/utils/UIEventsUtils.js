import eventBus from "@/lib/eventBus";

export const emitNoValidTimetablesFound = () => {
  eventBus.emit("snackbar", {
    message:
      "No valid timetables could be generated. Check the selected courses and pinned sections.",
    variant: "error",
  });
};

export const emitTimetableConflict = (conflictInfo) => {
  eventBus.emit("conflict", conflictInfo);
};

export const clearConflictFlag = () => {
  eventBus.emit("conflict", null);
};

let emitTimetableOverriddenCooldown = 0;

export const emitTimetableOverridden = () => {
  eventBus.emit("overridden", true);
  const now = Date.now();
  if (now - emitTimetableOverriddenCooldown < 3000) return;
  emitTimetableOverriddenCooldown = now;
  eventBus.emit("snackbar", {
    message:
      "All available options for one or more course components were blocked. One or more user-defined time blocks has been overridden to find a valid timetable.",
    variant: "warning",
  });
};

export const clearOverriddenFlag = () => {
  eventBus.emit("overridden", false);
};

export const sortTimetableIndexReset = (sortOption, previousSortOption) => {
  if (sortOption !== previousSortOption) {
    const resetIndex = (setCurrentTimetableIndex) => {
      if (setCurrentTimetableIndex) {
        setCurrentTimetableIndex(0);
      }
    };
    eventBus.on("setTimetableIndex", resetIndex);
    eventBus.emit("requestSetTimetableIndex");
    eventBus.off("setTimetableIndex", resetIndex);
    return sortOption;
  }
  return previousSortOption;
};
