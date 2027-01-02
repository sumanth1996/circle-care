// CC-805 AC6: what the website has and the app doesn't yet, under the names each person knows them by. Tapping one opens the
// public site in Safari; nothing is sent with it. A test checks that the website still uses every name here, and that no
// Guardian page is missing. When a later sprint brings a page to the app, its name goes from this list.
export const WEBSITE = "https://circlecare.sumanthbalijepalli.com/";

export const WEB_ONLY: { elder: string[]; guardian: string[] } = {
  elder: [
    "SOS", "Call my person", "Is this a scam?", "Is this really them?", "I could use a hand", "Family chat",
    "My vaccines", "My usual day", "My meals and sleep", "Voice notes", "My medicine chart", "If I go into hospital",
    "My falls", "Who has my spare key", "Errand runs", "Second check on dose changes", "Who left my circle", "Family notices",
    "My weekly goal", "My house notes", "My life story", "My care binder", "My wish list", "Our year together",
    "Dates to remember", "My everyday aids", "Where my papers are", "Ask for a correction", "Care words", "My private notes",
    "My food notes", "How to help me move", "Sitter link", "Who looked this week", "Emergency card", "My advance-care papers",
    "Family safe word", "If the power goes out", "My home", "Text size",
  ],
  guardian: [
    "Health", "Calendar", "Chat", "Approvals", "Shift schedule", "Rota & coverage",
    "Care circle", "Caregiver credentials", "Activity", "Weekly digest", "Help board", "Care supplies",
    "Check-in call", "Weekly call", "Visits", "Standing jobs", "Coming home", "Advance-care papers",
    "Family by text", "Visit questions", "Call log", "What matters to Elder", "Memory aids", "Away mode",
    "Weekly break", "Plan B", "Family decisions", "3-month check", "Care tasks", "Checklists",
    "Scam help", "Family safe word", "Power & weather", "Visit check-ins", "My profile", "My thanks",
    "My week", "Load board", "Search", "Contacts", "Medicine history", "Rides",
    "What pills look like", "Recently deleted", "My weekly check-in", "Calendar feed", "Vaccines", "Elder's usual day",
    "Meals and sleep", "Voice notes", "Medicine chart", "Hospital stay", "Falls", "Spare keys",
    "Swap a visit", "Errand runs", "Second check", "Circle changes", "Announcements", "Weekly goal",
    "Notes & documents", "Emergency card", "Privacy Center", "Settings", "House notes", "Life story",
    "Care binder", "Welcome note", "Wish list", "Our year together", "Photo of the day", "Dates to remember",
    "Everyday aids", "Where papers are kept", "Past recaps", "On call", "Month recap", "While you're there",
    "Week ahead", "Corrections", "Care words", "My notes", "Print today's hand-off", "Food notes",
    "How to help me move", "My rest check", "Circle starters", "Sitter link",
  ],
};
