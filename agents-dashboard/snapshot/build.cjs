/* Builds the public wiki copy of the agents dashboard into docs/agents-dashboard.
   It takes the dashboard's own page, styles and scripts, the saved runs in runs.json and the stand-in runtime
   in shim.js, and writes a page that works on its own with no sign-in and no live data.
   Run: npm run snapshot   (check only: node snapshot/build.cjs --check) */
const fs = require('fs');
const path = require('path');

const here = __dirname;
const src = path.join(here, '..');
const out = path.join(src, '..', 'docs', 'agents-dashboard');

/* A public reader isn't the person who approves sprints, so name the role instead of "you". */
const forPublic = (s) => s
  .replace(/When you approve a sprint/g, 'When the product owner approves a sprint')
  .replace(/when you approve a sprint/g, 'when the product owner approves a sprint')
  .replace(/a sprint you approve\b/g, 'a sprint the product owner approves')
  .replace(/A sprint you approved/g, 'A sprint the product owner approved')
  .replace(/for your approval/g, 'for the product owner’s approval');

const swap = (text, from, to, what) => {
  if (!text.includes(from)) throw new Error('Snapshot build: could not find ' + what);
  return text.replace(from, to);
};

const build = () => {
  const snap = JSON.parse(fs.readFileSync(path.join(here, 'runs.json'), 'utf8'));
  const rows = snap.rows.map((r) => {
    const keep = {};
    for (const k of ['Run', 'date:When:start', 'Routine', 'Agents', 'Result', 'Summary']) if (r[k] !== undefined) keep[k] = r[k];
    return keep;
  });
  const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
  const style = (html.match(/<style>[\s\S]*?<\/style>/) || [])[0];
  if (!style) throw new Error('Snapshot build: no style block in index.html');
  let body = html.slice(html.indexOf('</style>') + '</style>'.length).trim();
  body = body.replace(/<script[^>]*src[^>]*><\/script>\s*/g, '');
  body = body.replace(/<p class='ag-log-foot'>[\s\S]*?<\/p>\s*/g, '');
  body = swap(body, 'Ten agents and every run they make today, live, in Pacific time.', 'Ten agents and the runs they logged on Monday, Dec 7, 2026, in Pacific time.', 'the page lede');
  body = swap(body, "</p>\n</div>\n<div class='ag-tools'>", "</p>\n<p class='ag-snap' role='note'>Snapshot as of " + snap.label + '. This public copy doesn’t refresh.</p>\n</div>\n' + "<div class='ag-tools'>", 'the header');
  body = swap(body, '<summary>How this page stays live</summary>', '<summary>How to read this snapshot</summary>', 'the explainer title');
  body = swap(body, '<li>It reads the Agent Run Log in Notion when it opens and again every 2 minutes. The clock, the countdown and each run’s state move on their own in between.</li>',
    '<li>This is a copy of the dashboard as it stood at ' + snap.label + '. The clock, the countdown and each run’s state are held at that moment. The working dashboard reads the run log every 2 minutes; this copy never does.</li>', 'the explainer line on refreshing');
  body = forPublic(body);

  const head = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Circle Care agents: snapshot of ' + snap.label + '</title>',
    '<meta name="description" content="A snapshot of the ten Circle Care role agents, their schedules and the runs they logged, as of ' + snap.label + '.">',
    '<meta name="color-scheme" content="light dark">',
    '<style>',
    /* The tokens the dashboard host would give it, light first, then dark by device or by ?theme=dark. */
    ':root{color-scheme:light;--color-fg:#1d1d1f;--color-fg-muted:#6e6e73;--color-bg:#f5f6fa;--color-panel:#ffffff;--color-border-line:rgba(60,60,67,.14);--color-ok:#248a3d;--color-warn:#b25000;--color-bad:#d70015}',
    '@media (prefers-color-scheme:dark){:root{color-scheme:dark;--color-fg:#f5f5f7;--color-fg-muted:#a1a1a6;--color-bg:#0e1016;--color-panel:#1c1c22;--color-border-line:rgba(235,235,245,.16);--color-ok:#30d158;--color-warn:#ff9f0a;--color-bad:#ff453a}}',
    ":root[data-theme='light']{color-scheme:light;--color-fg:#1d1d1f;--color-fg-muted:#6e6e73;--color-bg:#f5f6fa;--color-panel:#ffffff;--color-border-line:rgba(60,60,67,.14);--color-ok:#248a3d;--color-warn:#b25000;--color-bad:#d70015}",
    ":root[data-theme='dark']{color-scheme:dark;--color-fg:#f5f5f7;--color-fg-muted:#a1a1a6;--color-bg:#0e1016;--color-panel:#1c1c22;--color-border-line:rgba(235,235,245,.16);--color-ok:#30d158;--color-warn:#ff9f0a;--color-bad:#ff453a}",
    'html,body{margin:0;min-height:100%;background:var(--color-bg);color:var(--color-fg)}',
    'body{overflow-x:hidden}',
    '#dash-root{max-width:1280px;margin:0 auto;padding:clamp(14px,3vw,40px)}',
    '.ag-snap{display:inline-flex;align-items:center;gap:9px;margin-top:14px!important;padding:7px 15px 7px 12px;border-radius:999px;font-size:13.5px;font-weight:600;line-height:1.3;color:var(--ag-ink2);background:var(--ag-tile);border:1px solid var(--ag-edge);box-shadow:var(--ag-hi);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%)}',
    ".ag-snap::before{content:'';flex:none;width:8px;height:8px;border-radius:50%;background:var(--ag-ink3)}",
    '</style>',
    style,
    '</head>',
    '<body>',
    '<div id="dash-root">'
  ].join('\n');
  const tail = [
    '</div>',
    '<script src="d3.min.js"></script>',
    '<script src="snapshot.js"></script>',
    '<script src="ag-core.js"></script>',
    '<script src="ag-draw.js"></script>',
    '</body>',
    '</html>',
    ''
  ].join('\n');

  const core = forPublic(fs.readFileSync(path.join(src, 'ag-core.js'), 'utf8'))
    .replace(/view:\/\/[0-9a-f-]{36}/g, 'view://not-used-in-the-snapshot');
  const draw = forPublic(fs.readFileSync(path.join(src, 'ag-draw.js'), 'utf8'));
  const shim = fs.readFileSync(path.join(here, 'shim.js'), 'utf8')
    .replace('const SNAP = SNAPSHOT_DATA;', 'const SNAP = ' + JSON.stringify({ takenAt: snap.takenAt, label: snap.label, rows }) + ';');
  const d3 = fs.readFileSync(path.join(path.dirname(require.resolve('d3')), '..', 'dist', 'd3.min.js'), 'utf8');

  return {
    'index.html': head + '\n' + body + '\n' + tail,
    'snapshot.js': shim,
    'ag-core.js': core,
    'ag-draw.js': draw,
    'd3.min.js': d3
  };
};

module.exports = { build, out };

if (require.main === module) {
  const files = build();
  if (process.argv.includes('--check')) {
    const stale = Object.keys(files).filter((f) => !fs.existsSync(path.join(out, f)) || fs.readFileSync(path.join(out, f), 'utf8') !== files[f]);
    if (stale.length) { console.log('The wiki snapshot is out of date: ' + stale.join(', ') + '. Run npm run snapshot.'); process.exit(1); }
    console.log('The wiki snapshot matches its sources.');
  } else {
    fs.mkdirSync(out, { recursive: true });
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(out, f), text);
    console.log('Wrote ' + Object.keys(files).length + ' files to ' + path.relative(process.cwd(), out));
  }
}
