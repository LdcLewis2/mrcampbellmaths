/* Shared code for the classroom tools: the top bar, pop-up panels, saved settings, links,
   and "Pieces", the engine behind the manipulatives (counters, algebra tiles and so on).
   Nothing here talks to a server. Settings are kept in this browser only. */
(function () {
  'use strict';
  const MCM = window.MCM = {};
  const I = {
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.5-1.1 1-1.1 1.9"/><path d="M12 17h.01"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
    flip: '<path d="M12 3v18"/><path d="M8 7l-4 5 4 5z"/><path d="M16 7l4 5-4 5z" fill="currentColor"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.2A9.7 9.7 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.3 4M6.3 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4-.9"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 13a8 8 0 0 0 14.5 4"/><path d="M5 3v4h4M19 21v-4h-4"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    up: '<path d="M6 14l6-6 6 6"/>',
    down: '<path d="M6 10l6 6 6-6"/>',
    grid: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
    tidy: '<path d="M4 7h7M4 12h7M4 17h7M15 7h5M15 12h5M15 17h5"/>',
    pairs: '<circle cx="8" cy="12" r="4.5"/><circle cx="16" cy="12" r="4.5"/>',
    q: '<path d="M5 5h14v10H9l-4 4z"/><path d="M10 9h4M10 12h2"/>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>',
    save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>'
  };
  MCM.icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;
  MCM.$ = (s, r = document) => r.querySelector(s);
  MCM.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  MCM.h = html => { const t = document.createElement('template'); t.innerHTML = String(html).trim(); return t.content.firstElementChild; };
  MCM.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  MCM.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* settings kept in this browser only */
  MCM.store = {
    get(k, d) { try { const v = localStorage.getItem('mcm.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mcm.' + k, JSON.stringify(v)); } catch (e) { /* private mode: carry on without saving */ } }
  };
  /* the part of the address after #, as name=value pairs: #p=abc&q=3 */
  MCM.hash = {
    get() { const o = {}; location.hash.replace(/^#/, '').split('&').forEach(kv => { if (!kv) return; const i = kv.indexOf('='); o[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1)); }); return o; },
    make(o) { return location.origin + location.pathname + '#' + Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&'); },
    set(o) { try { history.replaceState(null, '', '#' + Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&')); } catch (e) { /* fine */ } }
  };
  /* five-letter codes that stand for a set of random questions (no vowels, so no rude words) */
  const LET = 'BCDFGHJKLMNPQRSTVWXZ';
  MCM.code = {
    random() { let s = ''; for (let i = 0; i < 5; i++) s += LET[Math.floor(Math.random() * LET.length)]; return s; },
    clean(s) { return String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); }
  };

  let toastEl, toastT;
  MCM.toast = msg => { if (toastEl) toastEl.remove(); toastEl = MCM.h(`<div class="toast no-print" role="status">${MCM.esc(msg)}</div>`); document.body.appendChild(toastEl); clearTimeout(toastT); toastT = setTimeout(() => toastEl && toastEl.remove(), 2600); };
  MCM.copy = async text => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = MCM.h('<textarea style="position:fixed;opacity:0"></textarea>'); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { /* no clipboard */ } ta.remove(); return ok;
    }
  };
  MCM.copyLink = async (url, what) => { MCM.toast(await MCM.copy(url) ? `Link copied. It opens ${what || 'this'} exactly as it is now.` : 'Could not copy. The link is in the address bar.'); };

  /* a pop-up panel; returns a function that closes it */
  MCM.sheet = (title, html, opts = {}) => {
    const bg = MCM.h(`<div class="sheet-bg no-print"><div class="sheet paper" role="dialog" aria-modal="true" aria-label="${MCM.esc(title)}"><button class="tb x" type="button" aria-label="Close">${MCM.icon('x')}</button><h2>${MCM.esc(title)}</h2><div class="sheet-body">${html}</div></div></div>`);
    const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (opts.onClose) opts.onClose(); };
    const key = e => { if (e.key === 'Escape') close(); };
    bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.x')) close(); });
    document.addEventListener('keydown', key); document.body.appendChild(bg); bg.querySelector('.x').focus();
    return close;
  };

  /* The top bar. MCM.bar({ title, help: '<p>…</p>', link: () => url, print: true }) */
  MCM.bar = o => {
    const bar = MCM.$('#bar'), canFull = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    bar.className = 'bar no-print';
    bar.innerHTML = `<a class="home" href="../" aria-label="Back to Mr Campbell Maths" title="Back to Mr Campbell Maths">${MCM.icon('home')}</a><h1>${MCM.esc(o.title)}</h1><div class="bar-btns">`
      + (o.link ? `<button class="ib" type="button" data-b="link" aria-label="Copy a link to this" title="Copy a link to this">${MCM.icon('link')}</button>` : '')
      + (o.print ? `<button class="ib" type="button" data-b="print" aria-label="Print" title="Print">${MCM.icon('print')}</button>` : '')
      + (o.help ? `<button class="ib" type="button" data-b="help" aria-label="How to use this" title="How to use this">${MCM.icon('help')}</button>` : '')
      + (canFull ? `<button class="ib" type="button" data-b="full" aria-label="Full screen" title="Full screen">${MCM.icon('full')}</button>` : '') + '</div>';
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-b]'); if (!b) return;
      if (b.dataset.b === 'help') MCM.sheet('How to use this', o.help);
      if (b.dataset.b === 'print') window.print();
      if (b.dataset.b === 'link') MCM.copyLink(o.link(), o.linkWhat);
      if (b.dataset.b === 'full') { const d = document, el = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
    });
  };

  /* A countdown timer bar. MCM.timer(el, { onEnd }) -> { start(seconds), stop(), running } */
  MCM.timer = (el, o = {}) => {
    let end = 0, total = 0, raf = 0, left = 0, paused = false;
    el.classList.add('tm'); el.innerHTML = '<div class="tm-bar"><i></i></div><b class="tm-n"></b>';
    const bar = el.querySelector('i'), num = el.querySelector('.tm-n');
    const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    const paint = () => { const s = Math.max(0, left); num.textContent = total ? fmt(Math.ceil(s)) : ''; bar.style.transform = `scaleX(${total ? s / total : 0})`; el.classList.toggle('urgent', total > 0 && s <= 10 && s > 0); el.classList.toggle('done', total > 0 && s <= 0); };
    const tick = () => { left = (end - performance.now()) / 1000; paint(); if (left <= 0) { api.running = false; if (o.onEnd) o.onEnd(); return; } raf = requestAnimationFrame(tick); };
    const api = {
      running: false,
      start(sec) { cancelAnimationFrame(raf); total = sec; left = sec; end = performance.now() + sec * 1000; paused = false; api.running = true; tick(); },
      pause() { if (!api.running) return; cancelAnimationFrame(raf); paused = true; api.running = false; },
      resume() { if (!paused) return; end = performance.now() + left * 1000; paused = false; api.running = true; tick(); },
      stop() { cancelAnimationFrame(raf); total = 0; left = 0; api.running = false; paused = false; paint(); },
      get paused() { return paused; }
    };
    paint(); return api;
  };

  /* ---------- Pieces: things you can put on the paper and move about ----------
     MCM.Pieces({
       work, tray,                 the paper and the strip of spare pieces underneath it
       types: { id: { name, w, h, svg(w, h) } },      sizes in "units"; the engine works out how big a unit is
       flip: id => otherId,        what a piece turns into when flipped (leave out if pieces cannot flip)
       rotate: id => true/false,   which pieces can turn a quarter turn
       snap: 'grid' | 'edges',     where pieces settle when you let go
       guides: () => ({ xs: [], ys: [] })   extra lines pieces snap to
       unitsMin: 12,               how many units fit along the paper's shorter side
       onChange(list)              called after anything changes
     })                                                                                     */
  MCM.Pieces = o => {
    const work = o.work, tray = o.tray, T = o.types, order = Object.keys(T);
    const P = { list: [], sel: new Set(), U: 40, W: 0, H: 0 };
    let nextId = 1, undo = [], lastTap = null;
    const sizeOf = p => { const t = T[p.t]; return p.r ? [t.h, t.w] : [t.w, t.h]; };
    const byId = id => P.list.find(p => p.id === id);
    const place = p => { const [w, h] = sizeOf(p); p.el.style.width = w * P.U + 'px'; p.el.style.height = h * P.U + 'px'; p.el.style.transform = `translate(${p.x * P.U}px,${p.y * P.U}px)`; };
    const paint = p => { const [w, h] = sizeOf(p); p.el.innerHTML = T[p.t].svg(w, h); p.el.setAttribute('aria-label', T[p.t].name); p.el.dataset.t = p.t; place(p); };
    const inside = p => { const [w, h] = sizeOf(p); p.x = MCM.clamp(p.x, 0, Math.max(0, P.W / P.U - w)); p.y = MCM.clamp(p.y, 0, Math.max(0, P.H / P.U - h)); };
    function make(t, x, y, r, quiet) {
      const p = { id: nextId++, t, x, y, r: !!r, el: document.createElement('div') };
      p.el.className = 'pc' + (quiet ? '' : ' new'); p.el.dataset.id = p.id; p.el.setAttribute('role', 'img'); work.appendChild(p.el); paint(p); P.list.push(p); return p;
    }
    function measure() {
      P.W = work.clientWidth; P.H = work.clientHeight; if (!P.W || !P.H) return;
      P.U = MCM.clamp(Math.sqrt(P.W * P.H) / ((o.unitsMin || 12) * 1.7), o.minU || 22, o.maxU || 76);   // based on the paper's area, so wide short boards still get big pieces
      work.style.setProperty('--u', P.U + 'px'); P.list.forEach(p => { inside(p); place(p); }); if (o.onMeasure) o.onMeasure(P);
    }
    const snapshot = () => { undo.push(P.save()); if (undo.length > 80) undo.shift(); };
    const changed = () => { paintSel(); if (o.onChange) o.onChange(P.list, P); };
    const paintSel = () => P.list.forEach(p => p.el.classList.toggle('sel', P.sel.has(p.id)));
    const front = ps => ps.forEach(p => { work.appendChild(p.el); P.list.splice(P.list.indexOf(p), 1); P.list.push(p); });
    const overTray = e => { if (!tray) return false; const r = tray.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right; };

    /* where a piece settles when dropped */
    function settle(p, others) {
      const [w, h] = sizeOf(p);
      if (o.snap === 'edges') {
        const tol = .4, g = o.guides ? o.guides(P) : { xs: [], ys: [] }; let bx = null, by = null, dx = tol, dy = tol;
        const tryX = v => { const d = Math.abs(v - p.x); if (d < dx) { dx = d; bx = v; } }, tryY = v => { const d = Math.abs(v - p.y); if (d < dy) { dy = d; by = v; } };
        for (const q of others) {
          const [qw, qh] = sizeOf(q), nearY = p.y < q.y + qh + tol && p.y + h > q.y - tol, nearX = p.x < q.x + qw + tol && p.x + w > q.x - tol;
          if (nearY) { tryX(q.x + qw); tryX(q.x - w); tryX(q.x); tryX(q.x + qw - w); }
          if (nearX) { tryY(q.y + qh); tryY(q.y - h); tryY(q.y); tryY(q.y + qh - h); }
        }
        g.xs.forEach(v => { tryX(v); tryX(v - w); }); g.ys.forEach(v => { tryY(v); tryY(v - h); });
        if (bx !== null) p.x = bx; if (by !== null) p.y = by;
      } else { const s = o.grid || .25; p.x = Math.round(p.x / s) * s; p.y = Math.round(p.y / s) * s; }
      inside(p); place(p);
    }
    /* the first clear space for a new piece, reading left to right, top to bottom */
    function freeSpot(t, r) {
      const tt = T[t], w = r ? tt.h : tt.w, h = r ? tt.w : tt.h, gap = o.gap == null ? .25 : o.gap, cols = P.W / P.U, rows = P.H / P.U, x0 = o.left || .5, y0 = o.top || .5;
      for (let y = y0; y + h <= rows; y += .25) for (let x = x0; x + w <= cols - .2; x += .25) {
        if (!P.list.some(q => { const [qw, qh] = sizeOf(q); return x < q.x + qw + gap && x + w + gap > q.x && y < q.y + qh + gap && y + h + gap > q.y; })) return [x, y];
      }
      return [x0 + Math.random() * 2, y0 + Math.random() * 2];
    }

    /* ----- pointers: each finger or mouse is tracked on its own, so several pupils can move pieces at once ----- */
    const drags = new Map();
    const begin = (e, d) => { drags.set(e.pointerId, Object.assign({ sx: e.clientX, sy: e.clientY, moved: false, touch: e.pointerType !== 'mouse' }, d)); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ } e.preventDefault(); };
    work.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      const pe = e.target.closest('.pc'), r = work.getBoundingClientRect();
      if (pe) { const p = byId(+pe.dataset.id); if (!p) return; const group = P.sel.has(p.id) ? P.list.filter(q => P.sel.has(q.id)) : [p]; begin(e, { kind: 'move', p, group, start: group.map(q => [q.x, q.y]) }); }
      else begin(e, { kind: 'lasso', lx: e.clientX - r.left, ly: e.clientY - r.top });
    });
    if (tray) tray.addEventListener('pointerdown', e => { const tp = e.target.closest('.tray-pc'); if (!tp || e.button > 0) return; begin(e, { kind: 'new', t: tp.dataset.t, extra: tp.dataset.extra || '' }); });
    const move = e => {
      const d = drags.get(e.pointerId); if (!d) return;
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < (d.touch ? 9 : 5)) return;
        d.moved = true;
        if (d.kind === 'new') { snapshot(); const r = work.getBoundingClientRect(), tt = T[d.t], p = make(d.t, (e.clientX - r.left) / P.U - tt.w / 2, (e.clientY - r.top) / P.U - tt.h / 2, false, true); d.kind = 'move'; d.fresh = true; d.p = p; d.group = [p]; d.start = [[p.x, p.y]]; d.sx = e.clientX; d.sy = e.clientY; }
        else if (d.kind === 'move') { snapshot(); front(d.group); }
        if (d.kind === 'move') { d.group.forEach(q => q.el.classList.add('drag')); work.classList.add('dragging'); }
        if (d.kind === 'lasso') { d.box = document.createElement('div'); d.box.className = 'lasso'; work.appendChild(d.box); }
      }
      if (d.kind === 'lasso') { const r = work.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; Object.assign(d.box.style, { left: Math.min(x, d.lx) + 'px', top: Math.min(y, d.ly) + 'px', width: Math.abs(x - d.lx) + 'px', height: Math.abs(y - d.ly) + 'px' }); d.rect = [Math.min(x, d.lx), Math.min(y, d.ly), Math.max(x, d.lx), Math.max(y, d.ly)]; return; }
      const ddx = (e.clientX - d.sx) / P.U, ddy = (e.clientY - d.sy) / P.U;
      d.group.forEach((q, i) => { q.x = d.start[i][0] + ddx; q.y = d.start[i][1] + ddy; place(q); });
      if (tray) tray.classList.toggle('over', overTray(e));
    };
    const up = e => {
      const d = drags.get(e.pointerId); if (!d) return; drags.delete(e.pointerId);
      if (tray) tray.classList.remove('over');
      if (!drags.size) work.classList.remove('dragging');
      if (d.kind === 'lasso') {
        if (d.box) d.box.remove();
        if (!d.moved || !d.rect) P.sel.clear();
        else { const [x1, y1, x2, y2] = d.rect.map(v => v / P.U); P.sel = new Set(P.list.filter(p => { const [w, h] = sizeOf(p); return p.x < x2 && p.x + w > x1 && p.y < y2 && p.y + h > y1; }).map(p => p.id)); }
        return changed();
      }
      if (d.kind === 'new') { if (e.type === 'pointerup') P.add(d.t, d.extra); return; }                    // a tap on the tray
      d.group.forEach(q => q.el.classList.remove('drag'));
      if (!d.moved) {                                                                                         // a tap on a piece
        const now = performance.now();
        if (o.flip && lastTap && lastTap.id === d.p.id && now - lastTap.t < 400) { snapshot(); P.flip([d.p]); P.sel.delete(d.p.id); lastTap = null; }
        else { if (P.sel.has(d.p.id)) P.sel.delete(d.p.id); else P.sel.add(d.p.id); lastTap = { id: d.p.id, t: now }; }
        return changed();
      }
      if (e.type === 'pointercancel' || overTray(e)) { removeNow(d.group); return changed(); }
      const others = P.list.filter(q => !d.group.includes(q));
      if (d.group.length === 1) settle(d.group[0], others);
      else { const lead = d.p, bx = lead.x, by = lead.y; settle(lead, others); const sx = lead.x - bx, sy = lead.y - by; d.group.forEach(q => { if (q !== lead) { q.x += sx; q.y += sy; inside(q); place(q); } }); }
      changed();
    };
    for (const el of [work, tray]) if (el) { el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
    function removeNow(ps) { ps.forEach(p => { p.el.remove(); P.sel.delete(p.id); }); P.list = P.list.filter(p => !ps.includes(p)); }

    /* ----- what the buttons do ----- */
    const chosen = () => P.sel.size ? P.list.filter(p => P.sel.has(p.id)) : [];
    Object.assign(P, {
      sizeOf, T,
      add(t, extra) { snapshot(); const made = []; const [x, y] = freeSpot(t, false); made.push(make(t, x, y)); if (extra) { const [w] = sizeOf(made[0]); const p2 = make(extra, x + w + .1, y); inside(p2); place(p2); made.push(p2); } changed(); return made; },
      put(t, x, y, r) { const p = make(t, x, y, r, true); return p; },                                        // no undo step, no redraw: for setting up
      flip(ps) { ps.forEach(p => { const n = o.flip(p.t); if (n) { p.t = n; paint(p); p.el.classList.remove('new'); void p.el.offsetWidth; p.el.classList.add('new'); } }); },
      flipChosen() { const ps = chosen().length ? chosen() : P.list; if (!ps.length) return 0; snapshot(); P.flip(ps); changed(); return ps.length; },
      rotateChosen() { const ps = (chosen().length ? chosen() : P.list).filter(p => !o.rotate || o.rotate(p.t)); if (!ps.length) return 0; snapshot(); ps.forEach(p => { const [w, h] = sizeOf(p), cx = p.x + w / 2, cy = p.y + h / 2; p.r = !p.r; p.x = cx - h / 2; p.y = cy - w / 2; inside(p); paint(p); }); changed(); return ps.length; },
      copyChosen() { const ps = chosen(); if (!ps.length) return 0; snapshot(); P.sel.clear(); ps.forEach(p => { const q = make(p.t, p.x + .6, p.y + .6, p.r); inside(q); place(q); P.sel.add(q.id); }); changed(); return ps.length; },
      binChosen() { const ps = chosen(); if (!ps.length) return 0; snapshot(); removeNow(ps); changed(); return ps.length; },
      remove(ps, animate, noStep) { if (!ps.length) return; if (!noStep) snapshot(); if (animate) { ps.forEach(p => { p.el.classList.add('gone'); P.sel.delete(p.id); }); P.list = P.list.filter(p => !ps.includes(p)); setTimeout(() => ps.forEach(p => p.el.remove()), 380); } else removeNow(ps); changed(); },
      clear() { if (!P.list.length) return; snapshot(); removeNow(P.list.slice()); changed(); },
      undo() { if (!undo.length) return false; P.load(undo.pop(), true); return true; },
      moveTo(p, x, y) { p.x = x; p.y = y; inside(p); p.el.style.transition = 'transform .35s'; place(p); setTimeout(() => { p.el.style.transition = ''; }, 380); },
      step: snapshot, changed, freeSpot,
      /* the layout as a short piece of text, for links and for undo */
      save() { return P.list.map(p => order.indexOf(p.t).toString(36) + (p.r ? 'r' : '') + '_' + Math.round(p.x * 8).toString(36) + '_' + Math.round(p.y * 8).toString(36)).join('.'); },
      load(text, quiet) {
        removeNow(P.list.slice()); P.sel.clear();
        String(text || '').split('.').forEach(s => { const m = s.match(/^([0-9a-z])(r?)_([0-9a-z]+)_([0-9a-z]+)$/); if (!m || !order[parseInt(m[1], 36)]) return; const p = make(order[parseInt(m[1], 36)], parseInt(m[3], 36) / 8, parseInt(m[4], 36) / 8, !!m[2], true); inside(p); place(p); });
        if (!quiet) undo = []; changed();
      }
    });
    document.addEventListener('keydown', e => {
      if (e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('.sheet-bg')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && P.sel.size) { P.binChosen(); e.preventDefault(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { P.undo(); e.preventDefault(); }
      if (e.key === 'Escape') { P.sel.clear(); changed(); }
    });
    if (window.ResizeObserver) new ResizeObserver(() => { if (!printing) measure(); }).observe(work); else window.addEventListener('resize', measure);
    /* printing: keep the layout exactly as it is on screen, shrunk to fit the width of the page */
    let printing = false;
    window.addEventListener('beforeprint', () => { printing = true; const k = Math.min(1, 660 / P.W); Object.assign(work.style, { width: P.W + 'px', height: P.H + 'px', transform: `scale(${k})`, transformOrigin: 'top left', marginBottom: -(P.H * (1 - k)) + 'px' }); });
    window.addEventListener('afterprint', () => { Object.assign(work.style, { width: '', height: '', transform: '', transformOrigin: '', marginBottom: '' }); printing = false; measure(); });
    measure();
    return P;
  };
  /* A strip that sets a question to model with the pieces. Needs shared/questions.js on the page.
     MCM.prompt(el, { key, topics: ['neg', ...] }) -> { toggle(), open(), close() } */
  MCM.prompt = (el, o) => {
    const st = Object.assign({ t: o.topics[0], L: 1 }, MCM.store.get('prompt.' + o.key, {})); if (!o.topics.includes(st.t)) st.t = o.topics[0];
    const r = QB.rng((Date.now() ^ (Math.random() * 1e9)) >>> 0); let cur = null, shown = false;
    const draw = () => {
      const t = QB.byId(st.t);
      el.innerHTML = (cur.ins ? `<span class="lab">${cur.ins}</span>` : '') + `<span class="q">${cur.q}</span>`
        + `<button class="tb aqua" type="button" data-a="ans">${shown ? `<span class="ans q">${cur.a}</span>` : 'Show answer'}</button><span class="sp"></span>`
        + (o.topics.length > 1 ? `<select class="sel" data-a="topic" aria-label="Topic">${o.topics.map(id => `<option value="${id}"${id === st.t ? ' selected' : ''}>${QB.byId(id).name}</option>`).join('')}</select>` : '')
        + `<select class="sel" data-a="level" aria-label="Level">${t.levels.map((d, i) => `<option value="${i + 1}"${i + 1 === st.L ? ' selected' : ''}>${QB.LEVEL_NAMES[i]}: ${d.replace(/<[^>]+>/g, '')}</option>`).join('')}</select>`
        + `<button class="tb go" type="button" data-a="new">${MCM.icon('refresh')}<span class="t">New question</span></button><button class="tb" type="button" data-a="close" aria-label="Close the question">${MCM.icon('x')}</button>`;
    };
    const next = () => { cur = QB.one(st.t, st.L, r); shown = false; draw(); MCM.store.set('prompt.' + o.key, st); };
    el.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; if (b.dataset.a === 'ans') { shown = !shown; draw(); } if (b.dataset.a === 'new') next(); if (b.dataset.a === 'close') api.close(); });
    el.addEventListener('change', e => { const a = e.target.dataset.a; if (a === 'topic') { st.t = e.target.value; st.L = Math.min(st.L, 3); next(); } if (a === 'level') { st.L = +e.target.value; next(); } });
    const api = { open() { el.hidden = false; if (!cur) next(); if (o.onToggle) o.onToggle(true); }, close() { el.hidden = true; if (o.onToggle) o.onToggle(false); }, toggle() { if (el.hidden) api.open(); else api.close(); } };
    return api;
  };
})();

/* ---------- choosing a skill (one level of one topic), with a year-group view ---------- */
(function () {
  'use strict';
  const { $, $$, esc } = MCM, MEDAL = ['#cd7f32', '#b8bcc6', '#ffc93c'];
  MCM.medal = L => `<span class="medal" style="background:${MEDAL[L - 1]}" title="${QB.LEVEL_NAMES[L - 1]}"></span>`;
  MCM.skillName = id => { const k = QB.skill(id); return k ? `${k.topic}: ${k.desc}` : id; };
  /* MCM.pickSkill({ title, onPick(skillId) }) opens the list. It remembers the year group last used. */
  MCM.pickSkill = o => {
    let year = MCM.store.get('year', 0), strand = '', q = '';
    const close = MCM.sheet(o.title || 'Choose a skill', `<div class="pk">
      <div class="row"><span class="lab">Taught by the end of</span><div class="pk-years">${[0, 3, 4, 5, 6, 7, 8, 9].map(y => `<button type="button" data-y="${y}">${y ? 'Year ' + y : 'Any year'}</button>`).join('')}</div></div>
      <div class="row"><div class="pk-strands"><button type="button" data-s="">All</button>${QB.strands.map(s => `<button type="button" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div><input class="inp" id="pkq" type="search" placeholder="Search skills" aria-label="Search skills"></div>
      <div class="pk-list" id="pkl"></div></div>`);
    const draw = () => {
      $$('.pk-years button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.y === year));
      $$('.pk-strands button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === strand));
      const list = QB.skills.filter(k => (!year || k.yr <= year) && (!strand || k.strand === strand) && (!q || (k.topic + ' ' + k.desc).toLowerCase().includes(q)));
      let last = '';
      $('#pkl').innerHTML = list.length ? list.map(k => { const head = k.topic !== last ? `<h3>${esc(k.topic)}</h3>` : ''; last = k.topic; return `${head}<button type="button" class="pk-item" data-id="${k.id}">${MCM.medal(k.L)}<span>${esc(k.desc)}</span><small>Year ${k.yr}${year && k.yr === year ? ' \u2022 this year' : ''}</small></button>`; }).join('') : '<p>No skills match. Try a later year group or clear the search.</p>';
    };
    const body = $('.sheet .pk');
    body.addEventListener('click', e => {
      const y = e.target.closest('[data-y]'), s = e.target.closest('[data-s]'), it = e.target.closest('.pk-item');
      if (y) { year = +y.dataset.y; MCM.store.set('year', year); draw(); }
      if (s) { strand = s.dataset.s; draw(); }
      if (it) { close(); o.onPick(it.dataset.id); }
    });
    $('#pkq').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
    draw();
  };
  /* shrink the text in a box until it fits (for questions of very different lengths) */
  MCM.fitText = (el, max, min) => { let lo = min, hi = max; el.style.fontSize = max + 'px'; if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return; for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; el.style.fontSize = mid + 'px'; if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) lo = mid; else hi = mid; } el.style.fontSize = lo + 'px'; };
})();
