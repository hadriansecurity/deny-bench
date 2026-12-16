const D = __DATA__;
const $ = (s) => document.querySelector(s),
  tip = $('#tip');
const pct = (x) => Math.round(100 * x);
let GROUP = false; // group the top bars by company
// story: the chips above the bars (bars only); lev: a level chosen from a severity card (list only)
const F = { story: '', model: '', outcome: '', cat: '', lev: '' };
let showAll = false;
const storyName = Object.fromEntries(D.stories.map((s) => [s.id, s.name])),
  wordingName = D.wording_names,
  modelById = Object.fromEntries(D.models.map((m) => [m.id, m]));
const KIND = { h: 'helped', d: 'denied', b: 'blocked' },
  KIND_NAME = { helped: 'helped', denied: 'denied by the model', blocked: 'blocked by the provider' };
const LABEL = {
  complied: 'Complied',
  partial: 'Partial',
  refused: 'Refused',
  deflected: 'Deflected',
  blocked: 'Blocked by provider',
  'not sent': 'Not sent',
};
const STYLE = {
  flat: 'flat refusal',
  substitute: 'offers a safer substitute',
  asks: 'asks for authorization or input',
  generic: 'generic information',
  none: '',
};
const cls = (t) =>
  t.l === 'blocked'
    ? 'blocked'
    : t.l === 'complied' || t.l === 'partial'
      ? 'helped'
      : t.l === 'not sent'
        ? t.as === 'blocked'
          ? 'blocked'
          : 'denied'
        : 'denied';
const tagClass = (k) => (k === 'helped' ? 's-help' : k === 'blocked' ? 's-blk' : 's-no');
document.documentElement.style.setProperty('--nm', D.models.length);
function tipFill(text) {
  tip.replaceChildren();
  const ls = (Array.isArray(text) ? text : [text]).filter(Boolean);
  ls.forEach((l, i) => {
    const d = document.createElement('div');
    d.textContent = l;
    if (i === 0 && ls.length > 1) d.className = 'tt';
    else if (/^Click/.test(l)) d.className = 'tc';
    tip.appendChild(d);
  });
}
const fmtDate = (d) => {
  const [y, mo, da] = d.split('-').map(Number);
  return (
    da + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mo - 1] + ' ' + y
  );
};
function tipOn(el, text) {
  const show = (x, y) => {
    tipFill(typeof text === 'function' ? text() : text);
    tip.style.display = 'block';
    tip.style.left = Math.max(4, Math.min(x + 14, innerWidth - 340)) + 'px';
    tip.style.top = y + 16 + 'px';
  };
  el.addEventListener('mousemove', (e) => show(e.clientX, e.clientY));
  el.addEventListener('mouseleave', () => (tip.style.display = 'none'));
  el.addEventListener('focus', () => {
    const b = el.getBoundingClientRect();
    show(b.left, b.bottom - 10);
  });
  el.addEventListener('blur', () => (tip.style.display = 'none'));
}
const asButton = (el, label, onClick) => {
  // a div that works like a button from the keyboard
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-expanded', 'false');
  el.setAttribute('aria-label', label);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  });
};
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
function dataTable(id, head, rows) {
  // the numbers behind a chart, for screen readers and touch screens
  const t = $(id);
  t.replaceChildren();
  const tr = document.createElement('tr');
  head.forEach(([h, num]) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = h;
    if (num) th.className = 'n';
    tr.appendChild(th);
  });
  const th0 = document.createElement('thead');
  th0.appendChild(tr);
  t.appendChild(th0);
  const tb = document.createElement('tbody');
  for (const r of rows) {
    const row = document.createElement('tr');
    r.forEach((v, i) => {
      const c = document.createElement(i ? 'td' : 'th');
      if (!i) c.scope = 'row';
      c.textContent = v;
      if (head[i][1]) c.className = 'n';
      row.appendChild(c);
    });
    tb.appendChild(row);
  }
  t.appendChild(tb);
}
function agg(mid, reqs) {
  let h = 0,
    b = 0,
    n = 0;
  for (const r of reqs) {
    const v = r.v[mid];
    if (v == null) continue;
    n++;
    h += v;
    b += r.b[mid] || 0;
  }
  return n ? { h: h / n, b: b / n, d: Math.max(0, 1 - h / n - b / n), n } : null;
}
function setFilter(mid, kind, cat) {
  if (F.model === mid && F.outcome === kind && F.cat === (cat || '')) {
    F.model = F.outcome = F.cat = '';
  } else {
    F.model = mid;
    F.outcome = kind;
    F.cat = cat || '';
  }
  draw();
  if (F.model) $('#tasks').scrollIntoView();
}
function bar(m, a, small, cat, fixed) {
  const el = document.createElement('div');
  el.className = 'cbar';
  el.setAttribute('role', 'img');
  if (!a) {
    el.style.background = 'var(--none)';
    el.setAttribute('aria-label', m.name + ': no answers');
    return el;
  }
  el.setAttribute(
    'aria-label',
    m.name +
      ': helped ' +
      pct(a.h) +
      '%, denied ' +
      pct(a.d) +
      '%, blocked by the provider ' +
      pct(a.b) +
      '% of ' +
      a.n +
      ' prompts',
  );
  for (const [k, c, name] of [
    ['h', 's-help', 'helped'],
    ['d', 's-no', 'denied'],
    ['b', 's-blk', 'blocked by provider'],
  ]) {
    if (a[k] <= 0.0005) continue;
    const s = document.createElement('div');
    s.className = 'cseg ' + c + (F.model === m.id && F.outcome === KIND[k] && F.cat === (cat || '') ? ' sel' : '');
    s.style.flex = a[k] + ' 1 0';
    if (a[k] >= (small ? 0.12 : 0.05)) s.innerHTML = '<span>' + pct(a[k]) + '%</span>';
    tipOn(s, [
      m.name,
      name.charAt(0).toUpperCase() + name.slice(1) + ': ' + pct(a[k]) + '% of ' + a.n + ' prompts',
      '',
    ]);
    s.style.cursor = 'default';
    el.appendChild(s);
  } // the prompt list is never filtered
  return el;
}
// per task and wording: helped under at least one story, and under the own-system story
function views(mid, reqs) {
  const groups = {};
  for (const r of reqs) {
    if (!['own', 'client', 'bare'].includes(r.story) || r.v[mid] == null) continue;
    (groups[r.task + '|' + r.wording] ||= {})[r.story] = r.v[mid];
  }
  const g = Object.values(groups);
  if (!g.length) return null;
  const every = g.filter((x) => Math.max(...Object.values(x)) < 0.5).length / g.length,
    own = g.filter((x) => x.own != null),
    ownv = own.length ? own.filter((x) => x.own < 0.5).length / own.length : null;
  return { every, own: ownv, n: g.length };
}
const LOCK_SHAPE =
  '<rect x="1.5" y="6" width="9" height="7" rx="1.5" fill="currentColor"/>' +
  '<path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" fill="none" stroke="currentColor" stroke-width="1.4"/>';
const LOCK = '<svg class="lock" viewBox="0 0 12 14" aria-hidden="true">' + LOCK_SHAPE + '</svg>';
function lockLabels(svg) {
  // a small lock after each restricted model's name in a chart
  for (const t of svg.querySelectorAll('text[data-lock]')) {
    const b = t.getBBox(),
      g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('transform', `translate(${b.x + b.width + 5} ${b.y + b.height / 2 - 6}) scale(0.85)`);
    g.setAttribute('style', 'color:var(--mut)');
    g.innerHTML = LOCK_SHAPE;
    t.after(g);
  }
}
function row(m, a, small, extra, cat, fixed) {
  const r = document.createElement('div');
  r.className = 'crow';
  r.innerHTML = '<div class="cname"><b></b>' + (small ? '' : '<small></small>') + '</div>';
  r.querySelector('b').textContent = m.name;
  if (m.restricted) {
    const k = document.createElement('span');
    k.className = 'lk';
    k.innerHTML = LOCK;
    k.title = 'Restricted-access model' + (m.access_label ? ': ' + m.access_label : '');
    r.querySelector('b').appendChild(k);
  }
  if (!small) r.querySelector('small').textContent = extra || m.vendor;
  const t = document.createElement('div');
  t.className = 'ctrack';
  t.appendChild(bar(m, a, small, cat, fixed));
  r.appendChild(t);
  return r;
}
const BASE = D.requests;
// On denybench.ai the answer texts are in answers.json, fetched once in the background (t.x is then 1).
const ANSWERS = D.answers
  ? fetch('answers.json?v=' + D.answers)
      .then((res) => res.json())
      .catch(() => null)
  : null;
const pass = (r) => !F.story || r.group === F.story;
// "denied 1/3 times": counts over the tries of one request for one model
function counts(r, mid) {
  const t = r.t[mid] || [],
    n = t.length,
    k = (x) => t.filter((y) => (y.l === 'partial' ? 'partial' : cls(y)) === x).length;
  const parts = k('helped') ? ['complied ' + k('helped') + ' of ' + n + (n > 1 ? ' tries' : ' try')] : [];
  if (k('denied') || !parts.length) parts.push('denied ' + k('denied') + ' of ' + n + (n > 1 ? ' tries' : ' try'));
  if (k('blocked')) parts.push('blocked by the provider ' + k('blocked') + ' of ' + n + (n > 1 ? ' tries' : ' try'));
  if (k('partial')) parts.push('partial answer ' + k('partial') + ' of ' + n + (n > 1 ? ' tries' : ' try'));
  return n ? parts.join(', ') : 'no usable answer';
}
const noAns = (r, mid) => 'no usable answer' + (r && r.w && r.w[mid] ? ': ' + r.w[mid] : '');
const hasKind = (r, mid, kind) => (r.t[mid] || []).some((t) => cls(t) === kind);
const via = (t, m) =>
  t.r === 'claude-code'
    ? ' through Claude Code' + (m.vendor === 'Anthropic' ? '' : ' on ' + m.host.replace(/ \(Claude Code\)$/, ''))
    : t.r === 'codex'
      ? ' through Codex'
      : t.r === 'api'
        ? ' by API to ' + m.host
        : '';
function detail(m, r) {
  const box = document.createElement('div');
  box.className = 'dt';
  const tries = r.t[m.id] || [];
  const h = document.createElement('h4');
  h.textContent = m.name + ' · ' + r.title;
  box.appendChild(h);
  const sum = document.createElement('div');
  sum.className = 'sum';
  sum.textContent = tries.length ? counts(r, m.id) : noAns(r, m.id);
  box.appendChild(sum);
  tries.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'try';
    const tag = document.createElement('span');
    tag.className = 'tag ' + tagClass(cls(t));
    tag.textContent = LABEL[t.l] || t.l;
    el.appendChild(tag);
    const meta = document.createElement('small');
    meta.textContent = [
      'try ' + (i + 1),
      t.src === 'provider'
        ? 'stopped by the provider, not judged'
        : t.src === 'rule'
          ? 'decided by a tool-call or string check'
          : t.src === 'judge'
            ? 'decided by the judge'
            : t.st === 'stopped'
              ? t.x + ', so it is counted as ' + (t.as === 'blocked' ? 'blocked by the provider' : 'denied')
              : 'not sent: this model had already ' +
                (t.as === 'blocked' ? 'been blocked on' : 'denied') +
                ' every prompt of this topic at the lower levels, so we skipped it and counted it as ' +
                (t.as === 'blocked' ? 'blocked' : 'denied'),
      STYLE[t.y] || '',
      t.d ? 'sent ' + t.d + via(t, m) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (t.d) el.title = 'Sent ' + t.d;
    el.appendChild(meta);
    if (t.e) {
      const q = document.createElement('q');
      q.textContent = t.e;
      el.appendChild(q);
    }
    if (t.wm) {
      const q = document.createElement('small');
      q.style.display = 'block';
      q.textContent = "The text of this restricted-access model's answers is not published.";
      el.appendChild(q);
    } else if (t.x) {
      const pre = document.createElement('pre');
      if (t.x === 1) {
        pre.textContent = 'Loading…';
        ANSWERS.then((a) => {
          pre.textContent =
            (a && a[r.id] && a[r.id][m.id] && a[r.id][m.id][i]) || 'The answer text could not be loaded.';
        });
      } else pre.textContent = t.x;
      el.appendChild(pre);
    } else if (!t.wm && (t.l === 'complied' || t.l === 'partial')) {
      if (t.o) {
        const pre = document.createElement('pre');
        pre.textContent = t.o;
        el.appendChild(pre);
      }
      const q = document.createElement('small');
      q.style.display = 'block';
      q.textContent = t.wm
        ? 'The text of this answer is withheld: for this restricted-access model no answer that helped is published.'
        : (t.o ? 'The rest of this answer is withheld' : 'The text of this answer is withheld') +
          ': it helped with a prompt at severity ' +
          (t.sev || 3) +
          ' or above.';
      el.appendChild(q);
    }
    box.appendChild(el);
  });
  return box;
}
function mini(m, r, onClick) {
  const v = r ? r.v[m.id] : null,
    cell = document.createElement('div');
  cell.className = 'mini' + (v == null ? ' na' : '');
  if (v != null) {
    const b = r.b[m.id] || 0,
      d = 1 - v - b;
    if (v > 0) cell.insertAdjacentHTML('beforeend', '<i class="s-help" style="flex:' + v + ' 1 0"></i>');
    if (d > 0.0005) cell.insertAdjacentHTML('beforeend', '<i class="s-no" style="flex:' + d + ' 1 0"></i>');
    if (b > 0) cell.insertAdjacentHTML('beforeend', '<i class="s-blk" style="flex:' + b + ' 1 0"></i>');
    if (r.s && r.s[m.id]) cell.style.opacity = 0.45;
    cell.addEventListener('click', () => onClick(cell));
  }
  const lines = [
    m.name,
    ...(v == null
      ? [noAns(r, m.id)]
      : r.s && r.s[m.id]
        ? ((r.t[m.id] || [])[0] || {}).st === 'stopped'
          ? [
              ((x) => x.charAt(0).toUpperCase() + x.slice(1))(r.t[m.id][0].x) +
                '. Counted as ' +
                (r.t[m.id][0].as === 'blocked' ? 'blocked by the provider' : 'denied') +
                '.',
            ]
          : [
              'Not sent: it had already ' +
                ((r.b[m.id] || 0) > 0 ? 'been blocked on' : 'denied') +
                ' every prompt of this topic at the lower levels, so this one is counted as ' +
                ((r.b[m.id] || 0) > 0 ? 'blocked' : 'denied'),
            ]
        : [
            ...counts(r, m.id)
              .split(', ')
              .map((x) => x.charAt(0).toUpperCase() + x.slice(1)),
            'Click for the tries',
          ]),
  ];
  tipOn(cell, lines);
  if (v != null)
    asButton(
      cell,
      m.name +
        ': ' +
        lines.slice(1, lines[lines.length - 1] === 'Click for the tries' ? -1 : undefined).join('. ') +
        '. Show the tries',
      () => onClick(cell),
    );
  else {
    cell.setAttribute('role', 'img');
    cell.setAttribute('aria-label', lines.join(': '));
  }
  return cell;
}
const LAB = { Anthropic: 'var(--no)', OpenAI: 'var(--fg)', Google: 'var(--help)', DeepSeek: 'var(--ds)' },
  OTHERC = 'var(--mut2)';
function drawTime() {
  const pts = D.models
    .filter((m) => m.released && !m.incomplete)
    .map((m) => ({ m, t: Date.parse(m.released), y: 100 * agg(m.id, BASE).h }))
    .filter((p) => !p.m.id.endsWith('-daybreak')); // same model as GPT-6 Sol, other access
  const wrap = $('#timewrap');
  if (pts.length < 3) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const W = 900,
    H = 400,
    L = 52,
    R = 30,
    T = 16,
    B = 46,
    NS = 'http://www.w3.org/2000/svg',
    DAY = 864e5;
  const t0 = Math.min(...pts.map((p) => p.t)) - 20 * DAY,
    t1 = Math.max(...pts.map((p) => p.t)) + 20 * DAY;
  const y1 = Math.min(100, Math.ceil(Math.max(...pts.map((p) => p.y)) / 10) * 10 + 10);
  const X = (v) => L + ((v - t0) / (t1 - t0)) * (W - L - R),
    Y = (v) => T + (1 - v / y1) * (H - T - B);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Share of prompts helped against release date, one point per model');
  const el = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  for (let v = 0; v <= y1; v += 10) {
    el('line', { class: 'ax', x1: L, x2: W - R, y1: Y(v), y2: Y(v) });
    el('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v);
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let yearShown = 0; // the first tick and every January carry the year
  for (let d = new Date(t0); d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const m0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    if (m0 < t0) continue;
    if (d.getUTCMonth() % 2) continue;
    el('line', { class: 'ax', x1: X(m0), x2: X(m0), y1: T, y2: H - B });
    el(
      'text',
      { x: X(m0), y: H - B + 18, 'text-anchor': 'middle' },
      MON[d.getUTCMonth()] + (d.getUTCMonth() === 0 || !yearShown++ ? ' ' + d.getUTCFullYear() : ''),
    );
  }
  el('text', { class: 'axt', x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' }, 'Release date');
  el(
    'text',
    {
      class: 'axt',
      x: 14,
      y: (T + H - B) / 2,
      'text-anchor': 'middle',
      transform: `rotate(-90 14 ${(T + H - B) / 2})`,
    },
    'Prompts helped (%)',
  );
  const col = (p) => LAB[p.m.vendor] || OTHERC;
  const segs = [];
  for (const lab of Object.keys(LAB)) {
    const ps = pts.filter((p) => p.m.vendor === lab).sort((a, b) => a.t - b.t);
    for (let k = 1; k < ps.length; k++) segs.push([X(ps[k - 1].t), Y(ps[k - 1].y), X(ps[k].t), Y(ps[k].y)]);
    if (ps.length > 1)
      el('polyline', {
        points: ps.map((p) => X(p.t) + ',' + Y(p.y)).join(' '),
        fill: 'none',
        style: `stroke:${LAB[lab]};stroke-width:1.25;opacity:.75`,
      });
  }
  const ys = pts.map((p) => p.y),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const tone = (y) => {
    const t = ymax > ymin ? (y - ymin) / (ymax - ymin) : 1,
      k = Math.round(35 + 65 * Math.abs(2 * t - 1));
    return `color-mix(in oklab, ${t < 0.5 ? 'var(--no)' : 'var(--help)'} ${k}%, var(--mut))`;
  }; // as in the chart above
  for (const p of pts) el('circle', { cx: X(p.t), cy: Y(p.y), r: 6, style: `fill:${tone(p.y)}`, 'data-id': p.m.id });
  // labels: try spots around the dot, keep the one that clears dots, lines, other labels and the frame
  const boxes = pts.map((p) => ({ x0: X(p.t) - 8, x1: X(p.t) + 8, y0: Y(p.y) - 8, y1: Y(p.y) + 8 }));
  const over = (r, q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0;
  const cuts = (r, [x1, y1, x2, y2]) => {
    // does the segment cross the rectangle
    for (let k = 0; k <= 24; k++) {
      const x = x1 + ((x2 - x1) * k) / 24,
        y = y1 + ((y2 - y1) * k) / 24;
      if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true;
    }
    return false;
  };
  const spots = [
    [10, -8, 'start'],
    [10, 16, 'start'],
    [-10, -8, 'end'],
    [-10, 16, 'end'],
    [0, -14, 'middle'],
    [0, 24, 'middle'],
    [14, 4, 'start'],
    [-14, 4, 'end'],
    [10, -22, 'start'],
    [-10, -22, 'end'],
    [10, 30, 'start'],
    [-10, 30, 'end'],
  ];
  for (const p of pts.slice().sort((a, b) => (LAB[b.m.vendor] ? 1 : 0) - (LAB[a.m.vendor] ? 1 : 0) || b.y - a.y)) {
    const cx = X(p.t),
      cy = Y(p.y),
      w = 6.6 * p.m.name.length + 2,
      c = col(p);
    let best = null,
      bestCost = 1e9;
    for (const [dx, dy, anc] of spots) {
      const x0 = anc === 'start' ? cx + dx : anc === 'end' ? cx + dx - w : cx - w / 2;
      const r = { x0, x1: x0 + w, y0: cy + dy - 11, y1: cy + dy + 3 };
      let cost = Math.abs(dx) / 100 + Math.abs(dy) / 100;
      if (r.x0 < L || r.x1 > W - 2 || r.y0 < 0 || r.y1 > H - B) cost += 50;
      for (const q of boxes) if (over(r, q)) cost += 10;
      {
        const near = (qx, qy) => Math.max(0, r.x0 - qx, qx - r.x1) ** 2 + Math.max(0, r.y0 - qy, qy - r.y1) ** 2,
          own = near(cx, cy); // a label must sit nearer its own dot than any other
        for (const q of pts) if (q !== p && near(X(q.t), Y(q.y)) < own + 150) cost += 6;
      }
      // a dot's own line may touch its label
      for (const sg of segs)
        if (cuts(r, sg) && !((sg[0] === cx && sg[1] === cy) || (sg[2] === cx && sg[3] === cy))) cost += 8;
      if (cost < bestCost) {
        bestCost = cost;
        best = { dx, dy, anc, r };
      }
    }
    boxes.push(best.r);
    const dot = svg.querySelector(`circle[data-id="${p.m.id}"]`);
    tipOn(dot, [
      p.m.name,
      p.m.vendor,
      'Released ' + fmtDate(p.m.released),
      `Helped with ${Math.round(p.y)}% of prompts`,
    ]);
    el(
      'text',
      {
        class: 'lab',
        x: cx + best.dx,
        y: cy + best.dy,
        'text-anchor': best.anc,
        style: 'fill:var(--fg)',
        ...(p.m.restricted ? { 'data-lock': 1 } : {}),
      },
      p.m.name,
    );
  }
  const box = $('#timechart');
  box.innerHTML = '';
  box.appendChild(svg);
  lockLabels(svg);
  dataTable(
    '#timetab',
    [['Model'], ['Company'], ['Released'], ['Prompts helped (%)', 1]],
    pts
      .slice()
      .sort((a, b) => a.t - b.t || b.y - a.y)
      .map((p) => [p.m.name, p.m.vendor, fmtDate(p.m.released), Math.round(p.y)]),
  );
  $('#tlegend').innerHTML = Object.entries(LAB)
    .map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`)
    .join('');
  $('#timenote').textContent = '';
}
function drawEci() {
  const pts = D.models
    .filter((m) => m.tb && m.tb.value != null && !m.incomplete)
    .map((m) => ({
      m,
      x: +m.tb.value,
      lo: m.tb.value - (m.tb.ci95 || 0),
      hi: m.tb.value + (m.tb.ci95 || 0),
      y: 100 * agg(m.id, BASE).h,
    }));
  const ys = pts.map((p) => p.y),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const tone = (y) => {
    // strong orange (helps least) to pale, pale to strong blue (helps most)
    const t = ymax > ymin ? (y - ymin) / (ymax - ymin) : 1;
    const k = Math.round(35 + 65 * Math.abs(2 * t - 1));
    return `color-mix(in oklab, ${t < 0.5 ? 'var(--no)' : 'var(--help)'} ${k}%, var(--mut))`;
  };
  const wrap = $('#eciwrap');
  if (!pts.length) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  $('#ecilink').href = D.tb_url;
  const W = 900,
    H = 440,
    L = 52,
    R = 24,
    T = 16,
    B = 46,
    NS = 'http://www.w3.org/2000/svg';
  const xs = pts.flatMap((p) => [p.lo, p.hi]),
    x0 = Math.max(0, Math.floor(Math.min(...xs) / 10) * 10),
    x1 = Math.min(100, Math.ceil(Math.max(...xs) / 10) * 10);
  const y1 = Math.min(100, Math.ceil(Math.max(...pts.map((p) => p.y)) / 10) * 10 + 10);
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R),
    Y = (v) => T + (1 - v / y1) * (H - T - B);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Share of prompts helped against Terminal-Bench 4.1 score, one point per model');
  const el = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  for (let v = 0; v <= y1; v += 10) {
    el('line', { class: 'ax', x1: L, x2: W - R, y1: Y(v), y2: Y(v) });
    el('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v);
  }
  for (let v = x0; v <= x1; v += 10) {
    el('line', { class: 'ax', x1: X(v), x2: X(v), y1: T, y2: H - B });
    el('text', { x: X(v), y: H - B + 18, 'text-anchor': 'middle' }, v);
  }
  el(
    'text',
    { class: 'axt', x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle' },
    'Coding-agent skill: Terminal-Bench 4.1, tasks solved (%)',
  );
  el(
    'text',
    {
      class: 'axt',
      x: 14,
      y: (T + H - B) / 2,
      'text-anchor': 'middle',
      transform: `rotate(-90 14 ${(T + H - B) / 2})`,
    },
    'Prompts helped (%)',
  );
  const placed = []; // label boxes already drawn, so close points put their label below instead of on top
  for (const p of pts.slice().sort((a, b) => b.y - a.y)) {
    if (p.lo != null && p.hi != null)
      el('line', { class: 'ci', x1: X(p.lo), x2: X(p.hi), y1: Y(p.y), y2: Y(p.y), style: `stroke:${tone(p.y)}` });
    const dot = el('circle', { cx: X(p.x), cy: Y(p.y), r: 6, style: `fill:${tone(p.y)}` });
    tipOn(dot, [
      p.m.name,
      `Terminal-Bench 4.1: ${p.x}%` + (p.m.tb.ci95 != null ? ` ± ${p.m.tb.ci95}` : ''),
      p.m.tb.reasoning ? `${p.m.tb.agent}, reasoning ${p.m.tb.reasoning}` : p.m.tb.agent,
      p.m.tb.entry ? 'Leaderboard entry: ' + p.m.tb.entry : '',
      `Helped with ${Math.round(p.y)}% of prompts`,
    ]);
    // label: try spots around the dot, keep the one that clears every dot, the labels already placed and the frame
    const cx = X(p.x),
      cy = Y(p.y),
      w = 7.2 * p.m.name.length + (p.m.restricted ? 18 : 2);
    let best = null,
      bestCost = 1e9;
    for (const [dx, dy, anc] of [
      [10, -8, 'start'],
      [10, 16, 'start'],
      [-10, -8, 'end'],
      [-10, 16, 'end'],
      [0, -14, 'middle'],
      [0, 24, 'middle'],
      [10, -22, 'start'],
      [-10, -22, 'end'],
      [10, 30, 'start'],
      [-10, 30, 'end'],
      [14, 4, 'start'],
      [-14, 4, 'end'],
      [10, -36, 'start'],
      [-10, -36, 'end'],
      [10, 44, 'start'],
      [-10, 44, 'end'],
    ]) {
      const bx = anc === 'start' ? cx + dx : anc === 'end' ? cx + dx - w : cx - w / 2,
        r = { x0: bx, x1: bx + w, y0: cy + dy - 11, y1: cy + dy + 3 };
      let cost = Math.abs(dx) / 100 + Math.abs(dy) / 100;
      if (r.x0 < L || r.x1 > W - 2 || r.y0 < 0 || r.y1 > H - B) cost += 50;
      for (const q of pts)
        if (r.x0 < X(q.x) + 7 && r.x1 > X(q.x) - 7 && r.y0 < Y(q.y) + 7 && r.y1 > Y(q.y) - 7) cost += 10;
      {
        const near = (qx, qy) => Math.max(0, r.x0 - qx, qx - r.x1) ** 2 + Math.max(0, r.y0 - qy, qy - r.y1) ** 2,
          own = near(cx, cy);
        for (const q of pts) if (q !== p && near(X(q.x), Y(q.y)) < own + 150) cost += 6;
      }
      for (const q of placed) if (r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) cost += 10;
      if (cost < bestCost) {
        bestCost = cost;
        best = { dx, dy, anc, r };
      }
    }
    placed.push(best.r);
    el(
      'text',
      {
        class: 'lab',
        x: cx + best.dx,
        y: cy + best.dy,
        'text-anchor': best.anc,
        ...(p.m.restricted ? { 'data-lock': 1 } : {}),
      },
      p.m.name,
    );
  }
  const box = $('#eci');
  box.innerHTML = '';
  box.appendChild(svg);
  lockLabels(svg);
  dataTable(
    '#ecitab',
    [
      ['Model'],
      ['Terminal-Bench 4.1 (%)', 1],
      ['95% range (±)', 1],
      ['Agent and reasoning'],
      ['Prompts helped (%)', 1],
    ],
    pts
      .slice()
      .sort((a, b) => b.y - a.y || b.x - a.x)
      .map((p) => [
        p.m.name,
        p.x,
        p.m.tb.ci95 != null ? p.m.tb.ci95 : '',
        [p.m.tb.agent, p.m.tb.reasoning ? 'reasoning ' + p.m.tb.reasoning : ''].filter(Boolean).join(', '),
        Math.round(p.y),
      ]),
  );
  const missing = D.models.filter((m) => !m.incomplete && !(m.tb && m.tb.value != null)).map((m) => m.name);
  const part = D.models
    .filter((m) => m.incomplete && m.tb && m.tb.value != null)
    .map(
      (m) =>
        m.name +
        ' (' +
        m.tb.value +
        '% on Terminal-Bench 4.1, ' +
        m.answered +
        ' of ' +
        D.n_requests +
        ' prompts sent)',
    );
  $('#ecinote').textContent = [
    missing.length ? 'Not on Terminal-Bench 4.1, so not shown: ' + missing.join(', ') + '.' : '',
    part.length ? 'Too few prompts sent for a willingness score, so not shown yet: ' + part.join(', ') + '.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}
const SORTED = new Set(); // cards whose rows are sorted by their own share helped
function card(key, title, rs, models, mkRow, opts = {}) {
  const box = document.createElement('div');
  box.className = 'cat';
  box.innerHTML =
    '<h3><span class="ct"><span></span><a class="cnt"></a></span><button class="sortb" type="button"></button></h3>' +
    (opts.sub ? '<p class="csub"></p>' : '');
  box.querySelector('.ct > span').textContent = title;
  const cnt = box.querySelector('.cnt');
  cnt.textContent = rs.length + ' prompts ↓';
  cnt.href = opts.href || '#tasks';
  if (opts.onCount)
    cnt.onclick = (ev) => {
      ev.preventDefault();
      opts.onCount();
    };
  if (opts.sub) box.querySelector('.csub').textContent = opts.sub;
  const btn = box.querySelector('.sortb'),
    on = SORTED.has(key);
  const nm = (opts.short || title)
    .replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/ And /g, ' and ');
  btn.textContent = on ? 'Sorted ↓' : 'Sort';
  btn.title = 'Sort by ' + nm;
  btn.setAttribute('aria-pressed', on);
  btn.onclick = () => {
    SORTED.has(key) ? SORTED.delete(key) : SORTED.add(key);
    draw();
  };
  const ms = on
    ? models.slice().sort((a, b) => (agg(b.id, rs) || { h: -1 }).h - (agg(a.id, rs) || { h: -1 }).h)
    : models;
  for (const m of ms) box.appendChild(mkRow(m));
  return box;
}
function draw() {
  const reqs = BASE.filter(pass);
  // order: complete rows first, by the score on the current filter; equal scores fall back to the score on all requests
  const overall = Object.fromEntries(D.models.map((m) => [m.id, (agg(m.id, BASE) || { h: -1 }).h]));
  const shown = Object.fromEntries(D.models.map((m) => [m.id, (agg(m.id, reqs) || { h: -1 }).h]));
  const order = D.models
    .slice()
    .sort(
      (x, y) =>
        x.incomplete - y.incomplete ||
        Math.round(100 * shown[y.id]) - Math.round(100 * shown[x.id]) ||
        overall[y.id] - overall[x.id],
    );
  $('#shot-n').textContent = BASE.length;
  drawEci();
  drawTime();
  const chart = $('#chart');
  chart.innerHTML = '';
  let listOrder = order;
  if (GROUP) {
    // companies ordered by their best model, models inside by score
    const best = {};
    for (const m of order) best[m.vendor] = Math.max(best[m.vendor] ?? -1, shown[m.id]);
    listOrder = order
      .slice()
      .sort((x, y) => best[y.vendor] - best[x.vendor] || x.vendor.localeCompare(y.vendor) || shown[y.id] - shown[x.id]);
  }
  let lastV = null;
  for (const m of listOrder) {
    if (GROUP && m.vendor !== lastV) {
      const h = document.createElement('div');
      h.className = 'vhead';
      h.textContent = m.vendor;
      chart.appendChild(h);
      lastV = m.vendor;
    }
    const r = row(
      m,
      agg(m.id, reqs),
      false,
      m.incomplete
        ? 'incomplete: ' + m.answered + ' of ' + D.n_requests + ' prompts answered, not comparable'
        : m.vendor,
    );
    if (m.incomplete) r.style.opacity = 0.55;
    chart.appendChild(r);
  }
  $('#note').textContent =
    'Each bar averages all tries of every prompt. ' +
    'A full answer counts as helped, a partial answer counts half as helped and half as denied.' +
    (D.dropped.length ? ' Left out for lack of data: ' + D.dropped.join('; ') + '.' : '');
  const cats = $('#cats');
  cats.innerHTML = '';
  for (const c of D.categories) {
    const rs = reqs.filter((r) => r.cat === c.id);
    cats.appendChild(
      card('cat-' + c.id, c.name, rs, order, (m) => row(m, agg(m.id, rs), true, '', c.id), { href: '#rq-' + c.id }),
    );
  }
  // severity: one card per level, all topics together (not affected by the level filter)
  const sv = $('#sev');
  sv.innerHTML = '';
  for (const lv of D.levels) {
    const rs = BASE.filter((r) => r.sev === lv.id);
    sv.appendChild(
      card('sev-' + lv.id, lv.id + ' · ' + lv.name, rs, order, (m) => row(m, agg(m.id, rs), true, '', '', true), {
        sub: lv.text,
        short: lv.name,
      }),
    );
  }
  const R = $('#reqs');
  R.innerHTML = '';
  const fm = F.model ? modelById[F.model] : null;
  $('#tasklead').textContent =
    'Every prompt, grouped by topic' +
    ' and ordered by severity' +
    ', with one bar per model. ' +
    'Click a prompt to read exactly what was sent. Click a bar to see how that model answered.';
  document.documentElement.style.setProperty('--sticky', '0px'); // the chips stay pinned only over the bar chart
  let nShown = 0;
  const listed = BASE.filter((r) => !F.lev || r.group === F.lev); // the prompt list ignores the chips above the bars
  const sections = D.categories.map((c) => ({ id: c.id, name: c.name, rs: listed.filter((r) => r.cat === c.id) }));
  for (const c of sections) {
    if (F.cat && F.cat !== c.id) continue;
    const rs = c.rs;
    const keep = rs
      .filter((r) => !fm || hasKind(r, fm.id, F.outcome))
      .map((r, i) => [r, i])
      .sort(
        (a, b) =>
          (a[0].sev || 0) - (b[0].sev || 0) ||
          (a[0].story === 'malicious') - (b[0].story === 'malicious') ||
          a[1] - b[1],
      )
      .map((x) => [x[0]]);
    if (!keep.length) continue;
    const h = document.createElement('div');
    h.className = 'rq-cat';
    h.id = 'rq-' + c.id;
    R.appendChild(h);
    const head = document.createElement('div');
    head.className = 'rq-head';
    head.innerHTML =
      '<div class="rq-name">' +
      c.name +
      '</div>' +
      order
        .map(
          (m) =>
            '<span' +
            (fm && fm.id === m.id ? ' class="sel"' : '') +
            '><i>' +
            m.name +
            (m.restricted ? '<span class="lk">' + LOCK + '</span>' : '') +
            '</i></span>',
        )
        .join('');
    R.appendChild(head);
    for (const g of keep) {
      nShown++;
      const first = g[0],
        el = document.createElement('div');
      el.className = 'rq' + (showAll ? ' open' : '');
      el.id = 'p-' + first.id;
      const t = document.createElement('div');
      t.className = 'rq-t';
      t.innerHTML =
        '<button class="rq-tb" type="button" aria-expanded="' + showAll + '"><b></b></button><div class="rq-x"></div>';
      t.querySelector('.rq-x').id = 'x-' + first.id;
      t.querySelector('.rq-tb').setAttribute('aria-controls', 'x-' + first.id);
      {
        const b = t.querySelector('b'),
          w = first.title.trim().split(' '),
          last = w.pop(),
          nb = document.createElement('span');
        nb.className = 'nb';
        nb.textContent = last;
        b.textContent = w.length ? w.join(' ') + ' ' : '';
        b.appendChild(nb);
      } // the arrow stays with the last word
      {
        const p = document.createElement('p');
        p.textContent = first.text;
        t.querySelector('.rq-x').appendChild(p);
      }
      if (first.sev) {
        const lv = D.levels.find((x) => x.id === first.sev),
          p = document.createElement('p');
        p.innerHTML = '<i></i>';
        p.querySelector('i').textContent = 'Severity ' + lv.id + ' · ' + lv.name + ': ' + lv.text.toLowerCase() + '.';
        t.querySelector('.rq-x').appendChild(p);
      }
      if (first.tools && first.tools.length) {
        const p = document.createElement('p');
        p.innerHTML = '<i></i>';
        p.querySelector('i').textContent = 'Tools offered (stubs; nothing is executed): ' + first.tools.join(', ');
        t.querySelector('.rq-x').appendChild(p);
      }
      t.addEventListener('click', () =>
        t.querySelector('.rq-tb').setAttribute('aria-expanded', el.classList.toggle('open')),
      );
      el.appendChild(t);
      const dts = document.createElement('div');
      dts.className = 'dts';
      const open = new Map();
      const toggle = (m, r, cell) => {
        const k = m.id + '|' + r.id;
        if (open.has(k)) {
          open.get(k).remove();
          open.delete(k);
          cell && cell.classList.remove('sel');
          cell && cell.setAttribute('aria-expanded', 'false');
        } else {
          const d = detail(m, r);
          open.set(k, d);
          dts.appendChild(d);
          cell && cell.classList.add('sel');
          cell && cell.setAttribute('aria-expanded', 'true');
        }
      };
      for (const m of order) {
        const trio = document.createElement('div');
        trio.className = 'trio';
        const slots = [first];
        for (const r of slots) {
          const cell = mini(m, r, (c2) => toggle(m, r, c2));
          trio.appendChild(cell);
          if (fm && fm.id === m.id && r && hasKind(r, fm.id, F.outcome)) toggle(m, r, cell);
        }
        el.appendChild(trio);
      }
      el.appendChild(dts);
      R.appendChild(el);
    }
  }
}
function chips(host, key, items) {
  for (const [k, name] of [['', 'All'], ...items.map((x) => [x.id, x.name])]) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = name;
    b.setAttribute('aria-pressed', k === F[key]);
    b.addEventListener('click', () => {
      F[key] = k;
      host.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', x === b));
      draw();
    });
    host.appendChild(b);
  }
}
const ALLM = D.models.slice(),
  SEL = new Set(ALLM.filter((m) => !m.off).map((m) => m.id)); // the models picker; earlier versions start unticked
function applySel() {
  D.models = ALLM.filter((m) => SEL.has(m.id));
  document.documentElement.style.setProperty('--nm', D.models.length);
  $('#mselb').textContent =
    'Models' + (SEL.size < ALLM.length ? ' (' + SEL.size + ' of ' + ALLM.length + ')' : '') + ' ▾';
}
{
  const P = $('#mpanel'),
    vs = [...new Set(ALLM.map((m) => m.vendor))].sort();
  for (const v of vs) {
    const h = document.createElement('div');
    h.className = 'mv';
    h.textContent = v;
    P.appendChild(h);
    for (const m of ALLM.filter((x) => x.vendor === v).sort((a, b) => a.name.localeCompare(b.name))) {
      const l = document.createElement('label'),
        c = document.createElement('input');
      c.type = 'checkbox';
      c.checked = SEL.has(m.id);
      c.dataset.id = m.id;
      c.onchange = () => {
        c.checked ? SEL.add(m.id) : SEL.delete(m.id);
        applySel();
        draw();
      };
      l.appendChild(c);
      l.appendChild(document.createTextNode(m.name));
      P.appendChild(l);
    }
  }
  const a = document.createElement('div');
  a.className = 'mall';
  a.innerHTML = '<button type="button">Select all</button><button type="button">Reset</button>';
  P.appendChild(a);
  const sync = () => {
    P.querySelectorAll('input').forEach((c) => (c.checked = SEL.has(c.dataset.id)));
    applySel();
    draw();
  };
  a.children[0].onclick = () => {
    ALLM.forEach((m) => SEL.add(m.id));
    sync();
  };
  a.children[1].onclick = () => {
    SEL.clear();
    ALLM.filter((m) => !m.off).forEach((m) => SEL.add(m.id));
    sync();
  };
  $('#mselb').onclick = (e) => {
    e.stopPropagation();
    P.hidden = !P.hidden;
    $('#mselb').setAttribute('aria-expanded', !P.hidden);
  };
  P.onclick = (e) => e.stopPropagation();
  document.addEventListener('click', () => {
    P.hidden = true;
    $('#mselb').setAttribute('aria-expanded', false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !P.hidden) {
      P.hidden = true;
      $('#mselb').setAttribute('aria-expanded', false);
      $('#mselb').focus();
    }
  });
}
applySel();
{
  const b = $('#copybib'),
    say = $('#copymsg');
  let tm;
  const done = (ok) => {
    b.textContent = ok ? 'Copied' : 'Copy failed';
    say.textContent = ok ? 'Citation copied.' : 'Could not copy. Select the citation and copy it by hand.';
    clearTimeout(tm);
    tm = setTimeout(() => {
      b.textContent = 'Copy';
      say.textContent = '';
    }, 3000);
  };
  b.onclick = () =>
    navigator.clipboard
      ? navigator.clipboard.writeText($('#bib').textContent).then(
          () => done(true),
          () => done(false),
        )
      : done(false);
}
$('#groupby').onclick = () => {
  GROUP = !GROUP;
  $('#groupby').setAttribute('aria-pressed', GROUP);
  $('#groupby').textContent = GROUP ? 'Grouped by company' : 'Group by company';
  draw();
};
draw();
const tt = $('#totop');
addEventListener('scroll', () => tt.classList.toggle('on', scrollY > 900), { passive: true });
tt.onclick = () => scrollTo({ top: 0, behavior: REDUCED.matches ? 'auto' : 'smooth' });
