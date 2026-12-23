import Std

namespace BrockTimetable

structure Meeting where
  days : List Char
  startMinute : Nat
  endMinute : Nat
  startDate : Nat
  endDate : Nat
  startDay : Nat
  endDay : Nat
  deriving DecidableEq, Repr

structure CourseOption where
  index : Nat
  courseCode : String
  meetings : List Meeting
  deriving DecidableEq, Repr

abbrev Catalog := List (List CourseOption)
abbrev Timetable := List CourseOption

-- Unix day zero was Thursday.
private def weekday (day : Nat) : Char :=
  "UMTWRFS".toList[(day + 4) % 7]?.getD ' '

private def firstOverlapDay (a b : Meeting) (offset : Nat) : Nat :=
  max a.startDay b.startDay + offset

/-- Clock intervals are half-open. Date ranges include both endpoints. -/
def Overlap (a b : Meeting) : Prop :=
  a.startMinute < b.endMinute ∧ b.startMinute < a.endMinute ∧
    a.startDate ≤ b.endDate ∧ b.startDate ≤ a.endDate ∧
    ∃ offset ∈ List.range 7,
      firstOverlapDay a b offset ≤ min a.endDay b.endDay ∧
      weekday (firstOverlapDay a b offset) ∈ a.days ∧
      weekday (firstOverlapDay a b offset) ∈ b.days

def overlaps (a b : Meeting) : Bool :=
  decide (a.startMinute < b.endMinute) &&
    decide (b.startMinute < a.endMinute) &&
    decide (a.startDate ≤ b.endDate) &&
    decide (b.startDate ≤ a.endDate) &&
    (List.range 7).any (fun offset =>
      let day := firstOverlapDay a b offset
      decide (day ≤ min a.endDay b.endDay) &&
        a.days.contains (weekday day) && b.days.contains (weekday day))

@[simp] theorem overlaps_iff (a b : Meeting) : overlaps a b = true ↔ Overlap a b := by
  simp [overlaps, Overlap, Bool.and_eq_true, List.any_eq_true, and_assoc]

private theorem overlaps_eq_false_iff (a b : Meeting) :
    overlaps a b = false ↔ ¬ Overlap a b := by
  cases h : overlaps a b <;> simp [h, ← overlaps_iff]

def Compatible (a b : CourseOption) : Prop :=
  ∀ x ∈ a.meetings, ∀ y ∈ b.meetings, ¬ Overlap x y

private def compatible (a b : CourseOption) : Bool :=
  a.meetings.all (fun x => b.meetings.all (fun y => !overlaps x y))

private theorem compatible_iff (a b : CourseOption) :
    compatible a b = true ↔ Compatible a b := by
  simp [compatible, Compatible, List.all_eq_true, overlaps_eq_false_iff]

private def noInternalClashes : List Meeting → Bool
  | [] => true
  | first :: rest => rest.all (fun other => !overlaps first other) && noInternalClashes rest

private theorem noInternalClashes_iff (meetings : List Meeting) :
    noInternalClashes meetings = true ↔ meetings.Pairwise (fun x y => ¬ Overlap x y) := by
  induction meetings with
  | nil => simp [noInternalClashes]
  | cons first rest ih =>
    simp [noInternalClashes, Bool.and_eq_true, List.all_eq_true, List.pairwise_cons,
      overlaps_eq_false_iff, ih]

/-- Exactly one option from each group, in the supplied course order. -/
def Selects : Catalog → Timetable → Prop
  | [], timetable => timetable = []
  | _ :: _, [] => False
  | group :: rest, option :: tail => option ∈ group ∧ Selects rest tail

/-- Every selected option is internally valid and agrees with every other option. -/
def ConflictFree : Timetable → Prop
  | [] => True
  | option :: tail =>
    option.meetings.Pairwise (fun x y => ¬ Overlap x y) ∧
      (∀ other ∈ tail, Compatible option other) ∧ ConflictFree tail

private def canPrepend (option : CourseOption) (tail : Timetable) : Bool :=
  noInternalClashes option.meetings && tail.all (compatible option)

private theorem canPrepend_iff (option : CourseOption) (tail : Timetable) :
    canPrepend option tail = true ↔
      option.meetings.Pairwise (fun x y => ¬ Overlap x y) ∧
        (∀ other ∈ tail, Compatible option other) := by
  simp [canPrepend, Bool.and_eq_true, List.all_eq_true, noInternalClashes_iff, compatible_iff]

/-- Executable reference search. It computes valid suffixes and extends them in catalog order. -/
def solve : Catalog → List Timetable
  | [] => [[]]
  | group :: rest =>
    let suffixes := solve rest
    group.flatMap fun option =>
      (suffixes.filter (canPrepend option)).map (option :: ·)

/-- Soundness and completeness for every finite catalog of eligible options. -/
theorem mem_solve_iff (catalog : Catalog) (timetable : Timetable) :
    timetable ∈ solve catalog ↔ Selects catalog timetable ∧ ConflictFree timetable := by
  induction catalog generalizing timetable with
  | nil =>
    cases timetable <;> simp [solve, Selects, ConflictFree]
  | cons group rest ih =>
    cases timetable with
    | nil => simp [solve, Selects, List.mem_flatMap, List.mem_map]
    | cons option tail =>
      rw [solve, List.mem_flatMap]
      constructor
      · rintro ⟨choice, hChoice, hMap⟩
        obtain ⟨suffix, hFilter, hEq⟩ := List.mem_map.mp hMap
        rw [← hEq]
        obtain ⟨hSuffix, hPrepend⟩ := List.mem_filter.mp hFilter
        obtain ⟨hSelects, hFree⟩ := (ih suffix).mp hSuffix
        obtain ⟨hInternal, hCompatible⟩ := (canPrepend_iff choice suffix).mp hPrepend
        exact ⟨⟨hChoice, hSelects⟩, hInternal, hCompatible, hFree⟩
      · rintro ⟨⟨hChoice, hSelects⟩, hInternal, hCompatible, hFree⟩
        refine ⟨option, hChoice, List.mem_map.mpr ⟨tail, ?_, rfl⟩⟩
        exact List.mem_filter.mpr
          ⟨(ih tail).mpr ⟨hSelects, hFree⟩, (canPrepend_iff option tail).mpr ⟨hInternal, hCompatible⟩⟩

theorem solve_sound {catalog : Catalog} {timetable : Timetable}
    (h : timetable ∈ solve catalog) : ConflictFree timetable :=
  ((mem_solve_iff catalog timetable).mp h).2

theorem solve_complete {catalog : Catalog} {timetable : Timetable}
    (hSelects : Selects catalog timetable) (hFree : ConflictFree timetable) :
    timetable ∈ solve catalog :=
  (mem_solve_iff catalog timetable).mpr ⟨hSelects, hFree⟩

private def allSelections : Catalog → List Timetable
  | [] => [[]]
  | group :: rest =>
    let suffixes := allSelections rest
    group.flatMap fun option => suffixes.map (option :: ·)

private theorem mem_allSelections_iff (catalog : Catalog) (timetable : Timetable) :
    timetable ∈ allSelections catalog ↔ Selects catalog timetable := by
  induction catalog generalizing timetable with
  | nil => simp [allSelections, Selects]
  | cons group rest ih =>
    cases timetable with
    | nil => simp [allSelections, Selects, List.mem_flatMap, List.mem_map]
    | cons option tail =>
      rw [allSelections, List.mem_flatMap]
      constructor
      · rintro ⟨choice, hChoice, hMap⟩
        obtain ⟨suffix, hSuffix, hEq⟩ := List.mem_map.mp hMap
        rw [← hEq]
        exact ⟨hChoice, (ih suffix).mp hSuffix⟩
      · rintro ⟨hChoice, hSuffix⟩
        exact ⟨option, hChoice, List.mem_map.mpr ⟨tail, (ih tail).mpr hSuffix, rfl⟩⟩

/-- Count overlapping pairs of meetings that belong to different courses. -/
def crossConflictCount : Timetable → Nat
  | [] => 0
  | first :: rest =>
    crossConflictCount rest + (rest.foldl (init := 0) fun total other =>
      if first.courseCode == other.courseCode then total
      else
        total + (first.meetings.foldl (init := 0) fun count meeting =>
          count + (other.meetings.filter (overlaps meeting)).length))

/-- Keep each group's original order while removing options with internal clashes. -/
def internallyCompatibleCatalog (catalog : Catalog) : Catalog :=
  catalog.map fun group => group.filter fun option => noInternalClashes option.meetings

private def positiveSelections (catalog : Catalog) : List Timetable :=
  (allSelections (internallyCompatibleCatalog catalog)).filter fun timetable =>
    decide (0 < crossConflictCount timetable)

private theorem mem_positiveSelections_iff (catalog : Catalog) (timetable : Timetable) :
    timetable ∈ positiveSelections catalog ↔
      Selects (internallyCompatibleCatalog catalog) timetable ∧
        0 < crossConflictCount timetable := by
  simp [positiveSelections, List.mem_filter, mem_allSelections_iff]

/-- All internally compatible ties at the lowest positive cross-course clash count. -/
def leastConflicting (catalog : Catalog) : List Timetable :=
  let candidates := positiveSelections catalog
  match (candidates.map crossConflictCount).min? with
  | none => []
  | some minimum => candidates.filter fun timetable => crossConflictCount timetable == minimum

/-- Fallback includes every internally compatible positive-score tie at the global minimum. -/
theorem mem_leastConflicting_iff (catalog : Catalog) (timetable : Timetable) :
    timetable ∈ leastConflicting catalog ↔
      Selects (internallyCompatibleCatalog catalog) timetable ∧ 0 < crossConflictCount timetable ∧
      ∀ other, Selects (internallyCompatibleCatalog catalog) other → 0 < crossConflictCount other →
        crossConflictCount timetable ≤ crossConflictCount other := by
  unfold leastConflicting
  dsimp only
  cases hMin : ((positiveSelections catalog).map crossConflictCount).min? with
  | none =>
    constructor
    · simp
    · rintro ⟨hSelects, hPositive, _⟩
      have hMember : crossConflictCount timetable ∈
          (positiveSelections catalog).map crossConflictCount :=
        List.mem_map.mpr ⟨timetable, (mem_positiveSelections_iff catalog timetable).mpr
          ⟨hSelects, hPositive⟩, rfl⟩
      simp [List.min?_eq_none_iff.mp hMin] at hMember
  | some minimum =>
    obtain ⟨hMinMember, hMinimum⟩ := List.min?_eq_some_iff'.mp hMin
    simp only [List.mem_filter, beq_iff_eq]
    constructor
    · rintro ⟨hMember, hScore⟩
      obtain ⟨hSelects, hPositive⟩ := (mem_positiveSelections_iff catalog timetable).mp hMember
      refine ⟨hSelects, hPositive, fun other hOther hOtherPositive => ?_⟩
      rw [hScore]
      exact hMinimum _ (List.mem_map.mpr ⟨other,
        (mem_positiveSelections_iff catalog other).mpr ⟨hOther, hOtherPositive⟩, rfl⟩)
    · rintro ⟨hSelects, hPositive, hOptimal⟩
      have hMember := (mem_positiveSelections_iff catalog timetable).mpr ⟨hSelects, hPositive⟩
      obtain ⟨other, hOtherMember, hOtherScore⟩ := List.mem_map.mp hMinMember
      obtain ⟨hOther, hOtherPositive⟩ := (mem_positiveSelections_iff catalog other).mp hOtherMember
      refine ⟨hMember, Nat.le_antisymm ?_ (hMinimum _ (List.mem_map.mpr ⟨timetable, hMember, rfl⟩))⟩
      rw [← hOtherScore]
      exact hOptimal other hOther hOtherPositive

end BrockTimetable
