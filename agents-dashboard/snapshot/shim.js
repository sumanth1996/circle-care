/* The public wiki copy of the Circle Care agents dashboard.
   Stands in for the dashboard runtime: it feeds the drawings one saved copy of the Agent Run Log,
   holds the clock at the moment the copy was taken, and never reads anything again.
   build.cjs writes the saved runs into SNAP below. */
(() => {
  const SNAP = SNAPSHOT_DATA;
  /* ?theme=light or ?theme=dark picks a look; otherwise it follows the device. */
  try {
    const want = new URLSearchParams(location.search).get('theme');
    if (want === 'light' || want === 'dark') document.documentElement.setAttribute('data-theme', want);
  } catch (e) { /* no query string */ }

  const reg = { loaders: {}, calcs: {}, draws: {} };
  const made = new Map();
  const listeners = [];
  const cache = new Map();
  let raw = null;
  let status = 'loading';

  const dash = {
    loader: (id, spec) => { reg.loaders[id] = spec; },
    calc: (id, spec) => { reg.calcs[id] = spec; },
    onData: (fn) => { listeners.push(fn); },
    refresh: () => {},
    params: () => ({}),
    data: (id) => {
      if (status !== 'ok') return { status, data: null, refreshing: false };
      if (id === 'agentruns') return { status: 'ok', data: raw, refreshing: false };
      if (cache.has(id)) return cache.get(id);
      const c = reg.calcs[id];
      if (!c) return { status: 'missing', data: null, refreshing: false };
      const out = { status: 'ok', data: c.fn(...c.inputs.map((i) => dash.data(i).data)), refreshing: false };
      cache.set(id, out);
      return out;
    },
    draw: (name, spec) => {
      if (spec) { if (!(name in reg.draws)) reg.draws[name] = spec; return; }
      const s = reg.draws[name];
      if (!s) return;
      for (const node of document.querySelectorAll('[data-draw=' + JSON.stringify(name) + ']')) {
        try {
          if (typeof s === 'function') s(node);
          else { if (!made.has(node)) made.set(node, s.mount ? s.mount(node) : undefined); s.update(node, made.get(node)); }
        } catch (e) { console.error('Drawing ' + name + ' failed', e); }
      }
    }
  };
  window.dash = dash;

  /* The live page ticks and reads the log again; this copy says when it was taken instead. */
  reg.draws.ticker = (node) => { node.textContent = 'Snapshot as of ' + SNAP.label + '. This copy doesn’t refresh.'; };

  const start = async () => {
    const at = window.AG && window.AG.wall(SNAP.takenAt);
    if (at == null || !reg.loaders.agentruns) { console.error('The snapshot could not start.'); return; }
    window.AG.wallNow = () => at;
    const got = await reg.loaders.agentruns.fn({ answer: { results: SNAP.rows, has_more: false }, call: async () => ({ results: [] }) });
    raw = got.rows;
    status = 'ok';
    for (const name of Object.keys(reg.draws)) dash.draw(name);
    for (const fn of listeners) { try { fn(); } catch (e) { console.error(e); } }
    document.documentElement.setAttribute('data-snapshot', 'ready');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 0);
})();
