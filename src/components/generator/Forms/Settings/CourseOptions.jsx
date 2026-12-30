import PropTypes from "prop-types";
import TimeTableSelectComponent from "../CourseSearch/TimeTableSelectComponent";
import TermSelectComponent from "../CourseSearch/TermSelectComponent";
import CourseSearchComponent from "../CourseSearch/CourseSearchComponent";
import BorderBox from "../../UI/BorderBox";
import TimetableFreshness from "./TimetableFreshness";

export default function CourseOptions({
  term,
  timetableType,
  courseOptions,
  courseValue,
  handleTableChange,
  handleTermChange,
  handleCourseCodeChange,
  setCourseValue,
  addCourse,
  selectsDisabled,
}) {
  return (
    <BorderBox title="Add courses">
      <div className="space-y-2">
        <TimeTableSelectComponent
          timetable={timetableType}
          onTableChange={handleTableChange}
          disabled={selectsDisabled}
        />
        <TermSelectComponent
          term={term}
          onTermChange={handleTermChange}
          disabled={selectsDisabled}
        />
        {term &&
          term !== "NOVALUE" &&
          timetableType &&
          timetableType !== "NOVALUE" && (
            <TimetableFreshness
              key={`${timetableType}:${term}`}
              timetableType={timetableType}
              term={term}
            />
          )}
        <CourseSearchComponent
          onCourseCodeChange={handleCourseCodeChange}
          courseOptions={courseOptions}
          onEnterPress={addCourse}
          value={courseValue}
          setValue={setCourseValue}
        />
      </div>
    </BorderBox>
  );
}

CourseOptions.propTypes = {
  term: PropTypes.string.isRequired,
  timetableType: PropTypes.string.isRequired,
  courseOptions: PropTypes.array.isRequired,
  courseValue: PropTypes.string.isRequired,
  handleTableChange: PropTypes.func.isRequired,
  handleTermChange: PropTypes.func.isRequired,
  handleCourseCodeChange: PropTypes.func.isRequired,
  setCourseValue: PropTypes.func.isRequired,
  addCourse: PropTypes.func.isRequired,
  selectsDisabled: PropTypes.bool,
};
