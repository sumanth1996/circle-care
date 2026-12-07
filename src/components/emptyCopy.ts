// Sprint 42, CC-336: what each empty list says. One sentence on what goes there, then either the one action that adds
// the first item or, for someone who can't add, who does. Kept apart from the pages so the words can be checked in
// unit tests and reused by any screen that shows the same list.

export type EmptyList = "meds" | "routines" | "appointments" | "day" | "notes" | "docs" | "chat" | "chatElder" | "approvals" | "shifts";

export interface EmptyWords {
  /** One sentence: what goes here. */
  text: string;
  /** The button's words, for someone who can add. Approvals have none: requests come from other people. */
  action?: string;
  /** Who adds items, for someone who can't. */
  whoCanAdd: string;
}

export const EMPTY: Record<EmptyList, EmptyWords> = {
  meds: { text: "Elder's medicines and when to take them go here.", action: "Add a medicine", whoCanAdd: "Guardian adds medicines." },
  routines: { text: "Daily routines, like a morning walk or a glass of water, go here.", action: "Add a routine", whoCanAdd: "Guardian adds routines." },
  appointments: { text: "Doctor visits, lab tests and pharmacy refills go here.", action: "Add an appointment", whoCanAdd: "Guardian adds appointments." },
  day: { text: "No appointments on this day.", action: "Add an appointment", whoCanAdd: "Guardian adds appointments." },
  notes: { text: "Updates shared with Elder's circle go here.", action: "Write the first note", whoCanAdd: "Guardian, Family member and Caregiver on shift add notes." },
  docs: { text: "Care plans, discharge summaries and other documents go here.", action: "Upload a document", whoCanAdd: "Guardian and Caregiver upload documents." },
  chat: { text: "Messages with Elder's family go here.", action: "Write the first message", whoCanAdd: "Elder and Guardian add people to the family chat." },
  chatElder: { text: "Messages with your family go here.", action: "Send a message", whoCanAdd: "Guardian adds people to the family chat." },
  approvals: { text: "Nothing to approve right now.", whoCanAdd: "Requests from Caregiver and Family member wait here for you." },
  shifts: { text: "Your rota shifts for the next two weeks go here.", whoCanAdd: "Guardian plans the rota." },
};

/**
 * The words for an empty list, for someone who can or can't add to it. Someone who can add gets the action and no
 * note; someone who can't gets the note and no action (CC-336 criterion 2). A list with no action, such as
 * Approvals, always shows its note.
 */
export function emptyCopy(list: EmptyList, canAdd: boolean): { text: string; action?: string; whoCanAdd?: string } {
  const w = EMPTY[list];
  return canAdd && w.action ? { text: w.text, action: w.action } : { text: w.text, whoCanAdd: w.whoCanAdd };
}
