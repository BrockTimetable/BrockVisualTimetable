import PropTypes from "prop-types";
import BorderBox from "../../UI/BorderBox";
import ExportCalendarButton from "../../Export/ExportCalendarButton";
import ShareTimetableButton from "../../Export/ShareTimetableButton";

export default function ExportOptions({
  timetables,
  durations,
  pending,
  displayedTimetable,
  onShareComplete,
  onExportComplete,
}) {
  return (
    <BorderBox title="Share and export">
      <div className="flex flex-col gap-2">
        <ShareTimetableButton
          timetables={timetables}
          pending={pending}
          onShareComplete={onShareComplete}
        />
        <ExportCalendarButton
          timetables={timetables}
          durations={durations}
          pending={pending}
          displayedTimetable={displayedTimetable}
          onExportComplete={onExportComplete}
        />
      </div>
    </BorderBox>
  );
}

ExportOptions.propTypes = {
  timetables: PropTypes.oneOfType([PropTypes.array, PropTypes.object])
    .isRequired,
  durations: PropTypes.arrayOf(PropTypes.string).isRequired,
  pending: PropTypes.bool,
  displayedTimetable: PropTypes.object,
  onShareComplete: PropTypes.func,
  onExportComplete: PropTypes.func,
};
