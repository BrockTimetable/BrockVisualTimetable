import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import PropTypes from "prop-types";
import { Button } from "@/components/ui/button";
import { getNameList } from "@/lib/generator/fetchData";
import TimeTableSelectComponent from "../CourseSearch/TimeTableSelectComponent";
import TermSelectComponent from "../CourseSearch/TermSelectComponent";
import CourseSearchComponent from "../CourseSearch/CourseSearchComponent";
import BorderBox from "../../UI/BorderBox";

export default function CourseOptions({
  term,
  timetableType,
  handleTableChange,
  handleTermChange,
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
        timetableType !== "NOVALUE" ? (
          <CoursePicker
            key={`${timetableType}:${term}`}
            term={term}
            timetableType={timetableType}
            addCourse={addCourse}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Select a timetable and term to search for courses.
          </p>
        )}
      </div>
    </BorderBox>
  );
}

CourseOptions.propTypes = {
  term: PropTypes.string.isRequired,
  timetableType: PropTypes.string.isRequired,
  handleTableChange: PropTypes.func.isRequired,
  handleTermChange: PropTypes.func.isRequired,
  addCourse: PropTypes.func.isRequired,
  selectsDisabled: PropTypes.bool,
};

function CoursePicker({ term, timetableType, addCourse }) {
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCourses() {
      try {
        const courses = await getNameList(timetableType, term);
        if (active) setResult({ status: "ready", courses });
      } catch {
        if (active) setResult({ status: "error" });
      }
    }

    void loadCourses();
    return () => {
      active = false;
    };
  }, [term, timetableType, attempt]);

  function retry() {
    setResult({ status: "loading" });
    setAttempt((count) => count + 1);
  }

  async function handleAddCourse(course) {
    if (await addCourse(course)) setValue("");
  }

  if (result.status === "loading") {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-between transition-none"
          disabled
        >
          Search and add a course
          <LoaderCircle
            aria-hidden="true"
            className="ml-2 h-4 w-4 shrink-0 motion-safe:animate-spin"
          />
        </Button>
        <span role="status" className="sr-only">
          Loading courses…
        </span>
      </>
    );
  }

  if (result.status === "error") {
    return (
      <div className="flex min-h-10 items-center justify-between gap-2">
        <p role="alert" className="text-sm text-destructive">
          Couldn’t load courses.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  if (result.status === "ready" && result.courses.length > 0) {
    return (
      <CourseSearchComponent
        courseOptions={result.courses}
        onEnterPress={handleAddCourse}
        value={value}
        setValue={setValue}
      />
    );
  }

  return (
    <p
      role="status"
      className="flex min-h-10 items-center text-sm text-muted-foreground"
    >
      No courses are available for this selection.
    </p>
  );
}

CoursePicker.propTypes = {
  term: PropTypes.string.isRequired,
  timetableType: PropTypes.string.isRequired,
  addCourse: PropTypes.func.isRequired,
};
