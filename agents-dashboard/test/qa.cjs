/* QA for the Circle Care agents dashboard.
   Loads index.html with ag-core.js and ag-draw.js in jsdom, under a stand-in for the dashboard runtime
   and a fixed clock, and checks each scenario. Exits 1 on any failure. Run: npm test */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const csstree = require('css-tree');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(root, 'ag-core.js'), 'utf8');
const draw = fs.readFileSync(path.join(root, 'ag-draw.js'), 'utf8');
const d3src = fs.readFileSync(path.join(path.dirname(require.resolve('d3')), '..', 'dist', 'd3.min.js'), 'utf8');

let failures = 0, passes = 0;
const check = (name, ok, detail) => {
  if (ok) { passes += 1; console.log('  ok   ' + name); }
  else { failures += 1; console.log('  FAIL ' + name + (detail !== undefined ? '  (got ' + JSON.stringify(detail) + ')' : '')); }
};
const PT = (s) => s + '.000-08:00';
const row = (Run, when, Routine, Agents, Result, Summary, n) => ({ Run, 'date:When:start': PT(when), Routine, Agents: JSON.stringify(Agents), Result, Summary: Summary || '', url: 'https://app.notion.com/p/42f99d7af33a81b4b915c64fb47e24' + String(n).padStart(2, '0') });

/* Loads the page under a fixed PT wall clock with the given log rows, or a runtime status such as loading. */
const load = async ({ now, rows = [], status = 'ok' }) => {
  const markup = html.replace(/<script[^>]*src[^>]*><\/script>/g, '');
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="dash-root">' + markup + '</div></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const errors = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  w.eval(d3src);
  const reg = { loaders: {}, calcs: {}, draws: {} };
  const made = new Map();
  let raw = null;
  w.dash = {
    loader: (id, spec) => { reg.loaders[id] = spec; },
    calc: (id, spec) => { reg.calcs[id] = spec; },
    onData: (fn) => { try { fn(); } catch (e) { errors.push('onData: ' + e.message); } },
    refresh: () => {},
    params: () => ({}),
    data: (id) => {
      if (status !== 'ok') return { status, data: null, refreshing: false };
      if (id === 'agentruns') return { status: 'ok', data: raw, refreshing: false };
      const c = reg.calcs[id];
      if (!c) return { status: 'missing', data: null };
      return { status: 'ok', data: c.fn(...c.inputs.map((i) => w.dash.data(i).data)), refreshing: false };
    },
    draw: (name, spec) => {
      if (spec) { reg.draws[name] = spec; return; }
      const s = reg.draws[name];
      if (!s) { errors.push('no drawing ' + name); return; }
      for (const node of w.document.querySelectorAll('[data-draw="' + name + '"]')) {
        try {
          if (typeof s === 'function') s(node);
          else { if (!made.has(node)) made.set(node, s.mount ? s.mount(node) : undefined); s.update(node, made.get(node)); }
        } catch (e) { errors.push(name + ': ' + e.message); }
      }
    }
  };
  try { w.eval(core); } catch (e) { errors.push('ag-core.js: ' + e.message); }
  const fixed = w.eval('Date.UTC(' + now.join(',') + ')');
  w.AG.wallNow = () => fixed;
  const got = await reg.loaders.agentruns.fn({ answer: { results: rows, has_more: false }, call: async () => ({ results: [] }) });
  raw = got.rows;
  try { w.eval(draw); } catch (e) { errors.push('ag-draw.js: ' + e.message); }
  for (const name of Object.keys(reg.draws)) w.dash.draw(name);
  const doc = w.document;
  const txt = (sel) => { const n = doc.querySelector(sel); return n ? n.textContent.replace(/\s+/g, ' ').trim() : null; };
  const runlog = w.dash.data('runlog').data || [];
  const m = w.AG.model(runlog, fixed);
  return { w, doc, txt, errors, reg, m, fixed, close: () => { for (const v of made.values()) if (v && v.id) w.clearInterval(v.id); w.close(); } };
};
const T = (p, y, mo, d, h, mi) => p.w.eval('Date.UTC(' + [y, mo - 1, d, h, mi].join(',') + ')');
const hm = (p, t) => p.w.AG.fTime(t);

(async () => {
  console.log('Static checks');
  check('index.html has no inline event handlers', !/\son[a-z]+\s*=/i.test(html));
  check('index.html has no module scripts', !/type=.module/i.test(html));
  check('scripts keep to single quotes and no backslashes', !/["\\]/.test(core) && !/["\\]/.test(draw));
  const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
  const cssErrors = [];
  csstree.parse(css, { onParseError: (e) => cssErrors.push(e.message) });
  check('CSS parses cleanly', css.length > 1000 && cssErrors.length === 0, cssErrors.slice(0, 3));
  check('CSS selectors are class or element based, scoped under the page', !/(^|})\s*#/.test(css));
  const GUARANTEED = ['--color-fg', '--color-fg-muted', '--color-bg', '--color-panel', '--color-border-line', '--color-ok', '--color-warn', '--color-bad'];
  const hostTokens = [...new Set((html + core + draw).match(/--color-[a-z-]+/g) || [])];
  check('the page reads only the host colour tokens the host guarantees', hostTokens.every((t) => GUARANTEED.includes(t)), hostTokens.filter((t) => !GUARANTEED.includes(t)));
  check('text colour follows the host token --color-fg', /\.ag\{[^}]*--ag-ink:var\(--color-fg,#1d1d1f\)/.test(css));
  const lightRule = (css.match(/(^|\n)\.ag\{[^}]*\}/) || [''])[0];
  check('light mode keeps its glass, base and lines', ['--ag-glass:rgba(255,255,255,.58)', '--ag-glass-solid:#fbfcff', '--ag-tile:rgba(255,255,255,.46)', '--ag-edge:rgba(255,255,255,.78)', '--ag-line:rgba(60,60,67,.12)', '--ag-base:color-mix(in srgb,var(--color-bg,#fff) 88%,#EEF2FB)'].every((t) => lightRule.includes(t)));

  console.log('Scenario: Dec 7, 1:30 PM PT, the day delivery was slowed on purpose');
  const AGENTS_ALL = ['Product Owner', 'Scrum Master', 'Technical Architect', 'Developer', 'Production Support', 'Build & Deploy', 'Researcher', 'Market Analysis', 'Platform Modernization'];
  const dec7 = await load({
    now: [2026, 11, 7, 13, 30],
    rows: [
      row('Product building 11 AM', '2026-12-07T11:13:00', 'Product building', ['Product Owner', 'Scrum Master', 'Technical Architect', 'Developer'], 'Worked', 'Refined two stories.', 1),
      row('Schedule slowed on purpose (Dec 7)', '2026-12-07T08:09:00', '', AGENTS_ALL, 'Quiet', 'Delivery was slowed on purpose at Sumanth’s request. The runs dropped from the schedule today are not failures.', 2),
      row('Morning sprint proposal', '2026-12-07T06:10:00', '', ['Scrum Master', 'Product Owner'], 'Posted', 'Posted Sprint 41 for approval.', 3),
      row('Product building 8 PM', '2026-12-06T20:13:00', 'Product building', ['Product Owner', 'Scrum Master', 'Technical Architect', 'Developer'], 'Worked', '', 4),
      row('Production watch 6 PM', '2026-12-06T18:29:00', 'Production watch', ['Production Support', 'Build & Deploy'], 'Quiet', '', 5),
      row('Daily ideas', '2026-12-06T11:47:00', 'Weekly ideas', ['Researcher'], 'Worked', '', 6)
    ]
  });
  {
    const p = dec7, AG = p.w.AG;
    check('no script errors', p.errors.length === 0, p.errors);
    const names = [...new Set([...p.doc.querySelectorAll('[data-draw]')].map((n) => n.getAttribute('data-draw')))];
    check('every drawing on the page is registered', names.every((n) => p.reg.draws[n]), names.filter((n) => !p.reg.draws[n]));
    const known = new Set([...Object.keys(p.reg.calcs), 'agentruns']);
    check('every data-source names a dataset or calc', [...p.doc.querySelectorAll('[data-source]')].every((n) => known.has(n.getAttribute('data-source'))));
    const bad = p.m.events.filter((e) => /missed|failed|unfinished|unlogged/.test(e.state));
    check('nothing today shows as missed, failed or not finished', bad.length === 0, bad.map((e) => e.rt.name + ' ' + hm(p, e.at) + ' ' + e.state));
    const off = p.m.events.filter((e) => e.state === 'slowed').map((e) => e.rt.key + ' ' + hm(p, e.at));
    check('the 7 runs the slowdown dropped show as dropped on purpose', JSON.stringify(off) === JSON.stringify(['building 8:13 AM', 'ideas 11:47 AM', 'watch 12:29 PM', 'building 2:13 PM', 'building 5:13 PM', 'watch 6:29 PM', 'building 8:13 PM']), off);
    check('each dropped run says why', p.m.events.filter((e) => e.state === 'slowed').every((e) => e.why === 'Schedule slowed on purpose (Dec 7)'));
    check('the tooltip calls it not a miss', AG.describe(p.m.events.find((e) => e.state === 'slowed'), p.fixed).what === 'Schedule slowed on purpose (Dec 7), not a miss');
    check('runs before the change still count: 6:07 AM proposal done', p.m.events.some((e) => e.rt.key === 'morning' && hm(p, e.at) === '6:07 AM' && e.state === 'done'));
    check('the new night slots before the change are not on today', !p.m.events.some((e) => e.rt.key === 'building' && /^(12|3):13 AM$/.test(hm(p, e.at))));
    check('glance note explains the slowdown', p.txt('[data-draw=glancenote]') === 'We slowed delivery on purpose, so 7 dropped runs today aren’t misses.', p.txt('[data-draw=glancenote]'));
    check('no needs-a-look alert', p.txt('[data-draw=glancealert]') === '', p.txt('[data-draw=glancealert]'));
    check('next run is the 3:07 PM sprint proposal', p.txt('[data-draw=nextwhat]') === 'Sprint proposal at 3:07 PM', p.txt('[data-draw=nextwhat]'));
    check('runs logged today leaves out the note', p.txt('[data-draw=today]') === '2', p.txt('[data-draw=today]'));
    check('scheduled today leaves out dropped runs', p.txt('[data-draw=todaysched]') === '6', p.txt('[data-draw=todaysched]'));
    check('last run skips the note', p.txt('[data-draw=lastwhat]') === 'Product building, 11:13 AM', p.txt('[data-draw=lastwhat]'));
    const log = p.txt('[data-draw=log]') || '';
    check('latest runs list shows the note as a schedule note', log.includes('Schedule slowed on purpose (Dec 7)') && log.includes('Schedule note'), log.slice(0, 160));
    check('dial draws the dropped runs faintly', p.doc.querySelectorAll('[data-draw=dial] .ag-cap.is-slowed').length === 21, p.doc.querySelectorAll('[data-draw=dial] .ag-cap.is-slowed').length);
    check('dial draws no missed marks', p.doc.querySelectorAll('[data-draw=dial] .ag-cap-hole').length === 0);
    const lanes = [...p.doc.querySelectorAll('[data-draw=timeline] .ag-lane-when')].map((n) => n.textContent);
    check('timeline: Production watch reads dropped on purpose', lanes.includes('Dropped on purpose today'), lanes);
    check('timeline: Product building reads 1 of 1 logged', lanes.includes('1 of 1 logged'), lanes);
    check('Developer card counts only kept runs', p.txt('#agent-dev [data-draw=agtodaysched]') === 'of 1 logged', p.txt('#agent-dev [data-draw=agtodaysched]'));
    check('Production Support card shows no miss', !/Missed|Failed/.test(p.txt('#agent-ps [data-draw=agstate]')), p.txt('#agent-ps [data-draw=agstate]'));
    check('Market scan is next on Saturday, not Wednesday', p.txt('#agent-ma [data-draw=agnext]').startsWith('Sat, Dec 12, 5:47 PM'), p.txt('#agent-ma [data-draw=agnext]'));
    const rt = (k) => AG.ROUTINES.find((r) => r.key === k);
    const slots = (k, y, mo, d) => AG.slotsOn(rt(k), T(p, y, mo, d, 0, 0)).map((t) => hm(p, t)).join(', ');
    check('Dec 6 keeps the old product building times', slots('building', 2026, 12, 6) === '8:13 AM, 11:13 AM, 2:13 PM, 5:13 PM, 8:13 PM', slots('building', 2026, 12, 6));
    check('Dec 8 uses the new product building times', slots('building', 2026, 12, 8) === '12:13 AM, 3:13 AM, 11:13 AM', slots('building', 2026, 12, 8));
    check('Dec 8 production watch runs at 1:29 AM', slots('watch', 2026, 12, 8) === '1:29 AM', slots('watch', 2026, 12, 8));
    check('Dec 8 sprint proposal runs at 3:07 PM', slots('morning', 2026, 12, 8) === '3:07 PM', slots('morning', 2026, 12, 8));
    check('Dec 8 daily ideas run at 8:47 PM', slots('ideas', 2026, 12, 8) === '8:47 PM', slots('ideas', 2026, 12, 8));
    check('Wed Dec 2 still had a market scan', slots('scan', 2026, 12, 2) === '5:47 PM', slots('scan', 2026, 12, 2));
    check('Wed Dec 9 has no market scan', slots('scan', 2026, 12, 9) === '', slots('scan', 2026, 12, 9));
    check('Wed Dec 9 platform review runs at 1:41 AM', slots('platform', 2026, 12, 9) === '1:41 AM', slots('platform', 2026, 12, 9));
    check('Sat Dec 12 market scan runs at 5:47 PM', slots('scan', 2026, 12, 12) === '5:47 PM', slots('scan', 2026, 12, 12));
    p.close();
  }

  console.log('Scenario: a later schedule change logged as a note before this page is updated');
  {
    const p = await load({
      now: [2026, 11, 10, 3, 30],
      rows: [
        row('Schedule changed (Dec 9)', '2026-12-09T21:00:00', 'Production watch', ['Production Support', 'Build & Deploy'], 'Quiet', 'Production watch moved; the old slot is dropped on purpose.', 7),
        row('Product building 11 AM', '2026-12-09T11:13:00', 'Product building', ['Product Owner', 'Scrum Master', 'Technical Architect', 'Developer'], 'Worked', '', 8),
        row('Production watch', '2026-12-09T01:29:00', 'Production watch', ['Production Support', 'Build & Deploy'], 'Quiet', '', 9)
      ]
    });
    check('no script errors', p.errors.length === 0, p.errors);
    const watch = p.m.events.find((e) => e.rt.key === 'watch');
    check('the 1:29 AM production watch shows as dropped on purpose', watch && watch.state === 'slowed' && watch.why === 'Schedule changed (Dec 9)', watch && [watch.state, watch.why]);
    const b = p.m.events.find((e) => e.rt.key === 'building' && hm(p, e.at) === '12:13 AM');
    check('a note about one routine does not excuse another', b && b.state === 'missed', b && b.state);
    check('the real miss still raises the alert', p.txt('[data-draw=glancealert]') === 'Needs a look: Product building at 12:13 AM missed.', p.txt('[data-draw=glancealert]'));
    check('glance note names a schedule change', p.txt('[data-draw=glancenote]') === 'The schedule changed on purpose, so 1 dropped run today isn’t a miss.', p.txt('[data-draw=glancenote]'));
    check('last run skips the newer note', p.txt('[data-draw=lastwhat]') === 'Product building, Yesterday 11:13 AM', p.txt('[data-draw=lastwhat]'));
    p.close();
  }

  console.log('Scenario: an ordinary day with nothing logged yet');
  {
    const p = await load({ now: [2026, 11, 8, 9, 0], rows: [] });
    check('no script errors', p.errors.length === 0, p.errors);
    check('no runs dropped on purpose', !p.m.events.some((e) => e.state === 'slowed'));
    check('glance note stays empty', p.txt('[data-draw=glancenote]') === '');
    check('nothing counts as missed for routines that never logged', !p.m.events.some((e) => e.state === 'missed'));
    check('next run is product building at 11:13 AM', p.txt('[data-draw=nextwhat]') === 'Product building at 11:13 AM', p.txt('[data-draw=nextwhat]'));
    check('the simple view lists all ten agents', p.doc.querySelectorAll('.ag-lchip').length === 10, p.doc.querySelectorAll('.ag-lchip').length);
    p.close();
  }

  console.log('Scenario: the run log is still loading, or Notion is not connected');
  for (const status of ['loading', 'connect']) {
    const p = await load({ now: [2026, 11, 8, 9, 0], status });
    check(status + ': no script errors', p.errors.length === 0, p.errors);
    check(status + ': the schedule still shows', /Product building/.test(p.txt('[data-draw=nextwhat]') || ''), p.txt('[data-draw=nextwhat]'));
    if (status === 'connect') check('connect: says the times come from the schedule only', p.txt('[data-draw=glancealert]') === 'The times below come from the schedule only.', p.txt('[data-draw=glancealert]'));
    p.close();
  }

  console.log('Scenario: the host switches between light and dark');
  {
    const p = await load({ now: [2026, 11, 8, 9, 0], rows: [] });
    const host = p.doc.getElementById('dash-root');
    const dark = () => [...p.doc.querySelectorAll('.ag')].every((n) => n.classList.contains('ag-dark'));
    const flip = async (prop, value) => {
      host.style.setProperty(prop, value);
      p.doc.documentElement.setAttribute('data-theme', String(Math.random()));
      await new Promise((r) => p.w.setTimeout(r, 0));
    };
    check('no script errors', p.errors.length === 0, p.errors);
    check('starts light when the host gives no colours', !dark());
    await flip('--color-fg', '#f5f5f7');
    check('turns dark as soon as the host text colour turns light', dark());
    await flip('--color-fg', '#1d1d1f');
    check('turns back to light with dark host text', !dark());
    await flip('--color-fg', 'oklch(0.97 0 0)');
    check('reads an oklch host colour (light text means dark)', dark());
    await flip('--color-fg', 'oklch(21% 0.01 260)');
    check('reads an oklch percent host colour (dark text means light)', !dark());
    await flip('--color-fg', 'hsl(0 0% 96%)');
    check('reads an hsl host colour', dark());
    host.style.removeProperty('--color-fg');
    p.doc.body.style.backgroundColor = 'rgb(18, 18, 20)';
    await flip('--unused', '1');
    check('with no host text colour, a dark page background means dark', dark());
    p.doc.body.style.backgroundColor = 'rgb(250, 250, 252)';
    await flip('--unused', '2');
    check('with no host text colour, a light page background means light', !dark());
    check('no script errors after switching', p.errors.length === 0, p.errors);
    p.close();
  }

  console.log('Contrast in dark mode (WCAG 2.2 AA: 4.5 to 1 for text)');
  {
    const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
    const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const over = (c, a, bg) => c.map((v, i) => v * a + bg[i] * (1 - a));
    const darkRule = (css.match(/\.ag\.ag-dark\{[^}]*\}/) || [''])[0];
    const tok = (name) => { const m = darkRule.match(new RegExp(name + ':([^;}]+)')); return m ? m[1] : ''; };
    const pct = (v) => Number((v.match(/ ([0-9.]+)%/) || [0, 100])[1]) / 100;
    const rgba = (v) => { const n = v.match(/[0-9.]+/g).map(Number); return { c: n.slice(0, 3), a: n[3] }; };
    const baseMix = tok('--ag-base').match(/var\(--color-bg,[^)]*\) ([0-9.]+)%,(#[0-9a-fA-F]{3,6})/);
    check('dark rule sets its own ink, glass and base', !!(tok('--ag-ink') && tok('--ag-glass') && baseMix));
    const glass = rgba(tok('--ag-glass')), tile = rgba(tok('--ag-tile'));
    const ink2a = pct(tok('--ag-ink2')), ink3a = pct(tok('--ag-ink3'));
    const aurora = ((css.match(/\.ag\.ag-dark::before\{[^}]*\}/) || [''])[0].match(/rgba\([^)]*\)/g) || []).map(rgba);
    const mixRule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.]/g, '[.]') + '\\{color:color-mix\\(in srgb,var\\([^)]*\\) ([0-9.]+)%')); return m ? Number(m[1]) / 100 : null; };
    const tints = { link: mixRule('.ag.ag-dark .ag-link'), pill: mixRule('.ag.ag-dark .ag-pill'), chip: mixRule('.ag.ag-dark .ag-chip'), lane: mixRule('.ag.ag-dark .ag-lane-now .ag-lane-h') };
    check('dark mode tints links, pills, chips and the live lane for contrast', Object.values(tints).every((v) => v !== null), tints);
    const accents = [...new Set(core.match(/#[0-9A-Fa-f]{6}/g))];
    const hosts = { bg: ['#000000', '#111111', '#1a1a1a', '#1e1e1e', '#262624', '#2b2b2b'], fg: ['#f5f5f7', '#faf9f5', '#ececec', '#e8e6e3'] };
    const worst = { head: 99, lede: 99, panelText: 99, muted: 99, mutedTile: 99, tint: 99, lift: 99, glow: 99 };
    for (const bgHex of hosts.bg) for (const fgHex of hosts.fg) {
      const bg = hex(bgHex), fg = hex(fgHex);
      const t = Number(baseMix[1]) / 100;
      const base = over(bg, t, hex(baseMix[2]));
      const glows = aurora.map((g) => over(g.c, g.a, base));
      const backs = [base, ...glows];
      const panel = over(glass.c, glass.a, base);
      const tiled = over(tile.c, tile.a, panel);
      for (const b of backs) {
        worst.head = Math.min(worst.head, ratio(fg, b));
        worst.lede = Math.min(worst.lede, ratio(over(fg, ink2a, b), b));
        worst.muted = Math.min(worst.muted, ratio(over(fg, ink3a, b), b));
      }
      worst.panelText = Math.min(worst.panelText, ratio(over(fg, ink2a, panel), panel));
      worst.muted = Math.min(worst.muted, ratio(over(fg, ink3a, panel), panel));
      worst.mutedTile = Math.min(worst.mutedTile, ratio(over(fg, ink2a, tiled), tiled));
      for (const a of accents) for (const k of Object.keys(tints)) {
        const c = over(hex(a), tints[k], fg);
        const behind = over(hex(a), 0.14, panel);
        worst.tint = Math.min(worst.tint, ratio(c, behind));
      }
      worst.lift = Math.min(worst.lift, lum(panel) / Math.max(lum(base), 0.0001));
      worst.glow = Math.min(worst.glow, Math.max(...glows.map((g) => ratio(g, base))));
    }
    const r = (v) => Math.round(v * 10) / 10;
    console.log('       worst cases across ' + hosts.bg.length * hosts.fg.length + ' host themes: header ' + r(worst.head) + ', lede ' + r(worst.lede) + ', card text ' + r(worst.panelText) + ', muted text ' + r(worst.muted) + ', text on tiles ' + r(worst.mutedTile) + ', tinted text ' + r(worst.tint) + ', card lift ' + r(worst.lift) + ', glow ' + r(worst.glow));
    check('main header reads at AAA (7 to 1) on the dark backdrop, glow included', worst.head >= 7, r(worst.head));
    check('header lede meets AA', worst.lede >= 4.5, r(worst.lede));
    check('card text meets AA', worst.panelText >= 4.5, r(worst.panelText));
    check('muted text meets AA (4.5 to 1) on cards and backdrop', worst.muted >= 4.5, r(worst.muted));
    check('text on tiles meets AA', worst.mutedTile >= 4.5, r(worst.mutedTile));
    check('links, pills, chips and the live lane meet AA for every agent colour', worst.tint >= 4.5, r(worst.tint));
    check('cards sit clearly lighter than the backdrop (at least 2.5 times its luminance)', worst.lift >= 2.5, r(worst.lift));
    check('the dark backdrop shows its colour glow, so it never reads as flat host colour', worst.glow >= 1.4, r(worst.glow));
  }

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.log('QA crashed: ' + e.stack); process.exit(1); });
