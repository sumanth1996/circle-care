// Sprint 62: today's hand-off, ready to print (CC-579, CC-580). The page shows the very sheet that prints: who is next,
// the open tasks and what to know, built from what this person may see on screen (src/data/handoffPrint.ts). Print opens
// the browser's print view, where only the sheet shows, in large text on one page, with the date and "Demo data".

import type { CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";
import { useStore } from "../data/store";
import { meId } from "../data/selectors";
import * as hp from "../data/handoffPrint";
import { MotionIcon } from "./ui";
// sprint62.css loads with the first page (appStyles.ts).

const gap = (g: string) => ({ "--gap": g }) as CSSProperties;
/** At most this many lines in a list, so the page stays on one sheet of paper. */
export const MAX_LINES = 10;

const capped = (xs: string[]) => (xs.length > MAX_LINES ? [...xs.slice(0, MAX_LINES - 1), `And ${xs.length - MAX_LINES + 1} more in the app.`] : xs);

/** CC-579, CC-580: the sheet itself. The screen and the printed page are this one element. */
export function HandoffSheetView({ sheet }: { sheet: hp.HandoffSheet }) {
  const tasks = sheet.tasks === null ? [hp.NOT_SHARED_TASKS] : sheet.tasks.length ? capped(sheet.tasks) : [hp.NO_TASKS];
  const know = sheet.know.length ? capped(sheet.know) : [hp.NOTHING_TO_KNOW];
  return (
    <article className="s62-sheet" aria-labelledby="s62-sheet-h" data-testid="handoff-sheet">
      <header className="s62-sheet-head">
        <h1 id="s62-sheet-h">{hp.PRINT_TITLE}</h1>
        <p className="s62-sheet-date">{sheet.dateLabel}</p>
        <p className="s62-sheet-tag">{hp.DEMO_DATA}</p>
      </header>
      <section aria-labelledby="s62-next-h">
        <h2 id="s62-next-h">Who is next</h2>
        <p>{sheet.next}</p>
      </section>
      <section aria-labelledby="s62-tasks-h">
        <h2 id="s62-tasks-h">Open tasks</h2>
        <ul>{tasks.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>
      <section aria-labelledby="s62-know-h">
        <h2 id="s62-know-h">What to know</h2>
        <ul>{know.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>
    </article>
  );
}

/** /app/{caregiver,family,guardian}/handoff-print */
export function HandoffPrintPage() {
  const { state, actions } = useStore();
  const nav = useNavigate();
  const me = meId(state.persona);
  const sheet = hp.handoffSheet(state, me);
  return (
    <div className="page narrow stack s62-print-page" style={gap("16px")}>
      <button type="button" className="btn ghost notes-back no-print" onClick={() => nav(-1)}><ArrowLeft /> Back</button>
      {sheet ? (
        <>
          <HandoffSheetView sheet={sheet} />
          <div className="no-print stack" style={gap("8px")}>
            <button type="button" className="btn lg" onClick={() => { actions.printedHandoff(); window.print?.(); }}><MotionIcon icon={Printer} size={20} /> Print</button>
            <p className="tiny" style={{ margin: 0 }}>Prints on one page, with no menus or buttons. Printing is written to the privacy log, without what's on the page.</p>
          </div>
        </>
      ) : (
        <>
          <h1>{hp.PRINT_TITLE}</h1>
          <p className="muted">The hand-off isn't shared with you.</p>
        </>
      )}
    </div>
  );
}
