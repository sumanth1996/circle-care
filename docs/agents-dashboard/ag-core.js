/* The ten agents, their routines and the schedule are fixed references from the Agent Operating Model in Notion (Dec 6 and 7, 2026).
   What each run did comes from the Agent Run Log. Every time is Pacific (PT). */
window.AG = (() => {
  const PT = 'America/Los_Angeles';
  const MIN = 60000;
  const DAY = 86400000;
  /* In the order work flows: from the market scan to production. */
  const AGENTS = [
    { key: 'ma', name: 'Market Analysis', color: '#BF5AF2' },
    { key: 'rs', name: 'Researcher', color: '#FF375F' },
    { key: 'po', name: 'Product Owner', color: '#0A84FF' },
    { key: 'sm', name: 'Scrum Master', color: '#FF9F0A' },
    { key: 'ta', name: 'Technical Architect', color: '#5E5CE6' },
    { key: 'dev', name: 'Developer', color: '#30D158' },
    { key: 'qa', name: 'QA', color: '#64D2FF' },
    { key: 'bd', name: 'Build & Deploy', color: '#FFCC00' },
    { key: 'ps', name: 'Production Support', color: '#AC8E68' },
    { key: 'pm', name: 'Platform Modernization', color: '#00C7BE' }
  ];
  /* days: weekdays it runs on, 0 is Sunday; null is every day. times: [hour, minute] in PT. match: how its rows are named in the log.
     The times match the routines as scheduled on Dec 7, 2026 at 1:21 PM PT (SCHEDULE_AS_OF).
     history: earlier schedules, each kept until the PT time it was changed, so the runs a change dropped show as dropped on purpose, never as missed. */
  const at = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi);
  const SCHEDULE_AS_OF = at(2026, 12, 7, 13, 21);
  const SLOWED = 'Schedule slowed on purpose (Dec 7)';
  const ROUTINES = [
    { key: 'morning', name: 'Sprint proposal', when: 'Daily, 3:07 PM', match: /morning|proposal/i, days: null, times: [[15, 7]], agents: ['sm', 'po'],
      history: [{ until: at(2026, 12, 7, 10, 29), days: null, times: [[6, 7]], why: SLOWED }] },
    { key: 'building', name: 'Product building', when: 'Daily, 12:13 AM, 3:13 AM and 11:13 AM', match: /product building/i, days: null, times: [[0, 13], [3, 13], [11, 13]], agents: ['po', 'sm', 'ta', 'dev'],
      history: [{ until: at(2026, 12, 7, 8, 9), days: null, times: [[8, 13], [11, 13], [14, 13], [17, 13], [20, 13]], why: SLOWED }] },
    { key: 'watch', name: 'Production watch', when: 'Daily, 1:29 AM', match: /production watch/i, days: null, times: [[1, 29]], agents: ['ps', 'bd'],
      history: [{ until: at(2026, 12, 7, 10, 29), days: null, times: [[12, 29], [18, 29]], why: SLOWED }] },
    { key: 'platform', name: 'Platform review', when: 'Wednesdays, 1:41 AM', match: /platform review/i, days: [3], times: [[1, 41]], agents: ['pm', 'ta'],
      history: [{ until: at(2026, 12, 7, 10, 29), days: [3], times: [[9, 41]], why: SLOWED }] },
    { key: 'scan', name: 'Market scan', when: 'Saturdays, 5:47 PM', match: /market scan/i, days: [6], times: [[17, 47]], agents: ['ma'],
      history: [{ until: at(2026, 12, 7, 8, 9), days: [3, 6], times: [[17, 47]], why: SLOWED }] },
    { key: 'ideas', name: 'Daily ideas', when: 'Nightly, 8:47 PM', match: /ideas/i, days: null, times: [[20, 47]], agents: ['rs'],
      history: [{ until: at(2026, 12, 7, 10, 29), days: null, times: [[11, 47]], why: SLOWED }] },
    { key: 'shaping', name: 'Sunday backlog shaping', when: 'Sundays, 8:17 PM', match: /shaping/i, days: [0], times: [[20, 17]], agents: ['rs', 'po'] },
    { key: 'refresh', name: 'Dashboard refresh', when: 'Nightly, 6:23 PM', match: /dashboard|refresh/i, days: null, times: [[18, 23]], agents: ['ps'] },
    { key: 'recap', name: 'Daily recap', when: 'Nightly, 6:44 PM', match: /recap/i, days: null, times: [[18, 44]], agents: ['sm'] },
    { key: 'delivery', name: 'Sprint build', when: 'When the product owner approves a sprint', match: /delivery|sprint build|build sprint/i, days: null, times: [], agents: ['dev', 'ta', 'qa', 'bd', 'ps'] }
  ];
  /* A log row whose Run starts with Schedule slowed or Schedule changed is a note, not a run. Its Routine names the routine it is about; empty means all. */
  const NOTE = /^schedule (slowed|changed)/i;
  const STATE = {
    upcoming: { label: 'Still to come', color: 'var(--ag-quiet)' },
    starting: { label: 'Starting', color: 'var(--ag-run)' },
    running: { label: 'Running', color: 'var(--ag-run)' },
    pending: { label: 'Not logged yet', color: 'var(--ag-quiet)' },
    done: { label: 'Done', color: 'var(--ag-ok)' },
    failed: { label: 'Failed', color: 'var(--ag-fail)' },
    missed: { label: 'Missed', color: 'var(--ag-warn)' },
    unfinished: { label: 'Did not finish', color: 'var(--ag-warn)' },
    unlogged: { label: 'Not logged', color: 'var(--ag-quiet)' },
    slowed: { label: 'Dropped on purpose', color: 'var(--ag-quiet)' }
  };
  const RESULT = { Quiet: 'var(--ag-quiet)', Worked: 'var(--ag-ok)', Posted: 'var(--ag-post)', Failed: 'var(--ag-fail)', Running: 'var(--ag-run)' };

  /* A Pacific wall-clock time, kept as if it were UTC, so dates and hours read straight off it. */
  const wallOf = (date) => {
    try {
      const p = new Intl.DateTimeFormat('en-US', { timeZone: PT, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
      const g = (t) => Number(p.find((x) => x.type === t).value);
      return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
    } catch (e) { return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()); }
  };
  const wallNow = () => wallOf(new Date());
  /* Notion's When: a date alone counts as noon that day; a time with an offset is moved to PT; a bare time is already PT. */
  const wall = (s) => {
    const m = String(s || '').match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:T([0-9]{2}):([0-9]{2}))?/);
    if (!m) return null;
    if (!m[4]) return Date.UTC(+m[1], +m[2] - 1, +m[3], 12, 0);
    if (/(Z|[+-][0-9]{2}:?[0-9]{2})$/.test(String(s))) { const t = Date.parse(s); return Number.isNaN(t) ? null : wallOf(new Date(t)); }
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  };
  const dayStart = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const f = (fmt) => { const g = d3.utcFormat(fmt); return (t) => g(new Date(t)); };
  const fTime = f('%-I:%M %p');
  const fClock = f('%-I:%M');
  const fAmPm = f('%p');
  const fDay = f('%a, %b %-d');
  const fLongDay = f('%A, %B %-d');
  const fWhen = f('%a, %b %-d, %-I:%M %p');
  const fShort = (t, nowW) => (dayStart(t) === dayStart(nowW) ? fTime(t) : dayStart(t) === dayStart(nowW) - DAY ? 'Yesterday ' + fTime(t) : fDay(t) + ', ' + fTime(t));

  const routineOf = (name) => ROUTINES.find((r) => r.match.test(String(name || ''))) || { key: 'other', name: String(name || 'Other run'), when: '', match: null, days: null, times: [], agents: [] };
  const byKey = new Map(AGENTS.map((a) => [a.key, a]));
  const agentList = (v) => {
    if (Array.isArray(v)) return v.map(String);
    const s = String(v || '').trim();
    if (!s) return [];
    if (s[0] === '[') { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String); } catch (e) { /* plain text */ } }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  };
  const keyOf = (name) => { const n = String(name).toLowerCase().replace(/&amp;/g, '&'); const a = AGENTS.find((x) => x.name.toLowerCase() === n); return a ? a.key : null; };
  /* The agents a logged run names, or its routine's agents when it names none. */
  const runAgents = (r) => {
    const named = agentList(r.agents).map(keyOf).filter(Boolean);
    return named.length ? named : routineOf(r.routine).agents;
  };

  /* Each schedule a routine has had, with the PT times it was in force. */
  const versions = (rt) => {
    const v = [];
    let from = -Infinity;
    for (const h of rt.history || []) { v.push({ from, to: h.until, days: h.days, times: h.times, why: h.why }); from = h.until; }
    v.push({ from, to: Infinity, days: rt.days, times: rt.times });
    return v;
  };
  const daySlots = (days, times, day) => (days && !days.includes(new Date(day).getUTCDay())) ? [] : times.map(([h, m]) => day + (h * 60 + m) * MIN);
  /* The runs scheduled on a day, each from the schedule in force at its time. */
  const slotsOn = (rt, day) => versions(rt).flatMap((v) => daySlots(v.days, v.times, day).filter((t) => t >= v.from && t < v.to)).sort((a, b) => a - b);
  /* Runs the old schedule still had later on the day it changed, which the new one dropped. */
  const droppedOn = (rt, day) => {
    const v = versions(rt), keep = new Set(slotsOn(rt, day)), out = [];
    for (let i = 0; i < v.length - 1; i++) {
      if (dayStart(v[i].to) !== day) continue;
      for (const t of daySlots(v[i].days, v[i].times, day)) if (t >= v[i].to && !keep.has(t)) out.push({ at: t, why: v[i].why || 'Schedule changed on purpose (' + fDay(day).split(', ')[1] + ')' });
    }
    return out;
  };

  /* Every run of today: each scheduled time matched to the row it logged, plus rows logged at other times. */
  const model = (runs, nowW) => {
    const day = dayStart(nowW);
    const notes = runs.filter((r) => r.note);
    const all = runs.filter((r) => !r.note).map((r) => ({ ...r, rk: routineOf(r.routine).key, keys: runAgents(r) }));
    /* A note covers runs of its routine, or of every routine, from its time until the schedule here was brought up to date. */
    const noteFor = (rt, t) => notes.find((n) => (!n.scope || n.scope === rt.key) && n.ms <= t && t < (n.ms > SCHEDULE_AS_OF ? Infinity : SCHEDULE_AS_OF));
    const today = all.filter((r) => r.ms >= day && r.ms < day + DAY);
    const ever = new Set(all.map((r) => r.rk));
    const used = new Set();
    const events = [];
    const make = (rt, at, row, scheduled, why) => {
      let state, note = null;
      if (row) {
        if (/^(running)?$/i.test(String(row.result || '').trim())) state = nowW - row.ms < 120 * MIN ? 'running' : 'unfinished';
        else if (/^failed$/i.test(row.result)) state = 'failed';
        else state = 'done';
      } else if (why) state = 'slowed';
      else if (at <= nowW && (note = noteFor(rt, at))) { state = 'slowed'; why = note.run; }
      else if (at > nowW) state = 'upcoming';
      else if (nowW - at < 15 * MIN) state = 'starting';
      else if (nowW - at < 90 * MIN) state = 'pending';
      else state = ever.has(rt.key) ? 'missed' : 'unlogged';
      return { rt, at, row, state, scheduled: scheduled && state !== 'slowed', why: state === 'slowed' ? why : '', keys: row ? row.keys : rt.agents };
    };
    for (const rt of ROUTINES) {
      const mine = today.filter((r) => r.rk === rt.key).sort((a, b) => a.ms - b.ms);
      const slots = [...slotsOn(rt, day).map((t) => ({ at: t, why: '' })), ...droppedOn(rt, day)].sort((a, b) => a.at - b.at);
      slots.forEach(({ at, why }, i) => {
        const until = i + 1 < slots.length ? slots[i + 1].at - 2 * MIN : at + 150 * MIN;
        const row = mine.find((r) => !used.has(r) && r.ms >= at - 5 * MIN && r.ms < until);
        if (row) used.add(row);
        events.push(make(rt, at, row || null, true, row ? '' : why));
      });
      for (const r of mine) if (!used.has(r)) { used.add(r); events.push(make(rt, r.ms, r, false)); }
    }
    for (const r of today) if (!used.has(r)) { used.add(r); events.push(make(routineOf(r.routine), r.ms, r, false)); }
    events.sort((a, b) => a.at - b.at);
    return { day, events, all };
  };
  const active = (e) => e.state === 'running' || e.state === 'starting';
  /* Runs that count toward a day's total: everything but runs dropped on purpose. */
  const counts = (e) => e.state !== 'slowed';

  /* The next scheduled run, for one agent or for all, within the next eight days. */
  const nextRun = (nowW, key) => {
    const day = dayStart(nowW);
    let best = null;
    for (let k = 0; k <= 8 && !best; k++) {
      for (const rt of ROUTINES) {
        if (key && !rt.agents.includes(key)) continue;
        for (const at of slotsOn(rt, day + k * DAY)) if (at > nowW && (!best || at < best.at)) best = { rt, at };
      }
    }
    return best;
  };
  const until = (ms) => {
    const m = Math.max(0, Math.round(ms / MIN));
    if (m < 1) return 'now';
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    if (h < 24) return h + ' h' + (r ? ' ' + r + ' min' : '');
    const d = Math.round(h / 24);
    return d + (d === 1 ? ' day' : ' days');
  };
  const countdown = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h > 0 ? h + ':' + p(m) + ':' + p(x) : m + ':' + p(x);
  };

  /* Motion follows the reader's system setting and the page's Motion button. */
  let replayAt = 1;
  const motion = () => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const root = document.querySelector('.ag');
    return !(root && root.classList.contains('ag-calm'));
  };
  const replay = () => { replayAt = Date.now(); };
  const shouldPlay = (made) => motion() && made.played < replayAt;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const pill = (text, color, pulse) => {
    const p = el('span', 'ag-pill' + (pulse ? ' ag-pill-live' : ''));
    p.style.setProperty('--p', color);
    p.append(el('span', 'ag-pill-dot'), el('span', '', text));
    return p;
  };
  const NOTION_PAGE = new RegExp('^https://(app[.]notion[.]com/p/|www[.]notion[.]so/)[0-9A-Za-z-]*[0-9a-f]{32}$');
  const safeHref = (u) => (NOTION_PAGE.test(String(u || '')) ? String(u) : '');
  /* A tooltip kept inside its chart's box. */
  const tip = (box) => {
    const t = el('div', 'ag-tip');
    t.setAttribute('role', 'status');
    t.hidden = true;
    box.append(t);
    return {
      show(lines, x, y) {
        t.replaceChildren(...lines.filter(Boolean).map((l, i) => el(i === 0 ? 'b' : 'span', i === 0 ? '' : 'ag-tip-line', l)));
        t.hidden = false;
        const bw = box.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
        t.style.left = Math.max(4, Math.min(bw - tw - 4, x - tw / 2)) + 'px';
        t.style.top = Math.max(4, y - th - 14) + 'px';
      },
      hide() { t.hidden = true; }
    };
  };
  const describe = (e, nowW) => {
    const s = STATE[e.state] || STATE.upcoming;
    const what = e.row && e.state === 'done' ? (e.row.result || 'Done') : e.state === 'slowed' ? (e.why || s.label) + ', not a miss' : s.label;
    const when = (e.row && !e.scheduled ? 'Logged ' : '') + fShort(e.at, nowW);
    const names = e.keys.map((k) => (byKey.get(k) || {}).name).filter(Boolean).join(', ');
    const sum = e.row && e.row.summary ? (e.row.summary.length > 160 ? e.row.summary.slice(0, 157) + '...' : e.row.summary) : '';
    return { title: e.rt.name, when, what, names, sum, color: e.state === 'done' ? (RESULT[e.row && e.row.result] || 'var(--ag-ok)') : s.color };
  };

  return { PT, MIN, DAY, AGENTS, ROUTINES, SCHEDULE_AS_OF, NOTE, STATE, RESULT, byKey, wallOf, wallNow, wall, dayStart, fTime, fClock, fAmPm, fDay, fLongDay, fWhen, fShort, routineOf, agentList, keyOf, runAgents, versions, slotsOn, droppedOn, model, active, counts, nextRun, until, countdown, motion, replay, shouldPlay, el, pill, safeHref, tip, describe, get replayAt() { return replayAt; } };
})();

/* Reads the Latest runs view of the Agent Run Log, 100 rows at a time, asking for the same columns each time. */
dash.loader('agentruns', {
  description: 'Reads the Latest runs view of the Agent Run Log, newest first, up to 300 runs (about two weeks).',
  fn: async ({ answer, call }) => {
    const VIEW = 'view://not-used-in-the-snapshot';
    const PROPS = ['Run', 'When', 'Routine', 'Agents', 'Result', 'Summary'];
    const failed = (a) => (a && a.error ? (typeof a.error === 'string' ? a.error : (a.error.message || 'Notion returned an error')) : null);
    if (failed(answer)) throw new Error(failed(answer));
    let page = answer || {};
    const rows = [...(page.results || [])];
    let pages = 1;
    while (page.has_more && page.next_cursor && pages < 3) {
      page = await call('notion-query-data-sources', { data: { mode: 'view', view_url: VIEW, page_size: 100, filter_properties: PROPS, start_cursor: page.next_cursor } });
      if (failed(page)) throw new Error(failed(page));
      rows.push(...((page && page.results) || []));
      pages += 1;
    }
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return { columns, rows, truncated: !!(page && page.has_more) };
  }
});

dash.calc('runlog', {
  title: 'Agent runs, newest first',
  description: 'Each run in the Agent Run Log with its time in PT, its routine, the agents it names and what came of it. Rows named Schedule slowed or Schedule changed are notes about the schedule, not runs.',
  inputs: ['agentruns'],
  fn: (agentruns) => agentruns.map((r) => {
    const ms = AG.wall(r['date:When:start'] || r.When || '');
    /* A run whose Routine is empty is matched by its name instead. */
    const byRoutine = AG.routineOf(r.Routine), byRun = AG.routineOf(r.Run);
    const note = AG.NOTE.test(String(r.Run || '').trim());
    return {
      run: String(r.Run || '').trim(),
      note,
      scope: note && byRoutine.key !== 'other' ? byRoutine.key : '',
      when: ms == null ? '' : AG.fWhen(ms),
      routine: note ? String(r.Run).trim() : (byRoutine.key === 'other' && byRun.key !== 'other' ? byRun : byRoutine).name,
      agents: AG.agentList(r.Agents).join(', '),
      result: String(r.Result || ''),
      summary: String(r.Summary || ''),
      url: String(r.url || ''),
      ms
    };
  }).filter((r) => r.ms != null).sort((a, b) => b.ms - a.ms)
});

dash.calc('agentlast', {
  title: 'Each agent’s last run and runs today',
  description: 'For each of the ten agents: runs logged, runs logged today in PT, and its latest run. A run counts for the agents it names, or for its routine’s agents when it names none. Notes about the schedule are left out.',
  inputs: ['runlog'],
  fn: (runlog) => {
    const day = AG.dayStart(AG.wallNow());
    return AG.AGENTS.map((a) => {
      const mine = runlog.filter((r) => !r.note && AG.runAgents(r).includes(a.key));
      const last = mine[0];
      return {
        key: a.key, agent: a.name, runs: mine.length,
        today: mine.filter((r) => r.ms >= day && r.ms < day + AG.DAY).length,
        last: last ? last.when : '', at: last ? last.ms : null, routine: last ? last.routine : '', result: last ? last.result : '',
        summary: last ? last.summary : '', url: last ? last.url : ''
      };
    });
  }
});

dash.calc('runstoday', {
  title: 'Runs logged today',
  description: 'Runs in the Agent Run Log dated today in PT, not counting notes about the schedule.',
  inputs: ['runlog'],
  fn: (runlog) => {
    const day = AG.dayStart(AG.wallNow());
    return runlog.filter((r) => !r.note && r.ms >= day && r.ms < day + AG.DAY).length;
  }
});
