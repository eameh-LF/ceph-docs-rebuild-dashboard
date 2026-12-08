/* Ceph Documentation Rebuild: progress dashboard. Reads data.json and draws every section. */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const NS = 'http://www.w3.org/2000/svg';
  const PR_URL = 'https://github.com/ceph/ceph/pull/';
  const root = getComputedStyle(document.documentElement);
  const C = (name) => root.getPropertyValue(name).trim();
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DOOR_ORDER = ['Start Here', 'Deploy', 'Operate', 'Block'];
  const STAGE_CLASS = { 'With me': 'mine', 'In review': 'inreview', 'Waiting on another PR': 'waiting', 'Approved, awaiting merge': 'approved', Draft: 'draft', Merged: 'merged', Closed: 'closed' };
  const STATUS = { done: ['Done', 'done'], 'in review': ['In review', 'review'], 'in progress': ['In progress', 'progress'], 'not started': ['Not started', 'notstarted'] };

  function h(tag, attrs) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) kid.forEach((k) => append(el, k));
    else el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  function s(tag, attrs, text) {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v !== null && v !== undefined) el.setAttribute(k, v); });
    if (text !== undefined) el.textContent = text;
    return el;
  }
  // Text with its pull request numbers (#12345) made into links.
  function rich(text) {
    const frag = document.createDocumentFragment();
    String(text || '').split(/(#\d{5}\b)/).forEach((part) => {
      if (!part) return;
      if (/^#\d{5}$/.test(part)) frag.append(h('a', { href: PR_URL + part.slice(1) }, part));
      else frag.append(part);
    });
    return frag;
  }

  const nf = new Intl.NumberFormat('en-GB');
  const fmtN = (n) => (n === null || n === undefined || n === '' ? '' : nf.format(n));
  const fmtP = (p) => (p === null || p === undefined || p === '' ? '' : String(Math.round(p)));
  const toDate = (iso) => new Date(String(iso).slice(0, 10) + 'T00:00:00Z');
  const fmtD = (iso) => { if (!iso) return ''; const d = toDate(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const fmtDM = (iso) => { if (!iso) return ''; const d = toDate(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  const fmtLong = (iso) => { if (!iso) return ''; const d = toDate(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const days = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 0 ? `in ${n} days` : `${-n} days ago`);
  // Days from the reader's today to a date, so that "in 5 days" stays right between refreshes.
  const daysTo = (iso) => { const now = new Date(); return Math.round((toDate(iso) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86400000); };
  const chip = (label, cls) => h('span', { class: 'chip chip--' + cls }, label);

  /* Tooltip shared by the charts */
  const tip = $('#tip');
  function showTip(text, x, y) {
    tip.textContent = text;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let left = x + 14;
    let top = y + 16;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > window.innerHeight - 8) top = y - r.height - 12;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() { tip.hidden = true; }
  function withTip(el, text) {
    el.addEventListener('pointerenter', (e) => showTip(text, e.clientX, e.clientY));
    el.addEventListener('pointermove', (e) => showTip(text, e.clientX, e.clientY));
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('focus', () => { const r = el.getBoundingClientRect(); showTip(text, r.left + r.width / 2, r.bottom); });
    el.addEventListener('blur', hideTip);
    return el;
  }
  window.addEventListener('scroll', hideTip, { passive: true });

  // Draws a chart now and again when its box changes width.
  function responsive(el, draw) {
    let width = 0;
    const run = () => {
      const w = Math.round(el.clientWidth);
      if (!w || Math.abs(w - width) < 4) return;
      width = w;
      el.replaceChildren();
      draw(el, w);
    };
    run();
    if ('ResizeObserver' in window) new ResizeObserver(run).observe(el);
    else window.addEventListener('resize', run);
  }
  function niceMax(v, ticks) {
    const raw = Math.max(1, v) / ticks;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * p).find((m) => m >= raw);
    return { max: step * Math.ceil(Math.max(1, v) / step), step };
  }
  function clip(text, px, size) {
    const n = Math.floor(px / (size * 0.56));
    return text.length <= n ? text : text.slice(0, Math.max(1, n - 1)).trimEnd() + '…';
  }
  function meter(pct, color) {
    return h('div', { class: 'meter', role: 'presentation' }, h('span', { style: `width:${Math.max(0, Math.min(100, pct || 0))}%;background:${color}` }));
  }

  /* Header */
  function renderLead(d) {
    const k = d.kpis;
    const m = d.meta;
    const lead = $('#lead');
    const b = (t) => h('strong', null, t);
    lead.replaceChildren();
    const cs = m.current_steps || (m.current_step ? [m.current_step] : []);
    if (cs.length > 1) append(lead, [b(`Steps ${cs.slice(0, -1).join(', ')} and ${cs[cs.length - 1]} of ${m.steps_total}`), ' of the plan are under way. ']);
    else if (cs.length) append(lead, [b(`Step ${cs[0]} of ${m.steps_total}`), ' of the plan is under way. ']);
    append(lead, [b(fmtN(k.checked.value)), ` of the ${fmtN(k.checked.total)} pages in the door map (${fmtP(k.checked.pct)}%) have been checked against the source, and `,
      b(fmtN(k.newshape.value)), ` (${fmtP(k.newshape.pct)}%) are in the new shape. `,
      b(fmtN(k.merged.value)), ` of my ${fmtN(k.merged.total)} pull requests have merged`]);
    append(lead, d.deltas.merged_14d > 0 ? [', ', b(fmtN(d.deltas.merged_14d)), ' of them in the last 14 days.'] : '.');
    const t = $('#asof');
    t.textContent = m.as_of_text;
    t.setAttribute('datetime', m.as_of);
  }
  function renderHeroSide(d) {
    const st = d.steps.find((x) => x.step === d.meta.current_step);
    const side = $('#hero-side');
    if (!st) { side.replaceChildren(); return; }
    const next = d.dates[0];
    const len = Math.round((toDate(st.end) - toDate(st.start)) / 86400000) + 1;
    const left = Math.max(0, daysTo(st.end));
    const used = Math.max(0, Math.min(100, ((len - left - 1) / len) * 100));
    side.replaceChildren(
      h('div', { class: 'hero__label' }, (d.meta.current_steps || []).length > 1 ? 'Ends next' : 'Current step'),
      h('div', { class: 'hero__step' }, `Step ${st.step} of ${d.meta.steps_total}`),
      h('div', { class: 'hero__name' }, st.name),
      h('div', { class: 'hero__window' }, [st.window, st.status_text].filter(Boolean).join('. ')),
      h('div', { class: 'hero__track' }, statusBar(st, true), h('i', { class: 'hero__today', style: `left:${used}%` })),
      h('div', { class: 'hero__count' }, `${st.done} of ${st.total} deliverables done` + (st.in_review ? `, ${st.in_review} in review` : '') + (st.in_progress ? `, ${st.in_progress} in progress` : '') + `. ${left} days left. The red mark is today.`),
      next ? h('div', { class: 'hero__next' }, 'Next date: ', h('strong', null, next.label), `, ${fmtDM(next.date)} (${days(daysTo(next.date))})`) : null);
  }

  /* Headline figures */
  function sparkline(values) {
    const W = 160;
    const H = 26;
    const max = Math.max(1, ...values);
    const x = (i) => (values.length < 2 ? 0 : (i / (values.length - 1)) * (W - 4) + 2);
    const y = (v) => H - 3 - (v / max) * (H - 6);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'kpi__viz' });
    const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    svg.append(s('path', { d: `${path}L${x(values.length - 1)},${H}L${x(0)},${H}Z`, fill: C('--blue-100') }));
    svg.append(s('path', { d: path, fill: 'none', stroke: C('--royal'), 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    return svg;
  }
  function stageColor(stage) {
    return { 'With me': C('--amber'), 'In review': C('--blue'), 'Waiting on another PR': C('--violet'), 'Approved, awaiting merge': C('--green'), Draft: C('--line') }[stage] || C('--line');
  }
  function renderKpis(d) {
    const k = d.kpis;
    const tiles = [];
    const tile = (o) => {
      const el = h('div', { class: 'kpi', style: `--accent:${o.accent}` },
        h('div', { class: 'kpi__label' }, o.label),
        h('div', { class: 'kpi__value' }, o.value, o.unit ? h('small', null, o.unit) : null),
        h('div', { class: 'kpi__sub' }, o.sub, o.delta ? h('span', { class: 'kpi__delta' }, o.delta) : null),
        o.viz || null);
      if (o.tip) withTip(el, o.tip);
      tiles.push(el);
    };
    tile({ label: k.overall.label, value: fmtN(k.overall.value), unit: ` of ${fmtN(k.overall.total)}`, accent: C('--royal'),
      sub: `${fmtP(k.overall.pct)}% of the plan`, viz: meter(k.overall.pct, C('--royal')), tip: k.overall.definition });
    tile({ label: k.checked.label, value: fmtN(k.checked.value), unit: ` of ${fmtN(k.checked.total)}`, accent: C('--blue'),
      sub: `${fmtP(k.checked.pct)}% of the door map`, viz: meter(k.checked.pct, C('--blue')), tip: k.checked.definition });
    tile({ label: k.newshape.label, value: fmtN(k.newshape.value), unit: ` of ${fmtN(k.newshape.total)}`, accent: C('--royal'),
      sub: `${fmtP(k.newshape.pct)}% of the door map`, viz: meter(k.newshape.pct, C('--royal')), tip: k.newshape.definition });
    tile({ label: k.merged.label, value: fmtN(k.merged.value), accent: C('--green'),
      sub: `of ${fmtN(k.merged.total)} opened`, delta: d.deltas.merged_14d ? `+${d.deltas.merged_14d} in 14 days` : null,
      viz: sparkline(d.weekly.map((w) => w.merged_total)), tip: k.merged.definition });
    const pipe = d.pipeline.filter((p) => p.count);
    const total = pipe.reduce((a, p) => a + p.count, 0) || 1;
    tile({ label: k.open.label, value: fmtN(k.open.value), accent: C('--amber'),
      sub: `${fmtN(k.withme.value)} with me, ${fmtN(k.waiting.value)} in review or waiting`,
      viz: h('div', { class: 'stackbar', role: 'presentation' }, pipe.map((p) => h('span', { style: `width:${(p.count / total) * 100}%;background:${stageColor(p.stage)}` }))),
      tip: k.open.definition });
    tile({ label: 'Errors found', value: fmtN(k.errors.value) + '+', accent: C('--red'),
      sub: `${fmtN(k.harmful.value)} of them harmful`, tip: k.errors.definition });
    $('#kpis').replaceChildren(...tiles);
  }

  function renderOverview(d) {
    $('#focus').replaceChildren(...d.focus.map((f) => h('li', null, rich(f))));
    $('#dates').replaceChildren(...d.dates.map((x) => h('li', null, h('time', { datetime: x.date }, fmtD(x.date)), h('span', null, x.label), h('span', { class: 'days' }, days(daysTo(x.date))))));
    const mine = d.prs.filter((p) => p.stage === 'With me').sort((a, b) => (b.days_quiet || 0) - (a.days_quiet || 0) || b.number - a.number);
    $('#actions').replaceChildren(...mine.map((p) => h('li', null,
      h('a', { class: 'pr', href: p.url }, '#' + p.number),
      h('div', null, h('div', { class: 'what' }, p.title), p.next ? h('div', { class: 'next' }, rich(p.next)) : null),
      h('span', { class: 'quiet' }, p.days_quiet ? `quiet ${p.days_quiet} days` : 'active today'))));
    if (!mine.length) $('#actions').append(h('li', null, h('span'), h('span', { class: 'muted' }, 'Nothing waits on me just now.'), h('span')));
    const review = d.prs.filter((p) => p.stage === 'In review').sort((a, b) => b.number - a.number);
    $('#review-list').replaceChildren(...review.map((p) => h('li', null,
      h('a', { class: 'pr', href: p.url }, '#' + p.number),
      h('div', null, h('div', { class: 'what' }, p.title), p.summary ? h('div', { class: 'next' }, rich(p.summary)) : null),
      h('span'))));
    if (!review.length) $('#review-list').append(h('li', null, h('span'), h('span', { class: 'muted' }, 'Nothing is waiting for review just now.'), h('span')));
  }

  /* Roadmap */
  function drawGantt(el, W, d) {
    const steps = d.steps;
    const today = toDate(new Date().toISOString());
    const narrow = W < 640;
    const labelW = narrow ? 0 : Math.min(270, Math.max(180, W * 0.25));
    const rowH = narrow ? 60 : 46;
    const top = 28;
    const bottom = 26;
    const x0 = labelW + 6;
    const busyOf = (st) => (st.in_review || 0) + (st.in_progress || 0);
    const endedOf = (st) => toDate(st.end) < today && st.done < st.total;
    const countOf = (st) => `${st.done} of ${st.total} done` + (busyOf(st) ? `, ${busyOf(st)} under way` : '') + (endedOf(st) ? ', window ended' : '');
    // The right gutter carries each bar's count, so make it wide enough for the longest one.
    const gutter = Math.max(96, Math.min(Math.max(...steps.map((st) => countOf(st).length)) * 6.8 + 14, W * 0.32));
    const x1 = W - gutter;
    // The axis follows the data: whole months from the earliest start to the end of the latest end,
    // so a step that runs past the old fixed window stays inside the chart.
    const firstOf = (dt) => new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1));
    const nextOf = (dt) => new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
    const start = firstOf(new Date(Math.min(+today, ...steps.map((st) => +toDate(st.start)))));
    const end = nextOf(new Date(Math.max(+today, ...steps.map((st) => +toDate(st.end)))));
    const x = (dt) => x0 + ((dt - start) / (end - start)) * (x1 - x0);
    const H = top + steps.length * rowH + bottom;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const months = [];
    for (let m = new Date(start); m < end; m = nextOf(m)) months.push(m);
    // Name every nth month, so the labels never collide however long the plan runs.
    // The widest tick carries a year ("Sep 2026"), so that is the spacing to clear.
    const every = Math.max(1, Math.ceil(64 / ((x1 - x0) / Math.max(1, months.length))));
    let shownYear = 0;
    months.forEach((m, i) => {
      if (i % every !== 0) return;
      const X = x(m);
      svg.append(s('line', { x1: X, x2: X, y1: top - 8, y2: H - bottom + 4, stroke: C('--line-soft') }));
      const first = m.getUTCFullYear() !== shownYear;
      shownYear = m.getUTCFullYear();
      svg.append(s('text', { x: X + 4, y: 14, 'font-weight': first ? 600 : 400 }, MON[m.getUTCMonth()] + (first ? ' ' + m.getUTCFullYear() : '')));
    });
    svg.append(s('line', { x1: x(end), x2: x(end), y1: top - 8, y2: H - bottom + 4, stroke: C('--line-soft') }));
    const T = x(today);
    svg.append(s('line', { x1: T, x2: T, y1: top - 8, y2: H - bottom + 4, stroke: C('--ceph-red'), 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
    const anchor = T > W - 100 ? 'end' : 'start';
    svg.append(s('text', { x: anchor === 'end' ? T - 4 : T + 4, y: H - 6, fill: C('--red'), 'font-weight': 600, 'text-anchor': anchor }, 'Today, ' + fmtDM(today.toISOString())));
    el.setAttribute('aria-label', 'Plan timeline. ' + steps.map((st) => `Step ${st.step}, ${st.name}, ${st.window}: ${st.done} of ${st.total} deliverables done.`).join(' '));
    steps.forEach((st, i) => {
      const barH = narrow ? 20 : 24;
      const y = top + i * rowH + (narrow ? 24 : (rowH - barH) / 2);
      const xs = x(toDate(st.start));
      const xe = x(new Date(+toDate(st.end) + 86400000));
      const g = s('g', { style: 'cursor:pointer' });
      if (narrow) {
        g.append(s('text', { x: 0, y: y - 7, fill: C('--ink'), 'font-weight': 600, 'font-size': 13 }, clip(`Step ${st.step}. ${st.name}`, W - 10, 13)));
      } else {
        g.append(s('text', { x: 0, y: y + barH / 2 - 1, fill: C('--ink'), 'font-weight': 600, 'font-size': 13 }, `Step ${st.step}`));
        g.append(s('text', { x: 0, y: y + barH / 2 + 14, 'font-size': 12.5 }, clip(st.name, labelW - 12, 12.5)));
      }
      g.append(s('rect', { x: xs, y, width: Math.max(2, xe - xs), height: barH, rx: 6, fill: C('--blue-100'), stroke: C('--blue-200') }));
      const doneW = ((xe - xs) * (st.pct || 0)) / 100;
      const busy = busyOf(st);
      if (busy) g.append(s('rect', { x: xs, y, width: doneW + ((xe - xs) * busy) / st.total, height: barH, rx: 6, fill: C('--blue') }));
      if (doneW > 0) g.append(s('rect', { x: xs, y, width: doneW, height: barH, rx: 6, fill: C('--royal') }));
      const ended = endedOf(st);
      g.append(s('text', { x: xe + 6, y: y + barH / 2 + 4, fill: ended ? C('--amber') : C('--ink-2'), 'font-weight': 600 }, clip(countOf(st), W - xe - 10, 12)));
      withTip(g, `Step ${st.step}, ${st.name} (${st.window}): ${st.done} of ${st.total} deliverables done` +
        (st.in_review ? `, ${st.in_review} in review` : '') + (st.in_progress ? `, ${st.in_progress} in progress` : '') + '.');
      const open = () => { const det = document.getElementById('step-' + st.step); if (det) { det.open = true; det.scrollIntoView({ block: 'start' }); } };
      g.addEventListener('click', open);
      svg.append(g);
    });
    el.append(svg);
  }
  // One bar per step: done, then under way (in review or in progress), then not started.
  function statusBar(st, dark) {
    const w = (n) => `${(n / Math.max(1, st.total)) * 100}%`;
    const busy = (st.in_review || 0) + (st.in_progress || 0);
    return h('div', { class: 'stackbar', role: 'presentation' },
      st.done ? h('span', { style: `width:${w(st.done)};background:${dark ? '#fff' : C('--royal')}` }) : null,
      busy ? h('span', { style: `width:${w(busy)};background:${C('--blue')}` }) : null);
  }
  function renderSteps(d) {
    $('#steps').replaceChildren(...d.steps.map((st) => {
      const current = (d.meta.current_steps || [d.meta.current_step]).includes(st.step);
      const det = h('details', { class: 'step' + (current ? ' step--current' : ''), id: 'step-' + st.step, open: current });
      const counts = [`${st.done} of ${st.total} done`];
      if (st.in_review) counts.push(`${st.in_review} in review`);
      if (st.in_progress) counts.push(`${st.in_progress} in progress`);
      det.append(h('summary', null,
        h('span', { class: 'step__num' }, st.step),
        h('span', null, h('div', { class: 'step__name' }, st.name), h('div', { class: 'step__meta' }, [st.window, st.status_text].filter(Boolean).join(' · '))),
        h('span', { class: 'step__right' }, h('span', { class: 'step__count' }, counts.join(', ')), h('span', { class: 'step__bar' }, statusBar(st)))));
      det.append(h('div', { class: 'step__body' },
        st.summary ? h('p', null, rich(st.summary)) : null,
        st.next ? h('p', null, h('span', { class: 'label' }, 'Next: '), rich(st.next)) : null,
        h('ul', { class: 'deliverables' }, st.deliverables.map((x) => {
          const [label, cls] = STATUS[x.status] || [x.status, 'notstarted'];
          return h('li', null, h('span', null, chip(label, cls)), h('span', null, rich(x.item), x.prs ? h('span', { class: 'prs' }, rich(x.prs)) : null));
        }))));
      return det;
    }));
  }

  /* Coverage */
  function renderWaffle(d) {
    $('#waffle').replaceChildren(...d.doors.map((door) => {
      const cells = h('div', { class: 'waffle__cells', 'aria-hidden': 'true' });
      for (let i = 0; i < door.pages; i++) cells.append(h('i', { class: i < door.reshaped ? 'r' : i < door.reshaped + door.checked_only ? 'c' : null }));
      const text = `${door.name}: ${door.pages} pages, ${door.checked} checked against the source, ${door.reshaped} in the new shape.`;
      const meta = `${fmtN(door.pages)} pages, ${fmtP(door.pct_checked)}% checked` + (door.reshaped ? `, ${fmtP(door.pct_reshaped)}% new shape` : '');
      const row = h('div', { class: 'waffle__row', role: 'img', 'aria-label': text },
        h('div', null, h('div', { class: 'waffle__name' }, door.name), h('div', { class: 'waffle__meta' }, meta)),
        cells);
      return withTip(row, text);
    }));
  }
  function cellbar(pct, value, color) {
    return h('div', { class: 'cellbar' }, h('span', null, fmtP(pct) + '%'), meter(pct, color), h('span', { class: 'visually-hidden' }, ` (${value} pages)`));
  }
  function renderDoors(d) {
    const tb = $('#doors-table tbody');
    tb.replaceChildren();
    d.doors.forEach((door) => {
      const prDoor = door.area.replace(/^Door \d /, '');
      const hasPrs = door.prs_merged + door.prs_open > 0;
      const tr = h('tr', { class: 'row' },
        h('td', { class: 'strong' }, h('button', { type: 'button', class: 'rowbtn', 'aria-expanded': 'false' }, door.name)),
        h('td', { class: 'num' }, fmtN(door.pages)),
        h('td', { class: 'num' }, fmtN(door.checked)),
        h('td', { class: 'num' }, fmtN(door.reshaped)),
        h('td', { class: 'num' }, fmtN(door.prs_merged)),
        h('td', { class: 'num' }, fmtN(door.prs_open)),
        h('td', { class: 'wide' }, door.status));
      const det = h('tr', { class: 'detail', hidden: true }, h('td', { colspan: 7 }, h('div', { class: 'door-detail' },
        door.next_step ? h('p', null, h('strong', null, 'Next: '), rich(door.next_step)) : null,
        door.notes ? h('p', null, rich(door.notes)) : null,
        hasPrs ? h('button', { type: 'button', class: 'button' }, `Show the ${door.name} pull requests`) : null)));
      const toggle = () => { det.hidden = !det.hidden; tr.classList.toggle('is-open', !det.hidden); tr.querySelector('.rowbtn').setAttribute('aria-expanded', String(!det.hidden)); };
      tr.addEventListener('click', toggle);
      const b = det.querySelector('button');
      if (b) b.addEventListener('click', () => { Object.assign(R, { state: '', door: prDoor, stage: '', q: '' }); syncFilters(); renderRegister(); document.getElementById('register').scrollIntoView({ block: 'start' }); });
      tb.append(tr, det);
    });
  }

  /* Delivery */
  function drawThroughput(el, W, d) {
    const data = d.weekly.map((w) => ({ week: w.week, merged: w.merged, opened: w.opened, total: w.merged_total }));
    el.setAttribute('aria-label', 'Pull requests opened and merged each week. ' + data.map((x) => `Week of ${fmtD(x.week)}: ${x.opened} opened, ${x.merged} merged.`).join(' '));
    const H = 250;
    const m = { t: 14, r: 12, b: 28, l: 36 };
    const n = data.length;
    const band = (W - m.l - m.r) / n;
    const left = niceMax(Math.max(...data.map((x) => Math.max(x.merged, x.opened))), 4);
    const yL = (v) => H - m.b - (v / left.max) * (H - m.t - m.b);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    for (let v = 0; v <= left.max; v += left.step) {
      svg.append(s('line', { x1: m.l, x2: W - m.r, y1: yL(v), y2: yL(v), stroke: C('--line-soft') }));
      svg.append(s('text', { x: m.l - 8, y: yL(v) + 4, 'text-anchor': 'end' }, String(v)));
    }
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - m.l - m.r) / 66))));
    data.forEach((x, i) => {
      const bx = m.l + i * band;
      const bw = Math.max(2, band * 0.34);
      svg.append(s('rect', { x: bx + band / 2 - bw - 1, y: yL(x.opened), width: bw, height: H - m.b - yL(x.opened), rx: 2, fill: C('--blue') }));
      svg.append(s('rect', { x: bx + band / 2 + 1, y: yL(x.merged), width: bw, height: H - m.b - yL(x.merged), rx: 2, fill: C('--royal') }));
      if (i % every === 0) svg.append(s('text', { x: bx + band / 2, y: H - 8, 'text-anchor': 'middle' }, fmtDM(x.week)));
    });
    svg.append(s('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: C('--line') }));
    data.forEach((x, i) => {
      const hit = s('rect', { x: m.l + i * band, y: m.t, width: band, height: H - m.t - m.b, fill: 'transparent' });
      withTip(hit, `Week of ${fmtD(x.week)}: ${x.merged} merged, ${x.opened} opened, ${x.total} merged in all.`);
      svg.append(hit);
    });
    el.append(svg);
  }
  function renderPipeline(d) {
    const open = d.pipeline.filter((p) => p.count);
    const total = open.reduce((a, p) => a + p.count, 0);
    const merged = d.prs.filter((p) => p.state === 'Merged').length;
    const closed = d.prs.filter((p) => p.state === 'Closed').length;
    const bar = h('div', { class: 'pipeline__bar', role: 'img', 'aria-label': open.map((p) => `${p.stage}: ${p.count}`).join(', ') },
      open.map((p) => withTip(h('span', { style: `width:${(p.count / Math.max(1, total)) * 100}%;background:${stageColor(p.stage)}` }), `${p.stage}: ${p.count}`)));
    const list = h('ul', { class: 'pipeline__list' }, open.map((p) => h('li', null, h('span', { class: 'swatch', style: `background:${stageColor(p.stage)}` }), h('span', null, p.stage), h('b', null, fmtN(p.count)))));
    const approvals = d.activity.filter((a) => a.event === 'Approved').length;
    $('#pipeline').replaceChildren(bar, list, h('p', { class: 'pipeline__note' }, `${fmtN(total)} open. ${fmtN(merged)} merged and ${fmtN(closed)} closed since 14 September 2026. ${fmtN(approvals)} approvals in the last 14 days.`));
    $('#fixes').replaceChildren(...d.fixes.map((f) => {
      const pct = f.total ? (f.merged / f.total) * 100 : 0;
      return h('div', { class: 'fix' }, h('div', { class: 'fix__head' }, h('span', null, f.label), h('b', null, `${f.merged} of ${f.total}`)), meter(pct, C('--green')));
    }));
  }
  /* Accuracy */
  function drawErrors(el, W, d) {
    const rows = d.audits;
    el.setAttribute('aria-label', 'Errors found by door. ' + rows.map((r) => `${r.door}: ${r.errors} errors, ` + (r.harmful === null ? 'not graded for harm.' : `${r.harmful} harmful.`)).join(' '));
    const narrow = W < 560;
    const labelW = narrow ? 0 : 86;
    const valueW = narrow ? 0 : 180;
    const rowH = narrow ? 52 : 40;
    const barH = 18;
    const H = rows.length * rowH + 6;
    const max = Math.max(...rows.map((r) => r.errors));
    const bw = W - labelW - valueW - 8;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const defs = s('defs');
    const pat = s('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pat.append(s('rect', { width: 6, height: 6, fill: '#fff' }), s('rect', { width: 3, height: 6, fill: C('--blue-200') }));
    defs.append(pat);
    svg.append(defs);
    rows.forEach((r, i) => {
      const y = i * rowH + (narrow ? 22 : (rowH - barH) / 2);
      const value = `${fmtN(r.errors)} errors` + (r.harmful === null ? ', not graded' : `, ${fmtN(r.harmful)} harmful`);
      if (narrow) svg.append(s('text', { x: 0, y: y - 6, fill: C('--ink'), 'font-weight': 600 }, `${r.door}: ${value}`));
      else svg.append(s('text', { x: 0, y: y + barH / 2 + 4, fill: C('--ink'), 'font-weight': 600 }, r.door));
      const total = (r.errors / max) * bw;
      const harm = r.harmful === null ? 0 : (r.harmful / max) * bw;
      const g = s('g');
      g.append(s('rect', { x: labelW, y, width: total, height: barH, rx: 4, fill: r.harmful === null ? 'url(#hatch)' : C('--blue-200'), stroke: r.harmful === null ? C('--blue-200') : null }));
      if (harm) g.append(s('rect', { x: labelW, y, width: harm, height: barH, rx: 4, fill: C('--red') }));
      withTip(g, `${r.door}: ${value}. ${fmtN(r.items)} statements, commands and examples checked.`);
      svg.append(g);
      if (!narrow) svg.append(s('text', { x: labelW + total + 8, y: y + barH / 2 + 4, fill: C('--ink-2') }, value));
    });
    el.append(svg);
  }
  function renderAccuracyStats(d) {
    const k = d.kpis;
    const items = d.audits.reduce((a, r) => a + (r.items || 0), 0);
    const stat = (value, label) => h('div', null, h('div', { class: 'stat__value' }, value), h('div', { class: 'stat__label' }, label));
    $('#accuracy-stats').replaceChildren(
      stat(fmtN(k.errors.value), 'errors found on the live pages, a lower bound, each counted once per line'),
      stat(fmtN(k.harmful.value), `harmful errors, ${fmtP(k.harmful.pct)}% of the ${fmtN(k.harmful.total)} graded for harm`),
      stat(fmtN(items), 'statements, commands and examples checked in the audits'));
  }

  /* Risks */
  function renderRisks(d) {
    const tb = $('#risks-table tbody');
    tb.replaceChildren(...d.risks.map((r) => {
      const dates = [];
      if (r.due) dates.push(h('div', { class: 'due' }, `Due ${fmtD(r.due)} (${days(daysTo(r.due))})`));
      if (r.since) dates.push(h('div', null, `Since ${fmtD(r.since)}`));
      const unnamed = (String(r.prs || '').match(/#\d{5}/g) || []).some((n) => !String(r.detail).includes(n) && !String(r.title).includes(n));
      return h('tr', null,
        h('td', null, h('span', { class: 'risk-type' }, r.type), h('span', { class: 'risk-title' }, r.title),
          h('details', { class: 'risk-detail' }, h('summary', null, 'Details'), rich(r.detail), unnamed ? [' See ', rich(r.prs), '.'] : null)),
        h('td', null, chip(r.impact, String(r.impact).toLowerCase())),
        h('td', null, r.owner),
        h('td', null, rich(r.next_step)),
        h('td', { class: 'dates-cell' }, dates));
    }));
    if (!d.risks.length) tb.append(h('tr', null, h('td', { colspan: 5, class: 'muted' }, 'No open risks or decisions.')));
  }

  /* Pull request register */
  const R = { state: 'open', door: '', stage: '', q: '', sort: '', dir: -1 };
  let DATA = null;
  function syncFilters() {
    document.querySelectorAll('#f-state button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === R.state)));
    $('#f-door').value = R.door;
    $('#f-stage').value = R.stage;
    $('#f-search').value = R.q;
  }
  function renderFilters(d) {
    const doors = Array.from(new Set(d.prs.map((p) => p.door))).sort((a, b) => (DOOR_ORDER.indexOf(a) + 1 || 99) - (DOOR_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
    $('#f-door').replaceChildren(new Option('All doors', ''), ...doors.map((x) => new Option(x, x)));
    const stages = Object.keys(STAGE_CLASS).filter((st) => d.prs.some((p) => p.stage === st));
    $('#f-stage').replaceChildren(new Option('All stages', ''), ...stages.map((x) => new Option(x, x)));
    document.querySelectorAll('#f-state button').forEach((b) => b.addEventListener('click', () => { R.state = b.dataset.value; syncFilters(); renderRegister(); }));
    $('#f-door').addEventListener('change', (e) => { R.door = e.target.value; renderRegister(); });
    $('#f-stage').addEventListener('change', (e) => { R.stage = e.target.value; renderRegister(); });
    $('#f-search').addEventListener('input', (e) => { R.q = e.target.value; renderRegister(); });
    document.querySelectorAll('#register-table .sort').forEach((b) => b.addEventListener('click', () => {
      R.dir = R.sort === b.dataset.key ? -R.dir : -1;
      R.sort = b.dataset.key;
      document.querySelectorAll('#register-table .sort').forEach((o) => o.removeAttribute('aria-sort'));
      b.setAttribute('aria-sort', R.dir > 0 ? 'ascending' : 'descending');
      renderRegister();
    }));
    syncFilters();
  }
  function renderRegister() {
    const d = DATA;
    const q = R.q.trim().toLowerCase().replace(/^#/, '');
    let rows = d.prs.filter((p) => {
      if (R.state === 'open' && !(p.state === 'Open' || p.state === 'Draft')) return false;
      if (R.state && R.state !== 'open' && p.state !== R.state) return false;
      if (R.door && p.door !== R.door) return false;
      if (R.stage && p.stage !== R.stage) return false;
      if (q && !(String(p.number).includes(q) || p.title.toLowerCase().includes(q) || (p.batch || '').toLowerCase().includes(q))) return false;
      return true;
    });
    if (R.sort) rows = rows.slice().sort((a, b) => ((a[R.sort] || '') > (b[R.sort] || '') ? 1 : (a[R.sort] || '') < (b[R.sort] || '') ? -1 : 0) * R.dir);
    const tb = $('#register-table tbody');
    tb.replaceChildren();
    rows.forEach((p) => {
      const active = p.state === 'Open' || p.state === 'Draft';
      const tr = h('tr', { class: 'row', id: 'pr-' + p.number },
        h('td', { class: 'num' }, h('a', { href: p.url }, String(p.number))),
        h('td', { class: 'title-cell' }, h('button', { type: 'button', class: 'rowbtn', 'aria-expanded': 'false' }, p.title)),
        h('td', null, p.door),
        h('td', null, chip(p.stage, STAGE_CLASS[p.stage] || 'plain')),
        h('td', null, p.branch),
        h('td', { class: 'date' }, fmtD(p.opened)),
        h('td', { class: 'date' }, fmtD(p.merged)),
        h('td', { class: 'num' }, fmtN(p.days_open)));
      const facts = [
        ['What it changes', p.summary],
        [p.state === 'Closed' ? 'Why it closed' : 'What happens next', p.next],
        ['Depends on', p.depends_on],
        ['Review', p.review],
        ['Quiet for', active && p.days_quiet !== null && p.days_quiet !== undefined ? `${p.days_quiet} days` : ''],
        ['Batch', p.batch],
        ['Closed', p.closed ? fmtD(p.closed) : ''],
      ].filter((f) => f[1]);
      const det = h('tr', { class: 'detail', hidden: true }, h('td', { colspan: 8 },
        h('dl', { class: 'detail-grid' }, facts.map((f) => [h('dt', null, f[0]), h('dd', null, rich(f[1]))]),
          h('dt', null, 'On GitHub'), h('dd', null, h('a', { href: p.url }, `ceph/ceph#${p.number}`)))));
      const toggle = () => { det.hidden = !det.hidden; tr.classList.toggle('is-open', !det.hidden); tr.querySelector('.rowbtn').setAttribute('aria-expanded', String(!det.hidden)); };
      tr.addEventListener('click', (e) => { if (!e.target.closest('a')) toggle(); });
      tb.append(tr, det);
    });
    if (!rows.length) tb.append(h('tr', null, h('td', { colspan: 8, class: 'muted' }, 'No pull request matches these filters.')));
    $('#register-count').textContent = `Showing ${rows.length} of ${d.prs.length} pull requests.`;
  }

  /* Milestones and definitions */
  function renderMilestones(d) {
    const all = d.milestones.slice().reverse();
    const show = 10;
    const ol = $('#timeline');
    const more = $('#timeline-more');
    const draw = (n) => ol.replaceChildren(...all.slice(0, n).map((m) => h('li', null, h('time', { datetime: m.date }, fmtD(m.date)),
      h('div', { class: 'ev' }, rich(m.event), m.prs ? h('span', { class: 'prs' }, rich(m.prs)) : null))));
    draw(show);
    if (all.length > show) {
      more.hidden = false;
      more.textContent = `Show the ${all.length - show} earlier milestones`;
      more.addEventListener('click', () => { draw(all.length); more.hidden = true; });
    }
  }
  function renderDefinitions(d) {
    const dl = $('#definitions');
    dl.replaceChildren();
    Object.values(d.kpis).filter((k) => k.definition).forEach((k) => dl.append(h('dt', null, k.label), h('dd', null, rich(k.definition))));
  }

  /* Section links follow the reader */
  function trackSections() {
    const links = new Map(Array.from(document.querySelectorAll('.sections a')).map((a) => [a.getAttribute('href').slice(1), a]));
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.removeAttribute('aria-current'));
      const a = links.get(e.target.id);
      if (a) a.setAttribute('aria-current', 'true');
    }), { rootMargin: '-40% 0px -55% 0px' });
    links.forEach((a, id) => { const sec = document.getElementById(id); if (sec) io.observe(sec); });
  }
  function openFromHash() {
    const m = location.hash.match(/^#pr-(\d{5})$/);
    if (!m) return;
    Object.assign(R, { state: '', door: '', stage: '', q: m[1] });
    syncFilters();
    renderRegister();
    const tr = document.getElementById('pr-' + m[1]);
    if (tr) { tr.click(); tr.scrollIntoView({ block: 'center' }); }
  }

  function render(d) {
    DATA = d;
    $('#loading').hidden = true;
    renderLead(d);
    renderHeroSide(d);
    renderKpis(d);
    renderOverview(d);
    responsive($('#gantt'), (el, w) => drawGantt(el, w, d));
    renderSteps(d);
    renderWaffle(d);
    renderDoors(d);
    responsive($('#throughput'), (el, w) => drawThroughput(el, w, d));
    renderPipeline(d);
    responsive($('#errors'), (el, w) => drawErrors(el, w, d));
    renderAccuracyStats(d);
    renderRisks(d);
    renderFilters(d);
    renderRegister();
    renderMilestones(d);
    renderDefinitions(d);
    trackSections();
    openFromHash();
  }

  fetch('data.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then(render)
    .catch(() => { $('#loading').hidden = true; $('#load-error').hidden = false; });
})();
