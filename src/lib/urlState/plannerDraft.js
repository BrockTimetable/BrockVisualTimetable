const DRAFT_KEY = "brock-timetable:planner-draft";

export function getInitialPlan() {
  const urlState = new URLSearchParams(window.location.search).get("s");
  if (urlState !== null) return { source: "share", encoded: urlState };

  try {
    const encoded = window.localStorage.getItem(DRAFT_KEY);
    if (encoded !== null) return { source: "draft", encoded };
  } catch {
    // Some browser settings disable local storage.
  }
  return null;
}

export function savePlannerDraft(encoded) {
  try {
    if (encoded === null) window.localStorage.removeItem(DRAFT_KEY);
    else window.localStorage.setItem(DRAFT_KEY, encoded);
    return true;
  } catch {
    return false;
  }
}
