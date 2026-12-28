import PropTypes from "prop-types";
import CourseList from "./CourseList/CourseList";
import ExportOptions from "./Settings/ExportOptions";
import { removeAddedCourse } from "@/lib/generator/courseActions";

export default function InputFormBottomComponent({
  addedCourses,
  setAddedCourses,
  setTimetables,
  timetables,
  durations,
  sortOption,
  showCourses = true,
  showExportOptions = true,
  shareExportPending = false,
  displayedTimetable,
  onShareComplete,
  onExportComplete,
}) {
  const handleRemoveCourse = (course) => {
    removeAddedCourse(course, {
      addedCourses,
      setAddedCourses,
      setTimetables,
      sortOption,
    });
  };

  return (
    <>
      {showCourses && addedCourses.length > 0 && (
        <CourseList
          addedCourses={addedCourses}
          removeCourse={handleRemoveCourse}
          setAddedCourses={setAddedCourses}
        />
      )}
      {showExportOptions && addedCourses.length > 0 && (
        <ExportOptions
          timetables={timetables}
          durations={durations}
          pending={shareExportPending}
          displayedTimetable={displayedTimetable}
          onShareComplete={onShareComplete}
          onExportComplete={onExportComplete}
        />
      )}
    </>
  );
}

InputFormBottomComponent.propTypes = {
  addedCourses: PropTypes.arrayOf(PropTypes.string).isRequired,
  setAddedCourses: PropTypes.func.isRequired,
  setTimetables: PropTypes.func.isRequired,
  timetables: PropTypes.oneOfType([PropTypes.array, PropTypes.object])
    .isRequired,
  durations: PropTypes.arrayOf(PropTypes.string).isRequired,
  sortOption: PropTypes.string.isRequired,
  showCourses: PropTypes.bool,
  showExportOptions: PropTypes.bool,
  shareExportPending: PropTypes.bool,
  displayedTimetable: PropTypes.object,
  onShareComplete: PropTypes.func,
  onExportComplete: PropTypes.func,
};
