import BrockTimetable
import Lean

open Lean BrockTimetable

private structure RawMeeting where
  days : String
  time : String
  startDate : String
  endDate : String
  startDay : Option Nat
  endDay : Option Nat
  deriving FromJson

private structure RawOption where
  courseCode : String
  meetings : List RawMeeting
  deriving FromJson

private structure Request where
  groups : List (List RawOption)
  includeFallback : Bool
  deriving FromJson

private structure Response where
  valid : List (List Nat)
  fallback : List (List Nat)
  deriving ToJson

private def compact (text : String) : String :=
  String.mk (text.toList.filter fun c => !c.isWhitespace)

private def parseClock (text : String) : Except String Nat := do
  let some clock := text.toNat? | throw s!"Invalid meeting time {text}"
  if (text.length == 3 || text.length == 4) && clock / 100 ≤ 24 && clock % 100 < 60 &&
      (clock / 100 != 24 || clock % 100 == 0) then
    return clock / 100 * 60 + clock % 100
  throw s!"Invalid meeting time {text}"

private def parseMeeting (row : RawMeeting) : Except String (Option Meeting) := do
  let time := String.mk (row.time.toList.dropWhile Char.isWhitespace)
  let time := compact (if time.startsWith "SYN" || time.startsWith "HYF" then
    time.drop 3 else time)
  -- The feed uses blank or alphabetic labels for sections without a timed meeting.
  if time.isEmpty || time.toList.any Char.isAlpha then return none
  let [startTime, endTime] := time.splitOn "-" | throw s!"Invalid meeting interval {row.time}"
  let startMinute ← parseClock startTime
  let endMinute ← parseClock endTime
  let some startDate := row.startDate.toNat? | throw s!"Invalid start date {row.startDate}"
  let some endDate := row.endDate.toNat? | throw s!"Invalid end date {row.endDate}"
  let some startDay := row.startDay | throw s!"Missing Toronto day for {row.startDate}"
  let some endDay := row.endDay | throw s!"Missing Toronto day for {row.endDate}"
  let days := (compact row.days).toList
  unless days.all (fun day => "MTWRFSU".contains day) do
    throw s!"Invalid meeting days {row.days}"
  unless startMinute < endMinute && startDate ≤ endDate do
    throw s!"Invalid meeting interval {row.time} on {row.startDate}–{row.endDate}"
  return some { days, startMinute, endMinute, startDate, endDate, startDay, endDay }

#guard match parseMeeting {
  days := "M WR", time := " SYN 1900 - 2000", startDate := "1799038800", endDate := "1806638400"
  startDay := some 20822, endDay := some 20910
} with
  | .ok (some meeting) => meeting.days == ['M', 'W', 'R'] && meeting.startMinute == 1140
  | _ => false

#guard match parseMeeting {
  days := "", time := "ASY", startDate := "", endDate := "", startDay := none, endDay := none
} with
  | .ok none => true
  | _ => false

private def prepareGroup (group : List RawOption) : Except String (List CourseOption) :=
  group.zipIdx.mapM fun (option, index) => do
    let meetings ← option.meetings.mapM parseMeeting
    return { index, courseCode := option.courseCode, meetings := meetings.filterMap id }

private def runRequest (request : Request) : Except String Response := do
  let catalog ← request.groups.mapM prepareGroup
  let valid := solve catalog
  let fallback := if request.includeFallback && valid.isEmpty then leastConflicting catalog else []
  let indices := List.map (List.map CourseOption.index)
  return { valid := indices valid, fallback := indices fallback }

def main : IO Unit := do
  let stdin ← IO.getStdin
  let mut input := ""
  repeat
    let line ← stdin.getLine
    if line.isEmpty then break
    input := input ++ line
  match Json.parse input >>= fromJson? >>= runRequest with
  | .error message => throw <| IO.userError message
  | .ok response => IO.println (toJson response).compress
