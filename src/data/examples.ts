// Sprint 57, CC-536: examples on Guardian's empty screens. These are fixed sample lines that ship with the app. They
// are shown marked "Example", never saved, and close when Guardian taps "Add my own".

export type ExampleList = "tasks" | "notes" | "calendar" | "contacts";

export interface ExampleSet {
  /** One line on what the screen is for. */
  purpose: string;
  items: { title: string; detail: string }[];
}

export const SEE_EXAMPLE = "See an example";
export const ADD_MY_OWN = "Add my own";
export const EXAMPLE_TAG = "Example";

export const EXAMPLES: Record<ExampleList, ExampleSet> = {
  tasks: {
    purpose: "Care tasks are the everyday jobs that keep Elder's day steady, with who does each one.",
    items: [
      { title: "Morning walk to the mailbox", detail: "Every day at 9:30 AM, with Caregiver" },
      { title: "Water the plants", detail: "Mondays and Thursdays at 4:00 PM, with Family member" },
      { title: "Lay out tomorrow's clothes", detail: "Every day at 7:00 PM, with Elder" },
    ],
  },
  notes: {
    purpose: "Notes keep the circle up to date, so nobody has to ask twice.",
    items: [
      { title: "Elder enjoyed the garden today", detail: "Shared with everyone" },
      { title: "The new shoes rub a little on the left heel", detail: "Shared with everyone" },
    ],
  },
  calendar: {
    purpose: "The calendar holds visits and appointments, so everyone knows what's coming.",
    items: [
      { title: "Eye check with Dr. Rivera", detail: "Tuesday at 10:00 AM, Guardian drives" },
      { title: "Pharmacy pick-up", detail: "Friday at 2:00 PM" },
    ],
  },
  contacts: {
    purpose: "Contacts keep the people who help Elder one tap away.",
    items: [
      { title: "Dr. Rivera, family doctor", detail: "(555) 010-0142" },
      { title: "Corner Pharmacy", detail: "(555) 010-0178" },
    ],
  },
};
