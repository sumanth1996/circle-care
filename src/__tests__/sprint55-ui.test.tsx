// Sprint 55 screens, drawn without a browser on the clearly labelled dummy profiles.
// tests/e2e/sprint55.py presses the buttons in a real browser.
import { describe, it, expect } from "vitest";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { seed, GUARDIAN, ELDER, FAMILY, CAREGIVER } from "../data/demo";
import { evaluate } from "../data/store";
import { StoreCtx } from "../data/storeContext";
import { AccountProvider } from "../data/account";
import { ToastProvider } from "../components/ui";
import { clock, todayOf } from "../data/selectors";
import { addDays, minutesOfDay, toMin, ymd } from "../lib/time";
import * as wish from "../data/wishList";
import * as recap from "../data/yearRecap";
import * as nt from "../data/notToday";
import * as vm from "../data/visitMessages";
import { addVisit } from "../data/visits";
import type { Persona, State } from "../data/types";
import { S55Page } from "../components/sprint55";
import {
  CountdownMessage, ElderNotToday, ElderPhotoOfDay, ElderQuietWeekday, ElderVoiceSettings, HeldVisitNotes, StartersCard, VisitChecks, VisitChips,
} from "../components/s55Widgets";
import { ElderNextVisit } from "../components/sprint50";
import { S55_FOR, S55_PATHS } from "../components/s55Paths";
import { s55Items } from "../components/s55Menu";
import { GUARDIAN_TOOLS } from "../components/guardianMenu";
import { ROLE_ROUTES } from "../components/demoTour/roleSwitch";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();

const noon = (persona: Persona) => {
  const s = seed();
  s.clockOffsetMin += toMin("12:00") - minutesOfDay(clock(s));
  evaluate(s);
  s.persona = persona;
  s.signedIn[persona] = true;
  return s;
};
const december = (persona: Persona) => {
  const s = noon(persona);
  const now = clock(s);
  const target = new Date(now);
  target.setMonth(11);
  s.clockOffsetMin += Math.round((target.getTime() - now.getTime()) / 60000);
  return s;
};
const idOf = (p: Persona) => ({ elder: ELDER, guardian: GUARDIAN, caregiver: CAREGIVER, family: FAMILY })[p];
const day = (s: State, n: number) => ymd(addDays(new Date(`${todayOf(s)}T12:00:00`), n));

function draw(s: State, el: ReactElement, path = "/app") {
  const inner = createElement(StoreCtx.Provider, { value: { state: s, me: idOf(s.persona ?? "guardian"), actions: new Proxy({}, { get: () => () => undefined }) } as never }, el);
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(AccountProvider, null, createElement(ToastProvider, null, inner))),
  );
}
const page = (s: State, path: (typeof S55_PATHS)[number]) => text(draw(s, createElement(S55Page, { path })));

describe("Sprint 55 pages, menus and styles", () => {
  it("draws every page for every persona that has it", () => {
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S55_FOR[p]) {
        const html = draw(december(p), createElement(S55Page, { path }));
        expect(html, `${p} ${path}`).toContain("<h1>");
      }
    }
  });

  it("lists the pages each persona may open, as real routes, in the role switch and the accessibility run", () => {
    expect(Object.keys(GUARDIAN_TOOLS)).toEqual(expect.arrayContaining(S55_PATHS.map((p) => `/app/guardian/${p}`)));
    for (const p of ["family", "caregiver", "elder"] as const) expect(s55Items(p).length).toBe(S55_FOR[p].length);
    const app = read("src/App.tsx");
    const a11y = read("tests/e2e/a11y.py");
    for (const p of ["elder", "guardian", "family", "caregiver"] as const) {
      for (const path of S55_FOR[p]) {
        expect(app, `${p} ${path}`).toContain(`<S55Page path="${path}" />`);
        expect(ROLE_ROUTES[p]).toContain(path);
        expect(a11y).toContain(`"/app/${p}/${path}"`);
      }
    }
    expect(S55_FOR.caregiver).not.toContain("wishes");
  });

  it("styles with tokens only, loads with the app, and has a browser test in the workflow", () => {
    const css = read("src/components/sprint55.css");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(read("src/appStyles.ts")).toContain("./components/sprint55.css");
    const wf = read(".github/workflows/browser-tests.yml");
    expect(wf).toContain("Holiday Together (sprint55.py)");
    expect(wf.indexOf("sprint55.py")).toBeGreaterThan(wf.indexOf("sprint54.py"));
  });

  it("never uses the safe word or emoji in Sprint 55 copy", () => {
    for (const f of ["src/components/sprint55.tsx", "src/components/s55Widgets.tsx", "src/data/wishList.ts", "src/data/notToday.ts", "src/data/datesToRemember.ts", "src/data/photoOfDay.ts"]) {
      const src = read(f);
      expect(src.toLowerCase(), f).not.toContain("kettle");
      expect(src, f).not.toMatch(/\p{Extended_Pictographic}/u);
    }
    const seed55 = read("src/data/demo.ts").split("export function sprint55Seed")[1];
    expect(seed55.toLowerCase()).not.toContain("kettle");
    expect(seed55).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

/* ---------------- CC-369, CC-370 ---------------- */

describe("CC-369: the wish list on screen", () => {
  it("Elder writes wishes and Please don't notes, with no price, shop link or payment field", () => {
    const html = draw(noon("elder"), createElement(S55Page, { path: "wishes" }));
    const t = text(html);
    expect(t).toContain("My wish list");
    expect(t).toContain("Please don't");
    expect(t).toContain("Large-print crossword books");
    expect(html).not.toMatch(/type="(number|url)"|name="(price|link|card)"/i);
    expect(t).not.toMatch(/\$|price:|payment|checkout/i);
  });

  it("family sees both lists and can tap I'll get this; a claimed wish shows only Taken", () => {
    const t = page(noon("guardian"), "wishes");
    expect(t).toContain("Please don't buy more candles");
    expect(t).toContain("I'll get this");
    expect(t).toContain(wish.TAKEN);
    expect(t).not.toContain("Family member");
    const f = page(noon("family"), "wishes");
    expect(f).toContain(wish.MINE);
    expect(f).toContain("Let it go");
  });

  it("Elder never sees who claimed, or that a wish is taken", () => {
    const t = page(noon("elder"), "wishes");
    expect(t).not.toContain(wish.TAKEN);
    expect(t).not.toContain(wish.MINE);
    expect(t).not.toContain("Family member");
    expect(t).not.toContain("I'll get this");
  });
});

describe("CC-370: Guardian's suggestion on screen", () => {
  it("shows to Elder as Suggested by Guardian with Accept and No thanks", () => {
    const t = page(noon("elder"), "wishes");
    expect(t).toContain(wish.SUGGESTED_BY);
    expect(t).toContain("Accept");
    expect(t).toContain("No thanks");
  });

  it("Guardian can suggest a safety item, and sees a neutral note after No thanks", () => {
    const s = noon("guardian");
    expect(page(s, "wishes")).toContain("A night light for the hallway");
    wish.answerSuggestion(s, ELDER, "wish-demo-4", false);
    const t = page(s, "wishes");
    expect(t).toContain(wish.DECLINED_NOTE);
    expect(t).toContain("Suggest to Elder");
    expect(page(noon("family"), "wishes")).not.toContain("Suggest to Elder");
  });
});

/* ---------------- CC-372 ---------------- */

describe("CC-372: conversation starters on screen", () => {
  it("shows up to three starters and the tip to a caregiver on shift", () => {
    const s = noon("caregiver");
    s.shifts = [{ id: "sh", caregiverId: CAREGIVER, days: [new Date(`${todayOf(s)}T12:00:00`).getDay()], start: "08:00", end: "14:00", accepted: true }];
    const t = text(draw(s, createElement(StartersCard)));
    expect(t).toContain("Things to talk about today");
    expect(t).toContain("growing up by the sea");
    expect(t).not.toContain("pancakes");
    expect(t).toContain("Speak slowly, one idea at a time.");
  });

  it("shows nothing when no section is shared or there's no visit or shift", () => {
    const s = noon("caregiver");
    s.lifeStory = [];
    expect(draw(s, createElement(StartersCard))).toBe("");
    const g = noon("guardian");
    expect(draw(g, createElement(StartersCard))).toBe("");
  });
});

/* ---------------- CC-396, CC-397 ---------------- */

describe("CC-396, CC-397: Our year together on screen", () => {
  it("shows counts with no names and no health details, in December", () => {
    const t = page(december("guardian"), "year");
    expect(t).toContain(recap.TITLE);
    expect(t).toMatch(/visits?/);
    expect(t).toContain("taken");
    expect(t).toContain("thank-you");
    expect(t).not.toMatch(/Family member|Caregiver |Guardian /);
    expect(t).not.toMatch(/medicine|dose|blood|pressure|sleep|mood/i);
    expect(t).not.toContain("A message from Elder");
  });

  it("before December it says when it opens", () => {
    const s = noon("family");
    const now = clock(s);
    const july = new Date(now);
    july.setMonth(6);
    s.clockOffsetMin += Math.round((july.getTime() - now.getTime()) / 60000);
    expect(page(s, "year")).toContain(recap.NOT_YET);
  });

  it("Elder's message shows at the top for members; Elder gets Add to recap", () => {
    const s = december("family");
    recap.setYearNote(s, ELDER, "Thank you all for a lovely year.");
    const html = draw(s, createElement(S55Page, { path: "year" }));
    expect(text(html)).toContain("Thank you all for a lovely year.");
    expect(html.indexOf("Thank you all")).toBeLessThan(html.indexOf("s55-counts"));
    expect(page(december("elder"), "year")).toContain("Add to recap");
    expect(page(december("family"), "year")).not.toContain("Add to recap");
  });
});

/* ---------------- CC-448, CC-450 settings ---------------- */

describe("CC-448: reading voice in Elder's settings", () => {
  it("offers Slow, Normal and Fast, a device voice and Try it, to Elder only", () => {
    const s = noon("elder");
    s.settings.voice = { rate: "slow", name: "Demo Voice" };
    const html = draw(s, createElement(ElderVoiceSettings));
    const t = text(html);
    for (const w of ["Reading voice", "Slow", "Normal", "Fast", "Voice", "Try it"]) expect(t).toContain(w);
    expect(html).toMatch(/aria-checked="true"[^>]*>Slow</);
    expect(t).toContain("Demo Voice");
    expect(draw(noon("guardian"), createElement(ElderVoiceSettings))).toBe("");
  });
});

describe("CC-450: quiet weekday on screen", () => {
  it("lets Elder pick her quiet day, with Saturday on in the demo", () => {
    const html = draw(noon("elder"), createElement(ElderQuietWeekday));
    expect(html).toMatch(/aria-pressed="true"[^>]*>Saturday</);
    expect(draw(noon("family"), createElement(ElderQuietWeekday))).toBe("");
  });

  it("the visit form suggests the nearest open day, and the plan marks Quiet day", () => {
    const s = noon("family");
    let sat = day(s, 1);
    for (let i = 1; i <= 7; i++) if (new Date(`${day(s, i)}T12:00:00`).getDay() === 6) { sat = day(s, i); break; }
    const t = text(draw(s, createElement(VisitChecks, { input: { date: sat, start: "11:00", end: "12:00" }, onPick: () => undefined })));
    expect(t).toContain("Saturday is Elder's quiet day.");
    expect(t).toContain("You can still save it.");
    expect(t).toMatch(/Use (Fri|Sun)/);
    const saved = addVisit(s, FAMILY, { date: sat, start: "11:00", end: "12:00" })!;
    expect(text(draw(s, createElement(VisitChips, { visit: saved.visit })))).toContain("Quiet day");
  });
});

/* ---------------- CC-449 ---------------- */

describe("CC-449: a clash with Elder's appointment on screen", () => {
  const scene = (priv: boolean) => {
    const s = noon("family");
    const date = day(s, 3);
    // The demo's own appointments move with the real calendar; clear that day so only the test's appointment can clash.
    s.appointments = s.appointments.filter((a) => a.date !== date);
    s.appointments.push({ id: "appt-ui", date, time: "10:00", durationMin: 30, kind: "doctor", title: "Eye check", provider: "Eye doctor", location: "Clinic", medIds: [], status: "scheduled", createdBy: GUARDIAN, ...(priv ? { elderPrivate: true } : {}) });
    return { s, date };
  };

  it("warns before saving and names the appointment, then marks the clash on the plan", () => {
    const { s, date } = scene(false);
    const t = text(draw(s, createElement(VisitChecks, { input: { date, start: "10:30", end: "12:00" }, onPick: () => undefined })));
    expect(t).toContain("Eye check");
    expect(t).toContain("save anyway");
    const saved = addVisit(s, FAMILY, { date, start: "10:30", end: "12:00" })!;
    expect(text(draw(s, createElement(VisitChips, { visit: saved.visit })))).toContain("Clash: Eye check");
  });

  it("says only Busy for an appointment the planner can't see", () => {
    const { s, date } = scene(true);
    const t = text(draw(s, createElement(VisitChecks, { input: { date, start: "10:30", end: "12:00" }, onPick: () => undefined })));
    expect(t).not.toContain("Eye check");
    expect(t.toLowerCase()).toContain("busy");
    const saved = addVisit(s, FAMILY, { date, start: "10:30", end: "12:00" })!;
    const chip = text(draw(s, createElement(VisitChips, { visit: saved.visit })));
    expect(chip).toContain("Clash: Busy");
    expect(chip).not.toContain("Eye");
  });
});

/* ---------------- CC-472 ---------------- */

describe("CC-472: the message on Elder's countdown", () => {
  it("shows on the countdown with Hide message, and stops showing once hidden", () => {
    const s = noon("elder");
    const t = text(draw(s, createElement(ElderNextVisit)));
    expect(t).toContain("Bringing the photo album");
    expect(t).toContain(vm.HIDE);
    vm.hideVisitMessage(s, ELDER, "vm-demo-1");
    expect(text(draw(s, createElement(ElderNextVisit)))).not.toContain("Bringing the photo album");
    expect(draw(s, createElement(CountdownMessage, { visitId: "visit-family" }))).toBe("");
  });
});

/* ---------------- CC-487, CC-488 ---------------- */

describe("CC-487, CC-488: photo of the day on Elder's home", () => {
  it("shows today's photo large with its caption, Keep and Hide, and the Favourites row", () => {
    const html = draw(noon("elder"), createElement(ElderPhotoOfDay));
    const t = text(html);
    expect(t).toContain("Photo of the day");
    expect(t).toContain("Lunch in the park last Sunday");
    expect(t).toContain("Keep");
    expect(t).toContain("Hide");
    expect(t).toContain("Favourites");
    expect(t).toContain("Our walk by the bay");
    expect(html).toContain('src="/photos/family.jpg"');
    expect(t).not.toContain("Previous");
  });

  it("with more than one photo, Elder steps through them", () => {
    const s = noon("elder");
    s.dayPhotos!.push({ id: "dp-x", photo: "couple", caption: "Second", day: todayOf(s), by: GUARDIAN, at: clock(s).toISOString() });
    const t = text(draw(s, createElement(ElderPhotoOfDay)));
    expect(t).toContain("Previous");
    expect(t).toContain("Next");
    expect(t).toContain("1 of 2");
  });

  it("family shares only stock photos, and their list never says a photo was hidden", () => {
    const s = noon("family");
    const html = draw(s, createElement(S55Page, { path: "photos" }));
    expect(html).toContain("/photos/");
    expect(html).not.toContain('type="file"');
    const t = text(html);
    expect(t).toContain("Share photo");
    expect(t).not.toMatch(/hidden|hid it/i);
  });
});

/* ---------------- CC-522, CC-523 ---------------- */

describe("CC-522, CC-523: Not today on screen", () => {
  it("Elder picks today or tomorrow, and a held day offers Visits are fine again", () => {
    const s = noon("elder");
    let t = text(draw(s, createElement(ElderNotToday)));
    expect(t).toContain("Not today");
    expect(t).toContain("Not tomorrow");
    expect(t).not.toMatch(/why|reason/i);
    nt.setNotToday(s, ELDER, day(s, 1));
    t = text(draw(s, createElement(ElderNotToday)));
    expect(t).toContain("Visits are held tomorrow.");
    expect(t).toContain(nt.FINE_AGAIN);
    expect(t).toContain("medicine reminders carry on");
  });

  it("the visitor sees Elder would like a quiet day, held not cancelled, with Send a message and Call", () => {
    const s = noon("family");
    const tomorrow = day(s, 1);
    const saved = addVisit(s, FAMILY, { date: tomorrow, start: "15:00", end: "16:00" })!;
    expect(draw(s, createElement(HeldVisitNotes))).toBe("");
    nt.setNotToday(s, ELDER, tomorrow);
    const html = draw(s, createElement(HeldVisitNotes));
    const t = text(html);
    expect(t).toContain("Elder would like a quiet day");
    expect(t).toContain("held, not cancelled");
    expect(t).toContain("Send a message");
    expect(t).toContain("Call");
    expect(html).toContain('href="tel:');
    expect(t).not.toMatch(/because|reason/i);
    expect(text(draw(s, createElement(VisitChips, { visit: saved.visit })))).toContain("Held, not cancelled");
  });
});

/* ---------------- CC-532, CC-533 ---------------- */

describe("CC-532, CC-533: dates to remember on screen", () => {
  it("lists dates by day and month from today, with no year anywhere, and the note setting off", () => {
    const s = noon("guardian");
    const html = draw(s, createElement(S55Page, { path: "dates" }));
    const t = text(html);
    expect(t.indexOf("Aunt June")).toBeLessThan(t.indexOf("Grandson Theo"));
    expect(t).toContain("In 3 days");
    expect(t).not.toMatch(/\b(19|20)\d{2}\b/);
    expect(html).not.toMatch(/id="rd-year"|>Year</);
    expect(t).toContain("Day and month only.");
    expect(html).toMatch(/role="switch"[^>]*aria-label="Remind me 3 days before"/);
    expect(html).not.toMatch(/role="switch"[^>]*checked=""[^>]*aria-label="Remind me 3 days before"/);
  });

  it("a caregiver reads the list but can't add", () => {
    const t = page(noon("caregiver"), "dates");
    expect(t).toContain("Aunt June");
    expect(t).not.toContain("Add date");
  });
});
