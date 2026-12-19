import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { useSnackbar } from "notistack";
import { Button } from "@/components/ui/button";
import { exportCal, updateExportData } from "@/lib/generator/ExportCal.js";
import {
  isTimetableGenerationPending,
  visibleTimetables,
} from "@/lib/generator/timetableGeneration/timetableWorkerClient";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const formatDurationText = (duration) => {
  const [startUnix, endUnix, dur] = duration.split("-");
  const startDate = new Date(parseInt(startUnix, 10) * 1000);
  const endDate = new Date(parseInt(endUnix, 10) * 1000);

  const startMonth = startDate.toLocaleString("default", { month: "short" });
  const endMonth = endDate.toLocaleString("default", { month: "short" });

  return `${startMonth} - ${endMonth} (D${dur})`;
};

const getDurationRange = (duration) => {
  const [startUnix, endUnix] = duration.split("-");
  return {
    start: new Date(parseInt(startUnix, 10) * 1000),
    end: new Date(parseInt(endUnix, 10) * 1000),
  };
};

export default function ExportCalendarButton({
  timetables,
  durations,
  pending = false,
  displayedTimetable,
  onExportComplete,
}) {
  const [confirmation, setConfirmation] = useState(null);
  const [checking, setChecking] = useState(false);
  const current = useRef(null);
  current.current = { timetables, displayedTimetable, pending };
  const { enqueueSnackbar } = useSnackbar();
  const canExport =
    !pending &&
    timetables.length > 0 &&
    (timetables.at(0)?.courses?.length ?? 0) > 0;

  const isCurrent = (snapshot) =>
    !current.current.pending &&
    !isTimetableGenerationPending() &&
    snapshot?.timetables === current.current.timetables &&
    snapshot.displayedTimetable === current.current.displayedTimetable;

  const download = (snapshot) => {
    if (!isCurrent(snapshot)) return;
    if (snapshot.displayedTimetable)
      updateExportData(snapshot.displayedTimetable);
    exportCal({ durationCount: durations.length });
    onExportComplete?.();
  };

  const handleExport = async () => {
    const snapshot = current.current;
    if (!canExport || checking || !isCurrent(snapshot)) return;
    setChecking(true);
    try {
      const durationsWithOptions = await Promise.all(
        durations.map(async (duration) => {
          const visible = await visibleTimetables(
            timetables,
            getDurationRange(duration),
          );
          return { duration, count: visible.length };
        }),
      );
      if (!isCurrent(snapshot)) return;
      const variants = durationsWithOptions.filter(({ count }) => count > 1);
      if (variants.length > 0) {
        setConfirmation({ ...snapshot, variants });
        return;
      }
      download(snapshot);
    } catch (error) {
      console.error("Could not prepare timetable export:", error);
      enqueueSnackbar("Could not prepare timetable export.", {
        variant: "error",
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={handleExport}
        disabled={!canExport || checking}
        className="w-full transition-none disabled:opacity-100"
        title={
          canExport
            ? "Download this timetable as an .ics file"
            : pending
              ? "Wait for the timetable to update"
              : "Add a course before exporting"
        }
      >
        Export .ics file
      </Button>
      <Dialog
        open={Boolean(confirmation && isCurrent(confirmation))}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Multiple timetable options</DialogTitle>
            <DialogDescription>
              You still have more than one timetable variant in these terms.
              Exporting now might not reflect your final schedule.
            </DialogDescription>
          </DialogHeader>
          <div className="workspace-body space-y-2">
            <div className="font-medium text-foreground">
              Terms with variants
            </div>
            <ul className="list-disc pl-5 text-muted-foreground">
              {confirmation?.variants.map(({ duration, count }) => (
                <li key={duration}>
                  {formatDurationText(duration)} ({count} timetables)
                </li>
              ))}
            </ul>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmation(null)}>
              Go back
            </Button>
            <Button
              onClick={() => {
                download(confirmation);
                setConfirmation(null);
              }}
            >
              Export anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

ExportCalendarButton.propTypes = {
  timetables: PropTypes.oneOfType([PropTypes.array, PropTypes.object])
    .isRequired,
  durations: PropTypes.arrayOf(PropTypes.string).isRequired,
  pending: PropTypes.bool,
  displayedTimetable: PropTypes.object,
  onExportComplete: PropTypes.func,
};
