/* Drawings. Each reads the run log and the clock; a ticker redraws the parts that move with time. */
(() => {
  const { el, pill } = AG;
  const runs = () => { const d = dash.data('runlog'); return { d, rows: d.status === 'ok' && Array.isArray(d.data) ? d.data : [] }; };
  const live = () => { const nowW = AG.wallNow(); const { d, rows } = runs(); return { d, nowW, m: AG.model(rows, nowW) }; };
  const agentOf = (node) => AG.byKey.get(node.dataset.key);

  /* The day dial: one ring per agent around a 24-hour clock, a capsule for each run, and a hand at the time now. */
  dash.draw('dial', {
    mount: () => ({ played: 0 }),
    update: (box, made) => {
      const { d, nowW, m } = live();
      const ready = d.status !== 'loading';
      const play = ready && AG.shouldPlay(made);
      if (ready) made.played = Date.now();
      const S = Math.round(Math.max(240, Math.min(box.clientWidth || 320, 440)));
      const c = S / 2;
      const Rout = c - 46, Rin = c * 0.36, n = AG.AGENTS.length;
      const step = (Rout - Rin) / n, sw = Math.max(3, step * 0.66);
      const ang = (t) => ((t - m.day) / AG.DAY) * 2 * Math.PI;
      const pt = (a, r) => [c + r * Math.sin(a), c - r * Math.cos(a)];
      const arc = (a0, a1, r) => { const [x0, y0] = pt(a0, r), [x1, y1] = pt(a1, r); return 'M' + x0.toFixed(2) + ',' + y0.toFixed(2) + 'A' + r + ',' + r + ' 0 0 1 ' + x1.toFixed(2) + ',' + y1.toFixed(2); };
      const nowA = ang(nowW);
      const logged = m.events.filter((e) => e.row).length;
      const toCome = m.events.filter((e) => e.state === 'upcoming').length;

      const svg = d3.create('svg').attr('class', 'ag-dial-svg').attr('viewBox', '0 0 ' + S + ' ' + S).attr('width', S).attr('height', S)
        .attr('role', 'img').attr('aria-label', 'Today’s runs for the ten agents around a 24-hour clock in PT: ' + logged + ' logged, ' + toCome + ' still to come.');
      svg.append('path').attr('class', 'ag-elapsed').attr('transform', 'translate(' + c + ',' + c + ')')
        .attr('d', d3.arc()({ innerRadius: Rin - step * 0.4, outerRadius: Rout + step * 0.4, startAngle: 0, endAngle: nowA }));
      const ticks = svg.append('g').attr('class', 'ag-ticks');
      for (let h = 0; h < 24; h++) {
        const a = (h / 24) * 2 * Math.PI, major = h % 6 === 0;
        const [x0, y0] = pt(a, Rout + 7), [x1, y1] = pt(a, Rout + (major ? 14 : 10));
        ticks.append('line').attr('x1', x0).attr('y1', y0).attr('x2', x1).attr('y2', y1).attr('class', major ? 'is-major' : '');
      }
      [['12 AM', 0], ['6 AM', 6], ['12 PM', 12], ['6 PM', 18]].forEach(([t, h]) => {
        const [x, y] = pt((h / 24) * 2 * Math.PI, Rout + 24);
        ticks.append('text').attr('x', x).attr('y', y).attr('dy', '0.35em').attr('text-anchor', 'middle').attr('class', 'ag-hour').text(t);
      });

      box.replaceChildren();
      const tipper = AG.tip(box);
      AG.AGENTS.forEach((a, i) => {
        const r = Rout - step * (i + 0.5);
        const g = svg.append('g').attr('class', 'ag-ringg ag-ringg-' + a.key).style('--a', a.color);
        const track = g.append('circle').attr('class', 'ag-track').attr('cx', c).attr('cy', c).attr('r', r).attr('stroke-width', sw);
        if (play) {
          const L = 2 * Math.PI * r;
          track.attr('stroke-dasharray', L).attr('stroke-dashoffset', L).attr('transform', 'rotate(-90 ' + c + ' ' + c + ')')
            .style('animation', 'ag-draw 1100ms var(--ag-ease) ' + (i * 55) + 'ms forwards').style('--len', L);
        }
        if (!ready) return;
        const span = (11 / 1440) * 2 * Math.PI;
        for (const e of m.events.filter((x) => x.keys.includes(a.key))) {
          const a0 = ang(e.at), path = arc(a0, a0 + span, r);
          const cg = g.append('g').attr('class', 'ag-capg' + (play ? ' ag-cap-in' : ''));
          if (play) cg.style('animation-delay', Math.round(650 + (a0 / (2 * Math.PI)) * 900) + 'ms');
          cg.append('path').attr('class', 'ag-cap is-' + e.state).attr('d', path).attr('stroke-width', e.state === 'slowed' ? Math.max(1.5, sw * 0.3) : sw);
          if (/missed|failed|unfinished/.test(e.state)) cg.append('path').attr('class', 'ag-cap-hole').attr('d', path).attr('stroke-width', Math.max(1, sw - 3.2));
          const describe = AG.describe(e, nowW);
          cg.append('path').attr('class', 'ag-hit').attr('d', path).attr('stroke-width', sw + 10)
            .on('pointerenter pointermove', (ev) => {
              const b = box.getBoundingClientRect();
              tipper.show([a.name, describe.title + ', ' + describe.when, describe.what, describe.sum], ev.clientX - b.left, ev.clientY - b.top);
            })
            .on('pointerleave', () => tipper.hide());
        }
      });

      svg.append('circle').attr('class', 'ag-face').attr('cx', c).attr('cy', c).attr('r', Rin - step * 0.7);
      const deg = (nowA * 180) / Math.PI;
      const hand = svg.append('g').attr('class', 'ag-hand').style('transform-origin', c + 'px ' + c + 'px');
      hand.append('line').attr('x1', c).attr('y1', c - (Rin - step * 0.5)).attr('x2', c).attr('y2', c - (Rout + 15));
      hand.append('circle').attr('cx', c).attr('cy', c - (Rout + 15)).attr('r', 4.5);
      hand.style('transform', 'rotate(' + (play ? 0 : deg) + 'deg)');
      const center = svg.append('g').attr('class', 'ag-center');
      center.append('text').attr('x', c).attr('y', c - S * 0.012).attr('text-anchor', 'middle').attr('class', 'ag-clock').style('font-size', (S * 0.105) + 'px').text(AG.fClock(nowW));
      center.append('text').attr('x', c).attr('y', c + S * 0.06).attr('text-anchor', 'middle').attr('class', 'ag-clock-sub').text(AG.fAmPm(nowW) + ' PT');
      center.append('text').attr('x', c).attr('y', c + S * 0.11).attr('text-anchor', 'middle').attr('class', 'ag-clock-sub ag-clock-day').text(AG.fDay(nowW));

      box.prepend(svg.node());
      if (play) requestAnimationFrame(() => requestAnimationFrame(() => { hand.style('transition', 'transform 1700ms var(--ag-spring) 350ms').style('transform', 'rotate(' + deg + 'deg)'); }));
    }
  });

  /* Today run by run: one lane per routine, a dot for each run. */
  dash.draw('timeline', {
    mount: () => ({ played: 0 }),
    update: (box, made) => {
      const { d, nowW, m } = live();
      const ready = d.status !== 'loading';
      const play = ready && AG.shouldPlay(made);
      if (ready) made.played = Date.now();
      const keys = [...AG.ROUTINES.map((r) => r.key), 'other'];
      const lanes = keys.map((k) => ({ k, ev: m.events.filter((e) => e.rt.key === k) }))
        .filter((l) => l.ev.length || l.k === 'delivery');
      const W = Math.max(280, box.clientWidth || 600), L = 6, R = 10, LH = 46, T = 22, B = 26;
      const H = T + lanes.length * LH + B;
      const x = (t) => L + ((t - m.day) / AG.DAY) * (W - L - R);
      const svg = d3.create('svg').attr('class', 'ag-tl-svg').attr('viewBox', '0 0 ' + W + ' ' + H).attr('width', W).attr('height', H)
        .attr('role', 'img').attr('aria-label', 'Today’s runs by routine, PT: ' + lanes.map((l) => (l.ev[0] ? l.ev[0].rt.name : 'Sprint build') + ' ' + l.ev.filter((e) => e.row).length + ' of ' + l.ev.filter(AG.counts).length + ' logged').join('; '));
      const grid = svg.append('g').attr('class', 'ag-grid');
      for (let h = 0; h <= 24; h += 3) {
        const gx = x(m.day + h * 3600000);
        grid.append('line').attr('x1', gx).attr('x2', gx).attr('y1', T - 4).attr('y2', H - B + 4).attr('class', h % 6 === 0 ? 'is-major' : '');
        if (h % 6 === 0) grid.append('text').attr('x', gx).attr('y', H - 8).attr('text-anchor', h === 0 ? 'start' : h === 24 ? 'end' : 'middle').text(h === 0 || h === 24 ? '12 AM' : h === 12 ? '12 PM' : h < 12 ? h + ' AM' : (h - 12) + ' PM');
      }
      box.replaceChildren();
      const tipper = AG.tip(box);
      lanes.forEach((l, i) => {
        const y = T + i * LH;
        const rt = l.ev[0] ? l.ev[0].rt : AG.ROUTINES.find((r) => r.key === 'delivery');
        const g = svg.append('g').attr('class', 'ag-lane');
        g.append('text').attr('class', 'ag-lane-name').attr('x', L).attr('y', y + 13).text(rt.name);
        const n = l.ev.filter((e) => e.row).length;
        g.append('text').attr('class', 'ag-lane-when').attr('x', W - R).attr('y', y + 13).attr('text-anchor', 'end')
          .text(l.k === 'delivery' && !l.ev.length ? 'Runs when the product owner approves a sprint' : !l.ev.some(AG.counts) ? 'Dropped on purpose today' : l.ev.some((e) => e.scheduled) ? n + ' of ' + l.ev.filter(AG.counts).length + ' logged' : n + ' logged');
        g.append('line').attr('class', 'ag-lane-rail').attr('x1', L).attr('x2', W - R).attr('y1', y + 30).attr('y2', y + 30);
        if (!ready) return;
        l.ev.forEach((e) => {
          const ds = AG.describe(e, nowW);
          const cx = x(e.at);
          const dg = g.append('g').attr('class', 'ag-dotg' + (play ? ' ag-pop' : ''));
          if (play) dg.style('animation-delay', Math.round(250 + ((e.at - m.day) / AG.DAY) * 900) + 'ms').style('transform-origin', cx + 'px ' + (y + 30) + 'px');
          dg.append('circle').attr('class', 'ag-dot is-' + e.state).attr('cx', cx).attr('cy', y + 30).attr('r', e.state === 'unlogged' || e.state === 'slowed' ? 3.5 : 5.5).style('--p', ds.color);
          dg.append('circle').attr('class', 'ag-hit').attr('cx', cx).attr('cy', y + 30).attr('r', 11)
            .on('pointerenter pointermove', (ev) => { const b = box.getBoundingClientRect(); tipper.show([ds.title, ds.when, ds.what, ds.names, ds.sum], ev.clientX - b.left, ev.clientY - b.top); })
            .on('pointerleave', () => tipper.hide());
        });
      });
      const nx = x(nowW);
      const now = svg.append('g').attr('class', 'ag-now-line');
      now.append('line').attr('x1', nx).attr('x2', nx).attr('y1', T - 6).attr('y2', H - B + 4);
      now.append('text').attr('x', Math.min(W - R, Math.max(L, nx))).attr('y', 12).attr('text-anchor', nx > W - 60 ? 'end' : nx < 60 ? 'start' : 'middle').text('Now, ' + AG.fTime(nowW));
      box.prepend(svg.node());
    }
  });

  /* The live sentences: which whole sentences show is picked here; the words are in the page. */
  dash.draw('say', (node) => {
    const { m } = live();
    const on = m.events.filter(AG.active);
    const keys = new Set(on.map((e) => e.rt.key));
    for (const p of document.querySelectorAll('[data-say]')) p.hidden = p.dataset.say !== (on.length ? 'busy' : 'quiet');
    for (const p of document.querySelectorAll('[data-doing]')) p.hidden = !keys.has(p.dataset.doing);
    node.replaceChildren();
  });

  dash.draw('busylist', (ul) => {
    const { m } = live();
    const on = m.events.filter(AG.active);
    ul.replaceChildren(...on.map((e) => {
      const li = el('li', 'ag-busy-item');
      const head = el('div', 'ag-busy-head');
      head.append(el('b', '', e.rt.name), pill(e.state === 'running' ? 'Running' : 'Starting', 'var(--ag-run)', true), el('span', 'ag-muted', 'since ' + AG.fTime(e.at)));
      const who = el('div', 'ag-chips');
      for (const k of e.keys) { const a = AG.byKey.get(k); if (!a) continue; const ch = el('span', 'ag-chip', a.name); ch.style.setProperty('--a', a.color); who.append(ch); }
      li.append(head, who);
      return li;
    }));
  });

  dash.draw('nextin', (node) => {
    const nowW = AG.wallNow();
    const nx = AG.nextRun(nowW);
    node.textContent = nx ? AG.countdown(nx.at - nowW) : '—';
  });
  dash.draw('nextwhat', (node) => {
    const nowW = AG.wallNow();
    const nx = AG.nextRun(nowW);
    node.textContent = nx ? nx.rt.name + ' at ' + AG.fShort(nx.at, nowW) : '—';
  });
  dash.draw('todaysched', (node) => {
    const { m } = live();
    node.textContent = String(m.events.filter((e) => e.scheduled).length);
  });
  dash.draw('today', (node) => {
    const d = dash.data('runstoday');
    node.textContent = d.status === 'ok' && d.data != null ? String(d.data) : '—';
  });
  dash.draw('lastres', (node) => {
    const { d, rows } = runs();
    if (d.status !== 'ok') { node.textContent = '—'; return; }
    const i = rows.findIndex((x) => !x.note);
    if (i < 0) { node.replaceChildren(el('span', 'ag-muted', 'None yet')); return; }
    const r = rows[i];
    const s = el('span', '', r.result || 'Logged');
    s.dataset.source = 'runlog'; s.dataset.field = 'result'; s.dataset.row = String(i);
    const p = pill('', AG.RESULT[r.result] || 'var(--ag-quiet)');
    p.lastChild.replaceWith(s);
    node.replaceChildren(p);
  });
  dash.draw('lastwhat', (node) => {
    const { d, rows } = runs();
    if (d.status !== 'ok') { node.textContent = '—'; return; }
    const r = rows.find((x) => !x.note);
    node.textContent = r ? r.routine + ', ' + AG.fShort(r.ms, AG.wallNow()) : 'Each run adds a row as it starts';
  });
  dash.draw('lognote', (node) => {
    const d = dash.data('runlog');
    const say = { connect: 'Connect Notion to see what each run did. The schedule still shows.', declined: 'Notion is turned off for this page, so only the schedule shows.', error: 'The run log could not be read just now, so only the schedule shows.' }[d.status];
    node.textContent = say || '';
  });
  dash.draw('todaydate', (node) => { node.textContent = AG.fLongDay(AG.wallNow()); });

  /* Agent cards. */
  dash.draw('agring', {
    mount: () => ({ played: 0 }),
    update: (box, made) => {
      const a = agentOf(box);
      if (!a) return;
      const { d, m } = live();
      const ready = d.status !== 'loading';
      const play = ready && AG.shouldPlay(made);
      if (ready) made.played = Date.now();
      const mine = m.events.filter((e) => e.keys.includes(a.key));
      const total = mine.filter(AG.counts).length, done = mine.filter((e) => e.row && e.state !== 'running').length;
      const full = total > 0 && done >= total;
      const r = 27, L = 2 * Math.PI * r;
      const svg = d3.create('svg').attr('viewBox', '0 0 64 64').attr('class', 'ag-ring' + (full ? ' is-full' : '')).style('--a', a.color)
        .attr('role', 'img').attr('aria-label', a.name + ': ' + done + ' of ' + total + ' runs logged today');
      svg.append('circle').attr('class', 'ag-ring-track').attr('cx', 32).attr('cy', 32).attr('r', r);
      const frac = total ? done / total : 0;
      const arcEl = svg.append('circle').attr('class', 'ag-ring-arc').attr('cx', 32).attr('cy', 32).attr('r', r)
        .attr('stroke-dasharray', L).attr('stroke-dashoffset', L * (1 - frac)).attr('transform', 'rotate(-90 32 32)');
      if (frac === 0) arcEl.attr('opacity', 0);
      if (play) {
        arcEl.attr('stroke-dashoffset', L).style('--off', L * (1 - frac)).style('animation', 'ag-fill 1400ms var(--ag-ease) ' + (200 + AG.AGENTS.indexOf(a) * 70) + 'ms forwards');
        if (full) svg.classed('ag-ring-pop', true);
      }
      box.replaceChildren(svg.node());
    }
  });

  dash.draw('agstate', (node) => {
    const a = agentOf(node);
    if (!a) return;
    const { d, nowW, m } = live();
    const mine = m.events.filter((e) => e.keys.includes(a.key));
    const on = mine.filter(AG.active);
    const scheduled = AG.ROUTINES.some((r) => r.times.length && r.agents.includes(a.key));
    let p, sub = '';
    if (on.length) {
      const e = on[0];
      p = pill(e.state === 'running' ? 'Working' : 'Starting', 'var(--ag-run)', true);
      sub = 'In ' + e.rt.name + ' since ' + AG.fTime(e.at);
    } else {
      const past = mine.filter((e) => e.at <= nowW && e.state !== 'upcoming');
      const lastBad = [...past].reverse().find((e) => /missed|failed|unfinished/.test(e.state));
      const lastGood = [...past].reverse().find((e) => e.state === 'done');
      if (lastBad && (!lastGood || lastBad.at > lastGood.at)) {
        p = pill(AG.STATE[lastBad.state].label, AG.STATE[lastBad.state].color);
        sub = lastBad.rt.name + ' at ' + AG.fTime(lastBad.at);
      } else if (!scheduled) {
        p = pill('On call', 'var(--ag-quiet)');
        sub = 'Runs when the product owner approves a sprint';
      } else {
        p = pill(d.status === 'loading' ? 'Checking' : 'Idle', 'var(--ag-quiet)');
      }
    }
    node.replaceChildren(p, sub ? el('span', 'ag-muted', sub) : '');
  });

  dash.draw('agnext', (node) => {
    const a = agentOf(node);
    if (!a) return;
    const nowW = AG.wallNow();
    const nx = AG.nextRun(nowW, a.key);
    if (!nx) { node.textContent = 'When the product owner approves a sprint'; return; }
    node.replaceChildren(el('span', '', AG.fShort(nx.at, nowW)), el('span', 'ag-muted', ' in ' + AG.until(nx.at - nowW)));
  });

  const lastRow = (node) => {
    const d = dash.data('agentlast');
    if (d.status !== 'ok' || !Array.isArray(d.data)) return { d, r: null };
    return { d, r: d.data.find((x) => x.key === node.dataset.key) || null };
  };
  dash.draw('agtoday', (node) => {
    const { r } = lastRow(node);
    node.textContent = r ? String(r.today) : '—';
  });
  dash.draw('agtodaysched', (node) => {
    const a = agentOf(node);
    if (!a) return;
    const { m } = live();
    const total = m.events.filter((e) => e.keys.includes(a.key) && AG.counts(e)).length;
    node.textContent = total ? 'of ' + total + ' logged' : 'logged';
  });
  dash.draw('aglast', (node) => {
    const { d, r } = lastRow(node);
    if (!r) { node.textContent = d.status === 'loading' ? '' : '—'; return; }
    node.textContent = r.last || 'No runs logged yet';
  });
  dash.draw('aglastres', (node) => {
    const { r } = lastRow(node);
    if (!r || !r.result) { node.replaceChildren(); return; }
    node.replaceChildren(pill(r.result, AG.RESULT[r.result] || 'var(--ag-quiet)'));
  });
  dash.draw('agsum', (node) => {
    const { r } = lastRow(node);
    if (!r || !r.last) { node.replaceChildren(); return; }
    const href = AG.safeHref(r.url);
    const lead = el('b', '', r.routine + '. ');
    const body = el('span', '', r.summary || 'No summary written.');
    if (href) { const a = el('a', 'ag-link'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.append(lead, body); node.replaceChildren(a); } else node.replaceChildren(lead, body);
  });

  /* Latest runs, newest first. */
  dash.draw('log', (ul) => {
    const { d, rows } = runs();
    const nowW = AG.wallNow();
    if (d.status !== 'ok') { ul.replaceChildren(el('li', 'ag-empty', d.status === 'loading' ? 'Reading the run log' : 'The run log isn’t available, so no runs show here.')); return; }
    if (!rows.length) {
      const nx = AG.nextRun(nowW);
      ul.replaceChildren(el('li', 'ag-empty', 'No runs logged yet. Each run adds a row here as it starts' + (nx ? '; the next is ' + nx.rt.name + ' at ' + AG.fShort(nx.at, nowW) + '.' : '.')));
      return;
    }
    ul.replaceChildren(...rows.slice(0, 12).map((r, i) => {
      const li = el('li', 'ag-log-row' + (r.note ? ' ag-log-note' : ''));
      const when = el('span', 'ag-log-when', AG.fShort(r.ms, nowW));
      const main = el('div', 'ag-log-main');
      const head = el('div', 'ag-log-head');
      head.append(el('b', '', r.routine));
      if (r.note) head.append(pill('Schedule note', 'var(--ag-quiet)'));
      else {
        const res = pill('', AG.RESULT[r.result] || 'var(--ag-quiet)');
        const rs = el('span', '', r.result || 'Logged'); rs.dataset.source = 'runlog'; rs.dataset.field = 'result'; rs.dataset.row = String(i);
        res.lastChild.replaceWith(rs);
        head.append(res);
      }
      const who = el('div', 'ag-chips');
      for (const k of AG.runAgents(r)) { const a = AG.byKey.get(k); if (!a) continue; const ch = el('span', 'ag-chip', a.name); ch.style.setProperty('--a', a.color); who.append(ch); }
      const sum = el('p', 'ag-log-sum', r.summary || '');
      const href = AG.safeHref(r.url);
      main.append(head, who);
      if (r.summary) main.append(sum);
      if (href) { const a = el('a', 'ag-link ag-log-open', 'Open in Notion'); a.href = href; a.target = '_blank'; a.rel = 'noopener'; main.append(a); }
      li.append(when, main);
      return li;
    }));
  });

  /* The simple view: who is working now, who runs in the next 3 hours, and who runs later. Each agent shows once. */
  const SOON = 3 * 60 * AG.MIN;
  const dayWord = (t, nowW) => {
    const gap = Math.round((AG.dayStart(t) - AG.dayStart(nowW)) / AG.DAY);
    return gap === 0 ? AG.fTime(t) : gap === 1 ? 'Tomorrow ' + AG.fTime(t) : AG.fDay(t).split(',')[0] + ' ' + AG.fTime(t);
  };
  const lanes = () => {
    const { d, nowW, m } = live();
    const on = m.events.filter(AG.active);
    const out = { now: [], next: [], later: [] };
    for (const a of AG.AGENTS) {
      const e = on.find((x) => x.keys.includes(a.key));
      if (e) { out.now.push({ a, at: e.at, what: e.rt.name, time: e.state === 'running' ? 'Since ' + AG.fTime(e.at) : 'Starting' }); continue; }
      const nx = AG.nextRun(nowW, a.key);
      if (!nx) { out.later.push({ a, at: Infinity, what: 'When the product owner approves a sprint', time: '' }); continue; }
      (nx.at - nowW <= SOON ? out.next : out.later).push({ a, at: nx.at, what: nx.rt.name, time: dayWord(nx.at, nowW) });
    }
    for (const k of Object.keys(out)) out[k].sort((x, y) => x.at - y.at);
    return { d, nowW, m, out };
  };
  const names = (list) => (list.length < 3 ? list.join(' and ') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]);

  dash.draw('glancetitle', (node) => {
    const { d, out } = lanes();
    const busy = out.now.map((x) => x.a.name);
    if (d.status === 'loading') node.textContent = 'Checking the agents';
    else if (d.status !== 'ok') node.textContent = 'Can’t read the run log right now';
    else if (!busy.length) node.textContent = 'All quiet right now';
    else if (busy.length > 3) node.textContent = busy.length + ' agents are working now';
    else node.textContent = names(busy) + (busy.length === 1 ? ' is' : ' are') + ' working now';
  });

  dash.draw('glancenext', (node) => {
    const nowW = AG.wallNow();
    const nx = AG.nextRun(nowW);
    if (!nx) { node.replaceChildren(); return; }
    node.replaceChildren(el('span', '', 'Next: ' + nx.rt.name + ' at ' + dayWord(nx.at, nowW)), el('span', 'ag-muted', ', in ' + AG.until(nx.at - nowW)));
  });

  /* Only when a run today failed, was missed or did not finish, and nothing of that routine went right after it. */
  dash.draw('glancealert', (node) => {
    const { d, m } = live();
    if (d.status !== 'ok' && d.status !== 'loading') { node.textContent = 'The times below come from the schedule only.'; return; }
    const bad = m.events.filter((e) => /missed|failed|unfinished/.test(e.state)
      && !m.events.some((x) => x.rt.key === e.rt.key && x.at > e.at && x.state === 'done'));
    if (!bad.length) { node.replaceChildren(); return; }
    const last = bad[bad.length - 1];
    const what = last.rt.name + ' at ' + AG.fTime(last.at) + ' ' + AG.STATE[last.state].label.toLowerCase();
    node.textContent = bad.length === 1 ? 'Needs a look: ' + what + '.' : 'Needs a look: ' + bad.length + ' runs today. The latest, ' + what + '.';
  });

  /* Only on a day when the schedule changed on purpose: the runs it dropped are not misses. */
  dash.draw('glancenote', (node) => {
    const { m } = live();
    const off = m.events.filter((e) => e.state === 'slowed');
    if (!off.length) { node.replaceChildren(); return; }
    const lead = off.every((e) => /slowed/i.test(e.why)) ? 'We slowed delivery on purpose' : 'The schedule changed on purpose';
    node.textContent = lead + (off.length === 1 ? ', so 1 dropped run today isn’t a miss.' : ', so ' + off.length + ' dropped runs today aren’t misses.');
  });

  const LANE = { now: ['Working now', 'Nobody right now'], next: ['Next 3 hours', 'Nothing in the next 3 hours'], later: ['Later', 'Nothing later'] };
  dash.draw('lane', (box) => {
    const k = box.dataset.lane;
    if (!LANE[k]) return;
    const { out } = lanes();
    const list = out[k];
    const head = el('h3', 'ag-lane-h', LANE[k][0]);
    head.append(el('span', 'ag-lane-n', String(list.length)));
    const ul = el('ul', 'ag-lane-list');
    if (!list.length) ul.append(el('li', 'ag-lane-empty', LANE[k][1]));
    for (const x of list) {
      const li = el('li');
      const a = el('a', 'ag-lchip');
      a.href = '#agent-' + x.a.key;
      a.style.setProperty('--a', x.a.color);
      const ib = el('span', 'ag-lchip-icon');
      const icon = document.querySelector('#agent-' + x.a.key + ' .ag-icon');
      if (icon) ib.append(icon.cloneNode(true));
      const txt = el('span', 'ag-lchip-text');
      const when = el('span', 'ag-lchip-when');
      if (x.time) when.append(el('b', '', x.time), ', ');
      when.append(x.what);
      txt.append(el('b', '', x.a.name), when);
      a.append(ib, txt);
      li.append(a);
      ul.append(li);
    }
    box.replaceChildren(head, ul);
  });

  /* The ticker: the countdown each second, the clock and states each 30 seconds, and a fresh read of the log every 2 minutes. */
  dash.draw('ticker', {
    mount: () => {
      let n = 0;
      const id = setInterval(() => {
        n += 1;
        if (document.hidden) return;
        dash.draw('nextin');
        if (n % 30 === 0) ['dial', 'timeline', 'say', 'busylist', 'nextwhat', 'todaysched', 'todaydate', 'agstate', 'agnext', 'agring', 'agtodaysched', 'aglast', 'glancetitle', 'glancenext', 'glancealert', 'glancenote', 'lane'].forEach((k) => dash.draw(k));
        if (n % 120 === 0) dash.refresh('agentruns');
      }, 1000);
      return { id };
    },
    update: (node) => {
      const d = dash.data('agentruns');
      if (d.status === 'ok' && !d.refreshing) node.textContent = 'Run log read at ' + AG.fTime(AG.wallNow()) + ' PT, and again every 2 minutes';
      else if (d.status === 'loading' || d.refreshing) node.textContent = 'Reading the run log';
      else node.textContent = 'Run log not read';
    },
    unmount: (node, made) => { if (made) clearInterval(made.id); }
  });
})();

/* Outside the drawings: light or dark glass, the Motion and Replay buttons, and the ring a reader points at. */
(() => {
  const roots = () => [...document.querySelectorAll('.ag')];
  /* How light a colour is, from 0 to 1, for any way the host writes it: hex, rgb, hsl, oklch, lab or color(srgb). */
  const level = (c) => {
    const s = String(c || '').trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) { const h = (i) => parseInt(s[i] + s[i], 16); return (0.2126 * h(1) + 0.7152 * h(2) + 0.0722 * h(3)) / 255; }
    if (/^#[0-9a-f]{6}/.test(s)) { const h = (i) => parseInt(s.slice(i, i + 2), 16); return (0.2126 * h(1) + 0.7152 * h(3) + 0.0722 * h(5)) / 255; }
    const n = (s.match(/-?[0-9]*[.]?[0-9]+/g) || []).map(Number);
    if (n.length < 3 || (n.length > 3 && n[3] === 0)) return null;
    if (/^rgba?[(]/.test(s)) return (0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]) / 255;
    if (/^color[(]srgb/.test(s)) return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2];
    if (/^hsla?[(]/.test(s)) return n[2] / 100;
    if (/^okl/.test(s)) return s.split(' ')[0].includes('%') ? n[0] / 100 : n[0];
    if (/^l(ab|ch)[(]/.test(s)) return n[0] / 100;
    return null;
  };
  /* Dark glass when the host's text colour is light; failing that, when the page behind is dark; failing that, the system setting. */
  const scheme = (() => { try { return matchMedia('(prefers-color-scheme: dark)'); } catch (e) { return null; } })();
  const tone = () => {
    for (const root of roots()) {
      const cs = getComputedStyle(root);
      const token = cs.getPropertyValue('--color-fg').trim();
      let fg = level(token);
      if (fg === null && token) fg = level(cs.color);
      let dark;
      if (fg !== null) dark = fg > 0.6;
      else {
        let bg = level(getComputedStyle(document.body).backgroundColor);
        if (bg === null) bg = level(getComputedStyle(document.documentElement).backgroundColor);
        dark = bg !== null ? bg < 0.3 : !!(scheme && scheme.matches);
      }
      if (root.classList.contains('ag-dark') !== dark) root.classList.toggle('ag-dark', dark);
    }
  };
  tone();
  dash.onData(tone);
  if (scheme) { try { scheme.addEventListener('change', tone); } catch (e) { /* older browsers */ } }
  try {
    const watch = new MutationObserver(tone);
    watch.observe(document.documentElement, { attributes: true });
    if (document.body) watch.observe(document.body, { attributes: true });
  } catch (e) { /* no observer */ }
  setInterval(tone, 1500);
  let calm = false;
  try { calm = localStorage.getItem('ag-motion') === 'off'; } catch (e) { calm = false; }
  const setCalm = (v) => {
    calm = v;
    try { localStorage.setItem('ag-motion', v ? 'off' : 'on'); } catch (e) { /* private mode */ }
    for (const root of roots()) root.classList.toggle('ag-calm', v);
    for (const b of document.querySelectorAll('[data-ag-motion]')) {
      b.setAttribute('aria-pressed', String(!v));
      for (const s of b.querySelectorAll('[data-m]')) s.hidden = s.dataset.m !== (v ? 'off' : 'on');
    }
  };
  setCalm(calm);
  for (const b of document.querySelectorAll('[data-ag-motion]')) b.addEventListener('click', () => { setCalm(!calm); ['dial', 'timeline', 'agring'].forEach((k) => dash.draw(k)); });
  for (const b of document.querySelectorAll('[data-ag-replay]')) b.addEventListener('click', () => { AG.replay(); ['dial', 'timeline', 'agring'].forEach((k) => dash.draw(k)); });
  const hl = (key) => {
    for (const dial of document.querySelectorAll('.ag-dial')) {
      for (const a of AG.AGENTS) dial.classList.toggle('hl-' + a.key, a.key === key);
      dial.classList.toggle('is-hl', !!key);
    }
  };
  for (const n of document.querySelectorAll('[data-hl]')) {
    n.addEventListener('pointerenter', () => hl(n.dataset.hl));
    n.addEventListener('pointerleave', () => hl(null));
    n.addEventListener('focusin', () => hl(n.dataset.hl));
    n.addEventListener('focusout', () => hl(null));
  }
})();
