import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Link, useLocation } from "react-router-dom";
import { trackPageView } from "@/lib/metrics";
import { NavbarComponent } from "@/components/guide";
import FooterComponent from "@/components/sitewide/FooterComponent";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { ChevronDown, ChevronUp } from "lucide-react";
import { usePageMeta } from "@/lib/usePageMeta";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const GUIDE_TITLE = "Brock Course Registration Guide | Brock Visual TimeTable";

function GuideImage({ src, alt }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Enlarge image: ${alt}`}
          className="group block w-full rounded-md border border-border p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src={src} alt={alt} className="h-auto w-full" />
          <span className="mt-2 block text-xs text-muted-foreground group-hover:text-foreground">
            Tap to enlarge
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-6xl p-3 sm:p-5">
        <DialogHeader>
          <DialogTitle>{alt}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[78vh] overflow-auto">
          <img
            src={src}
            alt={alt}
            className="h-auto min-w-[640px] w-full object-contain sm:min-w-0 sm:max-w-full"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

GuideImage.propTypes = {
  src: PropTypes.string.isRequired,
  alt: PropTypes.string.isRequired,
};

function GuidePage() {
  const location = useLocation();
  usePageMeta({
    title: GUIDE_TITLE,
    description:
      "A student-written guide to finding Brock University courses, understanding course codes, planning a timetable, and preparing for registration.",
    url: "https://brocktimetable.com/guide",
  });

  useEffect(() => {
    trackPageView({
      page: "Guide",
      title: GUIDE_TITLE,
    });
  }, []);

  const [openCourseCode, setOpenCourseCode] = useState(false);
  const [openAndOr, setOpenAndOr] = useState(false);
  const [openTermSpecific, setOpenTermSpecific] = useState(false);
  const [openContextCredits, setOpenContextCredits] = useState(false);
  const [openElectiveCredits, setOpenElectiveCredits] = useState(false);

  const Disclosure = ({ title, open, onOpenChange, children }) => (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div className="overflow-hidden rounded-md border border-border">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between bg-card px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/40"
          >
            <span>{title}</span>
            {open ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="space-y-3 px-4 py-3 text-sm text-muted-foreground">
            {children}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );

  Disclosure.propTypes = {
    title: PropTypes.string.isRequired,
    open: PropTypes.bool.isRequired,
    onOpenChange: PropTypes.func.isRequired,
    children: PropTypes.node.isRequired,
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-3 sm:px-5">
        <NavbarComponent />
        <div className="mx-auto w-full max-w-[960px] px-2 py-4 sm:px-4">
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-semibold">
                Guide to Course Registration
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                A student-written walkthrough for finding required courses,
                building a timetable, and registering at Brock. We use a
                first-year Computer Science co-op schedule as the example; the
                same steps apply to other programs.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold">Requirements</h2>
              <p className="text-sm text-muted-foreground">
                Make sure you&apos;ve{" "}
                <a
                  href="https://discover.brocku.ca/next-steps/#activate-your-portal"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-4"
                >
                  activated
                </a>{" "}
                your Brock email account at least 24 hours in advance and have
                your email and password ready. You will need to log in to your
                student portal to register for courses.
              </p>
            </div>

            <Separator />

            <div className="space-y-3">
              <h2 className="text-lg font-semibold">
                Step 1: Find Your Courses
              </h2>
              <p className="text-sm text-muted-foreground">
                The first step to course registration is finding the courses you
                want to take. Go to the{" "}
                <a
                  href="https://calendar.brocku.ca/content.php?catoid=10&navoid=245"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-4"
                >
                  Brock University Course Calendar
                </a>{" "}
                and select your year, then program from the Table of Contents.
                Scroll down to find your specific program and the courses you
                need to take. You should see something similar to the image
                below.
              </p>
              <GuideImage
                src="/guide/course-calendar.png"
                alt="Course Calendar"
              />
              <p className="text-sm text-muted-foreground">
                This is a list of all the courses you will need to take for a
                given year. Above, you can see the courses required for a
                first-year computer science co-op student. Let&apos;s break down
                everything you see here:
              </p>

              <div className="space-y-3">
                <Disclosure
                  title="Course Code"
                  open={openCourseCode}
                  onOpenChange={setOpenCourseCode}
                >
                  <p>
                    The course code is a unique identifier for each course.
                    Let&apos;s use <strong>COSC 1P02</strong> as an example. It
                    is made up of 4 distinct parts:
                  </p>
                  <ol className="list-decimal space-y-1 pl-5">
                    <li>
                      COSC is the department acronym, meaning Computer Science.
                    </li>
                    <li>1 shows the year level (1 = first year).</li>
                    <li>
                      P tells the credit value (P = 0.5 credit, F = 1.0 credit).
                    </li>
                    <li>02 is the unique course number in the department.</li>
                  </ol>
                </Disclosure>
                <Disclosure
                  title="AND vs OR"
                  open={openAndOr}
                  onOpenChange={setOpenAndOr}
                >
                  <p>
                    Notice how some courses have <strong>AND</strong> and others
                    have <strong>OR</strong> between them. Looking at the image
                    above, you can see that{" "}
                    <strong>COSC 1P02 AND COSC 1P03</strong> are required. This
                    means you must take both courses. In the case of these
                    courses, COSC 1P02 is a prerequisite for COSC 1P03. Assuming
                    you are a first-year student, you will need to take COSC
                    1P02 in the Fall term and COSC 1P03 in the Winter term.
                  </p>
                  <p>
                    On the other hand, <strong>COSC 1P50 OR COSC 1P71</strong>{" "}
                    are required. This means you only need to take one of the
                    two courses. You can choose to take COSC 1P50 or COSC 1P71
                    in first year. Both courses are not required.
                  </p>
                </Disclosure>
                <Disclosure
                  title="Term-specific Courses"
                  open={openTermSpecific}
                  onOpenChange={setOpenTermSpecific}
                >
                  <p>
                    In the example above, you can see that SCIE 0N90 is a
                    term-specific course. This means that you can only take this
                    course in the Winter term. You will need to plan your
                    schedule accordingly to ensure you can take this course.
                  </p>
                  <p>
                    SCIE 0N90 is also a 0-credit course that you take on top of
                    your regular load, often something like co-op preparation or
                    skills workshops. It doesn&apos;t count toward your degree
                    credits, but many programs still require it.
                  </p>
                </Disclosure>
                <Disclosure
                  title="Context Credits"
                  open={openContextCredits}
                  onOpenChange={setOpenContextCredits}
                >
                  <p>
                    Context credits are courses that are required to give you a
                    broader understanding of different fields. At Brock, you
                    need to complete 1.0 context credit in Humanities, Social
                    Sciences, and Sciences. In specific programs (such as
                    Computer Science), you may not need to take one or more of
                    these context credits, as they would be included in your
                    required courses already. You can find the list of courses
                    that fulfill these requirements{" "}
                    <a
                      href="https://brocku.ca/webcal/2024/undergrad/areg.html#sec29"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline underline-offset-4"
                    >
                      here
                    </a>
                    .
                  </p>
                </Disclosure>
                <Disclosure
                  title="Elective Credits"
                  open={openElectiveCredits}
                  onOpenChange={setOpenElectiveCredits}
                >
                  <p>
                    Elective credits are courses that you can choose freely from
                    any department. These allow you to explore other areas of
                    interest and can be used to fulfill additional requirements
                    or personal interests. Be sure to verify that you meet the
                    requirements for the elective credits you want to take.
                  </p>
                </Disclosure>
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <h2 className="text-lg font-semibold">
                Step 2: Create your Timetable
              </h2>
              <p className="text-sm text-muted-foreground">
                Once you have found the courses you need to take, you can start
                planning your timetable. You can use the{" "}
                <Link
                  className="text-primary underline underline-offset-4"
                  to={location.state?.generatorLocation || "/"}
                >
                  Brock Visual TimeTable
                </Link>{" "}
                to create your timetable. Simply input your courses, and the
                generator will create all possible timetables for you. You can
                then choose the timetable that works best for you.
              </p>
              <p className="text-sm text-muted-foreground">
                When adding courses to the generator, ensure that you are adding
                the course for the correct term. You can do this by adding
                D(number), where number is the term number. For fall and winter
                terms:
              </p>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>
                  D1 is for 8 month courses, spanning from September to April.
                </li>
                <li>
                  D2 is for fall courses, spanning from September to December.
                </li>
                <li>
                  D3 is for winter courses, spanning from January to April.
                </li>
              </ol>
              <p className="text-sm text-muted-foreground">
                The durations used for spring &amp; summer courses are
                different. You can find the duration for each course in the{" "}
                <a
                  href="https://brocku.ca/guides-and-timetables/timetables/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-4"
                >
                  timetable
                </a>
                .
              </p>
              <p className="text-xs text-muted-foreground">
                <strong>Before registering:</strong> This student-built tool is
                not affiliated with Brock University. Check your final timetable
                against official Brock information.
              </p>
              <GuideImage
                src="/guide/example-timetable.png"
                alt="Example timetable"
              />
              <p className="text-sm text-muted-foreground">
                This is an example of a timetable generated using the Brock
                Visual TimeTable. You can see I&apos;ve decided to take COSC
                1P02, COSC 1P71, MATH 1P66, and ECON 1P92 in the Fall term, and
                FILM 1F94 as an 8 month course. FILM 1F94 fills the context
                credit for Humanities, and ECON 1P92 fills half of the context
                credit for Social Sciences.
              </p>
              <p className="text-sm text-muted-foreground">
                You can also see that I&apos;ve blocked out every day from 7:00
                PM to 11:00 PM. This prevents the generator from scheduling any
                courses during this time. This is useful if you have other
                commitments during this time (e.g. work, volunteering, or
                sleeping in!).
              </p>
              <p className="text-sm text-muted-foreground">
                You can also pin specific course sections by clicking them in
                the calendar. When a section is pinned, the generator will only
                show timetables that include that section — useful if you want a
                particular lecture time, tutorial, or lab slot. Click a pinned
                section again to unpin it.
              </p>
              <GuideImage
                src="/guide/pinned-classes.png"
                alt="Pinned course sections in the timetable"
              />
            </div>

            <Separator />

            <div className="space-y-3">
              <h2 className="text-lg font-semibold">
                Step 3: Register for Courses
              </h2>
              <p className="text-sm text-muted-foreground">
                Once you have created your timetable, you can start registering
                for courses. Log in to your{" "}
                <a
                  href="https://my.brocku.ca/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline underline-offset-4"
                >
                  student portal
                </a>{" "}
                and navigate to the course registration page (left side, about
                half way down the screen).
              </p>
              <GuideImage
                src="/guide/student-dashboard.png"
                alt="Student portal dashboard"
              />
              <p className="text-sm text-muted-foreground">
                You can then select the term you want to register for and input
                the course codes for the courses you want to take. Make sure you
                add the correct components (e.g. lecture, tutorial, lab) for
                each course.
              </p>
              <p className="text-sm text-muted-foreground">
                Once you add a course, it will show up in the &quot;List Of
                Registered Courses for Current Registration Period&quot; list at
                the bottom of the page. The course will be automatically saved,
                so once it&apos;s added, you&apos;re good to go!
              </p>
            </div>
          </div>
        </div>
        <FooterComponent />
      </div>
    </div>
  );
}

export default GuidePage;
