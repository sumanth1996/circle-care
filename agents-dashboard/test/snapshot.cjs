/* QA for the public wiki copy of the agents dashboard in docs/agents-dashboard.
   Checks that the copy matches its sources, holds nothing private, and loads on its own in a browser stand-in
   with the clock held at the snapshot time, in light and dark. Exits 1 on any failure. Run: npm run test:snapshot */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM, VirtualConsole } = require('jsdom');
const { build, out } = require('../snapshot/build.cjs');

let failures = 0, passes = 0;
const check = (name, ok, detail) => {
  if (ok) { passes += 1; console.log('  ok   ' + name); }
  else { failures += 1; console.log('  FAIL ' + name + (detail !== undefined ? '  (got ' + JSON.stringify(detail) + ')' : '')); }
};

const snap = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'snapshot', 'runs.json'), 'utf8'));
const page = path.join(out, 'index.html');

/* Opens the built page as a visitor would, scripts and all, with an optional ?theme. */
const open = async (query) => {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  vc.on('error', (...a) => errors.push(a.map(String).join(' ')));
  const dom = new JSDOM(fs.readFileSync(page, 'utf8'), { url: pathToFileURL(page).href + (query || ''), runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.addEventListener('error', (e) => errors.push(e.message));
  for (let i = 0; i < 100 && w.document.documentElement.getAttribute('data-snapshot') !== 'ready'; i += 1) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 50));
  const txt = (sel) => { const n = w.document.querySelector(sel); return n ? n.textContent.replace(/\s+/g, ' ').trim() : null; };
  return { w, doc: w.document, txt, errors, close: () => w.close() };
};

(async () => {
  console.log('The copy matches its sources');
  const files = build();
  for (const f of Object.keys(files)) {
    const on = path.join(out, f);
    check(f + ' is up to date', fs.existsSync(on) && fs.readFileSync(on, 'utf8') === files[f]);
  }

  console.log('Nothing private');
  const ours = ['index.html', 'snapshot.js', 'ag-core.js', 'ag-draw.js'].map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('\n');
  const banned = [
    ['Notion page links', /notion[.]com\/p\/|notion[.]so\/[0-9a-f]/i],
    ['Notion view or database ids', /(view|collection):\/\/[0-9a-f]{8}-/i],
    ['claude.ai links', /claude[.]ai/i],
    ['Slack links or channel ids', /slack[.]com|#circle-care|C0[A-Z0-9]{8,}/],
    ['tokens or keys', /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|xox[abpr]-|sk-[A-Za-z0-9]{20,}|Bearer /],
    ['email addresses', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+[.][A-Za-z]{2,}/],
    ['a personal name', /sumanth/i],
    ['notes about usage or private links', /save usage|usage credits|private link|Replit/i],
    ['legal or money notes', /legal|money|counsel/i]
  ];
  for (const [what, re] of banned) { const m = ours.match(re); check('no ' + what, !m, m && m[0]); }
  check('every saved run has no page link', snap.rows.every((r) => !('url' in r)));
  check('every saved run keeps only its name, time, routine, agents, result and summary', snap.rows.every((r) => Object.keys(r).every((k) => ['Run', 'date:When:start', 'Routine', 'Agents', 'Result', 'Summary'].includes(k))));
  check('the page loads only its own files', [...ours.matchAll(/src=["']([^"']+)["']/g)].every((m) => !/^[a-z]+:/i.test(m[1]) && !m[1].startsWith('//')));

  console.log('The page as a visitor sees it');
  {
    const p = await open('');
    check('no script errors', p.errors.length === 0, p.errors);
    check('the snapshot starts', p.doc.documentElement.getAttribute('data-snapshot') === 'ready');
    check('the header says when the snapshot was taken', p.txt('.ag-snap') === 'Snapshot as of ' + snap.label + '. This public copy doesn’t refresh.', p.txt('.ag-snap'));
    check('the run log line says it is a snapshot', p.txt('[data-draw=ticker]') === 'Snapshot as of ' + snap.label + '. This copy doesn’t refresh.', p.txt('[data-draw=ticker]'));
    check('the lede no longer says live', !/live/i.test(p.txt('.ag-lede')), p.txt('.ag-lede'));
    check('the clock is held at the snapshot time', p.w.AG.wallNow() === Date.UTC(2026, 11, 7, 17, 46), p.w.AG.wallNow());
    check('ten agents show', p.doc.querySelectorAll('[data-draw=agring]').length === 10);
    const log = [...p.doc.querySelectorAll('[data-draw=log] .ag-log-row')];
    check('the run log shows the 12 newest runs', log.length === 12, log.length);
    check('the newest run is first', /^5:41 PM.*Main holds the change/.test(log[0] ? log[0].textContent : ''), log[0] && log[0].textContent.slice(0, 80));
    const links = [...p.doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    check('no links leave the page', links.every((h) => h.startsWith('#')), links);
    check('runs logged today shows a number', /^[0-9]+$/.test(p.txt('[data-draw=today]') || ''), p.txt('[data-draw=today]'));
    check('every agent shows a state', [...p.doc.querySelectorAll('[data-draw=agstate]')].every((n) => n.textContent.trim() && n.textContent.trim() !== '—'));
    check('the simple view fills its three lanes', [...p.doc.querySelectorAll('[data-draw=lane]')].every((n) => n.children.length > 0));
    check('nothing shows as missed in the snapshot', !p.txt('[data-draw=glancealert]'), p.txt('[data-draw=glancealert]'));
    check('the explainer is about a snapshot', p.txt('#how summary') === 'How to read this snapshot', p.txt('#how summary'));
    check('a visitor is never addressed as the approver', !/you approve|your approval/i.test(p.doc.body.textContent), (p.doc.body.textContent.match(/.{30}(you approve|your approval).{30}/i) || [])[0]);
    check('starts light on a light device', !p.doc.querySelector('.ag').classList.contains('ag-dark'));
    p.close();
  }

  console.log('Light and dark');
  {
    const css = fs.readFileSync(page, 'utf8');
    check('light tokens for the host colours', /:root\{color-scheme:light;--color-fg:#1d1d1f/.test(css));
    check('dark tokens follow the device setting', /@media \(prefers-color-scheme:dark\)\{:root\{color-scheme:dark;--color-fg:#f5f5f7/.test(css));
    const d = await open('?theme=dark');
    check('?theme=dark: no script errors', d.errors.length === 0, d.errors);
    check('?theme=dark: the page turns dark', d.doc.querySelector('.ag').classList.contains('ag-dark'));
    d.close();
    const l = await open('?theme=light');
    check('?theme=light: the page stays light', !l.doc.querySelector('.ag').classList.contains('ag-dark'));
    l.close();
  }

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
