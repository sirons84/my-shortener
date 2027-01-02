// 또박또박 화면: 연습, 내 글씨체, 종이 연습, 바른 자세, 꾸미기, 기록
// 눈길 읽기처럼 리액트 상태가 아니라 DOM 을 직접 움직인다. T.mount(root, opts) 가 정리 함수를 돌려준다.
(function () {
  const T = window.T, S = T.Store;
  let ROOT = document;
  const $ = s => ROOT.querySelector(s);
  const cssVar = n => getComputedStyle(ROOT === document ? document.body : ROOT).getPropertyValue(n).trim();
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return e;
  }
  let toastTm;
  T.toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTm); toastTm = setTimeout(() => t.classList.remove('on'), 3200); };
  function modal(...kids) {
    const m = $('#modal'); m.replaceChildren(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, h('button', { class: 'x', type: 'button', 'aria-label': '닫기', onclick: closeModal }, '×'), kids)); m.classList.add('on');
    m.onclick = e => { if (e.target === m) closeModal(); };
  }
  function closeModal() { $('#modal').classList.remove('on'); $('#modal').replaceChildren(); }
  const penOf = () => T.PENS.find(p => p.id === S.state.pen) || T.PENS[0];
  const paperOf = () => T.PAPERS.find(p => p.id === S.state.paper) || T.PAPERS[0];
  const stampOf = () => T.STAMPS.find(p => p.id === S.state.stamp) || T.STAMPS[0];
  const inkHex = () => { const c = T.COLORS.find(c => c.id === S.state.color) || T.COLORS[0], p = paperOf(); return p.dark && c.id === 'black' ? p.ink : c.hex; };
  const level = () => T.levelOf(S.state.xp);
  const logged = () => true; // 배움터에는 로그인이 없다. 기록은 늘 이 기기에 남는다
  function seg(options, value, onPick, label) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': label }, options.map(([v, name]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => onPick(v) }, name)));
  }
  function stampEl(st, small) { return h('div', { class: 'stamp ' + st.shape + (small ? ' small' : ''), style: '--c:' + st.color }, st.text); }
  function paperSwatch(p) { return h('div', { class: 'swatch', style: `background-color:${p.bg};background-image:linear-gradient(${p.line} 1px,transparent 1px),linear-gradient(90deg,${p.line} 1px,transparent 1px)` }); }

  // ---------- 잉크 ----------
  function drawInk(ctx, s, cell) {
    const pen = s.pen, base = Math.max(1.2, pen.w * cell), p = s.pts, rb = s.hex === 'rainbow';
    const col = i => (rb ? `hsl(${(i * 5) % 360} 85% 50%)` : s.hex);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = col(0);
    if (pen.alpha) ctx.globalAlpha = pen.alpha;
    if (pen.glow) { ctx.shadowColor = col(0); ctx.shadowBlur = base * 2.2; }
    if (p.length === 1) { ctx.beginPath(); ctx.arc(p[0][0], p[0][1], base / 2, 0, 7); ctx.fill(); }
    else if (pen.nib || pen.speed || rb) {
      let w = pen.nib || pen.speed ? base * 0.8 : base;
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
        let target = base;
        if (pen.nib) target = base * (0.4 + 0.8 * Math.abs(Math.sin(Math.atan2(dy, dx) - Math.PI / 4)));
        else if (pen.speed) { const v = Math.hypot(dx, dy) / cell / Math.max(0.004, (p[i][2] - p[i - 1][2]) / 1000); target = base * Math.max(0.3, Math.min(1.3, 1.3 - v * 0.18)); }
        w += (target - w) * 0.35; ctx.lineWidth = w;
        if (rb) { ctx.strokeStyle = col(i); if (pen.glow) ctx.shadowColor = col(i); }
        ctx.beginPath(); ctx.moveTo(p[i - 1][0], p[i - 1][1]); ctx.lineTo(p[i][0], p[i][1]); ctx.stroke();
      }
    } else { ctx.lineWidth = base; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.stroke(); }
    ctx.restore();
  }
  let penHinted = false;
  class InkPad {
    constructor() {
      this.bg = h('canvas', { class: 'bg' }); this.ink = h('canvas', { class: 'ink', 'aria-label': '글씨 쓰는 곳' });
      this.el = h('div', { class: 'pad' }, this.bg, this.ink);
      this.strokes = []; this.past = []; this.future = []; this.tool = 'pen'; this.cell = 80; this.locked = false; this.cur = null; this.erasing = null; this.eraserPos = null; this.firstDown = 0; this.lastUp = 0; this.onInk = null;
      const pos = e => { const r = this.ink.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, performance.now()]; };
      this.applyMode();
      for (const t of ['touchstart', 'touchmove', 'touchend']) this.ink.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
      // S펜 옆 단추나 길게 누르기로 메뉴·글자 고르기가 뜨면 쓰던 획이 끊긴다
      for (const t of ['contextmenu', 'selectstart', 'dragstart']) this.ink.addEventListener(t, e => e.preventDefault());
      this.ink.addEventListener('pointerdown', e => {
        if (this.locked || (e.pointerType === 'mouse' && e.button !== 0)) return;
        if (S.state.penOnly && e.pointerType === 'touch') { e.preventDefault(); return; } // 펜 전용: 손가락과 손바닥은 무시한다
        // 펜을 처음 쓰면 펜만 인식으로 바꾼다. 손바닥이 먼저 닿아 그어진 선이 있으면 지우고 펜 획을 받는다
        if (e.pointerType === 'pen') {
          if (!S.state.penOnly && !penHinted) { penHinted = true; S.state.penOnly = true; S.save(); T.onPenOnly && T.onPenOnly(); T.toast('펜을 알아챘습니다. 지금부터 펜만 인식합니다.'); }
          if (this.cur && this.cur.type === 'touch') { this.strokes = this.strokes.filter(x => x !== this.cur); this.cur = null; this.past.pop(); }
        }
        if (this.cur || this.erasing != null) return;
        e.preventDefault(); try { this.ink.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
        this.past.push(this.strokes.slice()); if (this.past.length > 80) this.past.shift(); this.future = [];
        if (this.tool === 'eraser') { this.erasing = e.pointerId; this.eraseAt(pos(e)); }
        else { this.cur = { pts: [pos(e)], pen: penOf(), hex: inkHex(), id: e.pointerId, type: e.pointerType }; this.strokes.push(this.cur); if (!this.firstDown) this.firstDown = performance.now(); }
        this.redraw(); this.onInk && this.onInk();
      });
      this.ink.addEventListener('pointermove', e => {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        if (this.erasing === e.pointerId) for (const ev of evs.length ? evs : [e]) this.eraseAt(pos(ev));
        else if (this.cur && e.pointerId === this.cur.id) for (const ev of evs.length ? evs : [e]) { const q = pos(ev), l = this.cur.pts[this.cur.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.8) this.cur.pts.push(q); }
        else return;
        if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.redraw(); });
      });
      const end = e => {
        if (this.erasing === e.pointerId) { this.erasing = null; this.eraserPos = null; if (!this.strokes.length) this.firstDown = 0; this.redraw(); this.onInk && this.onInk(); }
        else if (this.cur && e.pointerId === this.cur.id) { const done = this.cur; this.cur = null; this.lastUp = performance.now(); this.redraw(); this.onStroke && this.onStroke(done); }
      };
      this.ink.addEventListener('pointerup', end); this.ink.addEventListener('pointercancel', end);
    }
    // 칸 위에서는 브라우저가 화면을 움직이지 못하게 늘 막는다. 손바닥이 닿을 때 화면이 밀리면 쓰던 펜 획이 끊기기 때문이다
    applyMode() { this.ink.style.touchAction = 'none'; }
    // 지우개: 닿은 부분만 지우고 획을 조각으로 나눈다
    eraseAt(q) {
      const r = Math.max(9, this.cell * 0.1), out = []; let changed = false; this.eraserPos = [q[0], q[1], r];
      for (const s of this.strokes) {
        let pts = s.pts;
        if (!s.dense && pts.length > 1) { const d = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3); for (let k = 1; k <= n; k++) d.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]); } pts = d; }
        const segs = []; let cur = [], hit = false;
        for (const p of pts) { if (Math.hypot(p[0] - q[0], p[1] - q[1]) < r) { hit = true; if (cur.length) segs.push(cur); cur = []; } else cur.push(p); }
        if (cur.length) segs.push(cur);
        if (!hit) { out.push(s); continue; }
        changed = true; for (const g of segs) if (g.length > 1) out.push({ pts: g, pen: s.pen, hex: s.hex, dense: true });
      }
      if (changed) this.strokes = out;
    }
    resize(w, hh) {
      this.w = w; this.h = hh; this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      for (const c of [this.bg, this.ink]) { c.width = Math.round(w * this.dpr); c.height = Math.round(hh * this.dpr); c.style.width = w + 'px'; c.style.height = hh + 'px'; }
      this.el.style.width = w + 'px'; this.el.style.height = hh + 'px';
    }
    bgCtx() { const c = this.bg.getContext('2d'); c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); return c; }
    redraw() {
      const c = this.ink.getContext('2d'); c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h); for (const s of this.strokes) drawInk(c, s, this.cell);
      if (this.eraserPos) { c.beginPath(); c.arc(this.eraserPos[0], this.eraserPos[1], this.eraserPos[2], 0, 7); c.fillStyle = 'rgba(255,255,255,.55)'; c.fill(); c.strokeStyle = 'rgba(90,90,90,.8)'; c.lineWidth = 1; c.stroke(); }
    }
    clear() { this.strokes = []; this.past = []; this.future = []; this.cur = null; this.erasing = null; this.eraserPos = null; this.firstDown = 0; this.lastUp = 0; this.locked = false; this.redraw(); this.onInk && this.onInk(); }
    undo() { if (this.locked || !this.past.length) return; this.future.push(this.strokes); this.strokes = this.past.pop(); if (!this.strokes.length) this.firstDown = 0; this.redraw(); this.onInk && this.onInk(); }
    redo() { if (this.locked || !this.future.length) return; this.past.push(this.strokes); this.strokes = this.future.pop(); if (!this.firstDown && this.strokes.length) this.firstDown = performance.now(); this.redraw(); this.onInk && this.onInk(); }
  }
  // 쓰기 도구 줄: 펜/지우개, 되돌리기, 다시 실행, 모두 지우기, 펜만 인식
  function padTools(pad, onClear) {
    const bPen = h('button', { type: 'button', onclick: () => set('pen') }, '펜'), bEr = h('button', { type: 'button', onclick: () => set('eraser') }, '지우개');
    const set = t => { pad.tool = t; bPen.className = t === 'pen' ? 'on' : ''; bEr.className = t === 'eraser' ? 'on' : ''; bPen.setAttribute('aria-pressed', String(t === 'pen')); bEr.setAttribute('aria-pressed', String(t === 'eraser')); pad.ink.style.cursor = t === 'eraser' ? 'cell' : 'crosshair'; };
    const only = h('input', { type: 'checkbox', id: 'penOnly' + Math.random().toString(36).slice(2, 7) }); only.checked = !!S.state.penOnly;
    only.addEventListener('change', () => { S.state.penOnly = only.checked; S.save(); pad.applyMode(); T.toast(only.checked ? '펜만 인식합니다. 손이 닿아도 글씨가 써지지 않습니다.' : '손가락과 펜 모두로 쓸 수 있습니다.'); });
    set(pad.tool);
    T.onPenOnly = () => { only.checked = !!S.state.penOnly; };
    return h('div', { class: 'tools' }, h('div', { class: 'seg', role: 'group', 'aria-label': '도구' }, bPen, bEr),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => pad.undo() }, '되돌리기'), h('button', { class: 'btn ghost', type: 'button', onclick: () => pad.redo() }, '다시'),
      h('button', { class: 'btn ghost', type: 'button', onclick: onClear }, '모두 지우기'), h('label', { class: 'check', for: only.id }, only, '펜만 인식'));
  }
  function gridCell(c, x, y, cell, paper, model) {
    if (model) { c.fillStyle = paper.dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.045)'; c.fillRect(x, y, cell, cell); }
    c.strokeStyle = paper.line; c.lineWidth = 1.2; c.setLineDash([]); c.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
    if (!model) { c.globalAlpha = 0.45; c.lineWidth = 1; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(x + cell / 2, y + 3); c.lineTo(x + cell / 2, y + cell - 3); c.moveTo(x + 3, y + cell / 2); c.lineTo(x + cell - 3, y + cell / 2); c.stroke(); c.globalAlpha = 1; c.setLineDash([]); }
  }
  const tint = s => (s >= T.PASS ? '46,158,107' : s >= 65 ? '217,154,27' : '210,56,44');

  // ---------- 상단 ----------
  function renderTop() {
    const st = S.state, box = $('#me'); if (!box) return;
    const lv = level(), a = T.needXp(lv), b = T.needXp(lv + 1), pct = Math.round(((st.xp - a) / (b - a)) * 100);
    box.replaceChildren(
      h('a', { class: 'lv', href: '#record', title: `경험치 ${st.xp - a} / ${b - a}` }, h('b', {}, 'Lv.' + lv), h('span', { class: 'bar' }, h('i', { style: 'width:' + pct + '%' }))),
      h('a', { class: 'coin', href: '#shop', title: '잉크방울' }, h('i', { class: 'drop' }), String(st.coins)),
      h('button', { class: 'btn small ghost', type: 'button', onclick: accountModal }, st.nick || '별명 정하기'));
  }
  S.onChange = renderTop;
  function accountModal() { askNick(true); }

  // ---------- 별명 (배움터의 다른 방과 같은 별명을 쓴다) ----------
  function askNick(edit) {
    const input = h('input', { id: 'tb-nick', type: 'text', maxlength: '4', placeholder: '예: 글씨꾼', autocomplete: 'off', value: S.state.nick || '' }), msg = h('p', { class: 'muted', 'aria-live': 'polite' });
    const go = () => { const r = T.host.checkNick(input.value); if (!r.ok) { msg.textContent = r.reason; input.focus(); return; } S.setNick(r.nick); closeModal(); T.toast(edit ? '별명을 바꿨습니다.' : `${r.nick} 님, 오늘의 첫 줄을 써 봅시다.`); };
    modal(h('h2', {}, edit ? '별명 바꾸기' : '별명을 정해 주세요'),
      h('p', { class: 'muted' }, '실제 이름 말고 별명을 4자까지 적어 주세요. 배움터의 다른 방과 같은 별명을 쓰고, 기록은 이 기기에만 남습니다.'),
      h('label', { for: 'tb-nick' }, '별명'), input, msg,
      h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeModal }, edit ? '닫기' : '나중에'), h('button', { class: 'btn', type: 'button', onclick: go }, edit ? '바꾸기' : '시작하기')));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); setTimeout(() => input.focus(), 50);
  }
  function lockedView(root, what) {
    root.append(h('section', { class: 'card center' }, h('h2', {}, '아직 열리지 않았습니다'), h('p', { class: 'muted' }, what), null));
  }

  // ---------- 글씨체 고르기 ----------
  function sampleCanvas(text, spec, cell, color) {
    const cv = h('canvas', { class: 'sample' }), n = [...text].length, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = n * cell * dpr; cv.height = cell * dpr; cv.style.width = n * cell + 'px'; cv.style.height = cell + 'px';
    const paint = () => { const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, n * cell, cell); [...text].forEach((ch, i) => T.drawChar(c, ch, spec, i * cell, 0, cell, color || cssVar('--ink'), 1)); };
    T.prepare(spec, text).then(paint); return cv;
  }
  function pickFont(onDone) {
    const st = S.state, opts = T.FONTS.map(f => ({ spec: { kind: 'web', family: f.family }, name: f.name, desc: f.desc }));
    if (logged() && S.font) opts.unshift({ spec: { kind: 'mine' }, name: '내 글씨체', desc: '내가 쓴 자모로 만든 글씨체' }, { spec: { kind: 'blend', family: st.blend.family, t: st.blend.t }, name: '융합 글씨체', desc: `내 글씨 ${100 - st.blend.t} : ${T.fontInfo(st.blend.family).name} ${st.blend.t}` });
    modal(h('h2', {}, '연습할 글씨체'),
      !logged() ? h('p', { class: 'muted' }, '대표 글씨체 가운데 하나를 골라 연습합니다. 내 글씨체를 만들면 내 글씨로도 연습할 수 있습니다.') : !S.font ? h('p', { class: 'muted' }, '내 글씨체 탭에서 3분 글씨 쓰기를 마치면 내 글씨체와 융합 글씨체가 여기에 생깁니다.') : null,
      h('div', { class: 'fontlist' }, opts.map(o => h('button', { type: 'button', class: 'fontrow' + (T.specKey(o.spec) === T.specKey(st.spec) ? ' on' : ''), onclick: () => { st.spec = o.spec; S.save(); closeModal(); onDone(); } },
        h('span', { class: 'meta' }, h('b', {}, o.name), h('small', {}, o.desc)), sampleCanvas('바른글씨', o.spec, 34)))));
  }

  // ---------- 연습 ----------
  function viewPractice(root) {
    const st = S.state;
    const controls = h('div', { class: 'controls' }), padWrap = h('div', { class: 'padwrap' }), result = h('div', { class: 'result', 'aria-live': 'polite' });
    const pad = new InkPad(), timer = h('span', { class: 'timer' }, '0.0초');
    let lay = null, cell = 80, token = 0, scored = false, tick = 0; const back = [];
    const nextText = () => { if (st.set === 'custom') { T.toast('직접 입력한 글입니다. 글감을 바꾸면 다른 글이 나옵니다.'); return; } back.push(st.idx); st.idx = T.pickIdx(st.set, st.idx); S.save(); build(); };
    const prevText = () => { if (!back.length) { T.toast('이전 글이 없습니다.'); return; } st.idx = back.pop(); S.save(); build(); };
    const text = () => (st.set === 'custom' ? [...(st.custom || '')].filter(c => c === ' ' || T.isHangul(c)).join('').trim() || '또박또박' : T.SETS[st.set].items[st.idx % T.SETS[st.set].items.length]);
    function drawControls() {
      const custom = h('input', { id: 'customText', type: 'text', maxlength: '40', placeholder: '연습할 글을 한글로 적어 주세요', value: st.custom || '' });
      custom.addEventListener('change', () => { st.custom = custom.value; S.save(); build(); });
      const sets = Object.entries(T.SETS).map(([k, v]) => [k, v.name]).concat([['custom', '직접 입력']]);
      const setSel = h('select', { id: 'tb-set', 'aria-label': '글감' }, sets.map(([k, name]) => h('option', { value: k, selected: k === st.set }, name)));
      setSel.addEventListener('change', () => { st.set = setSel.value; st.idx = T.pickIdx(st.set); back.length = 0; S.save(); drawControls(); build(); });
      controls.replaceChildren(...[
        h('button', { class: 'btn ghost pick', type: 'button', 'aria-label': '글씨체 고르기', onclick: () => pickFont(() => { drawControls(); build(); }) }, T.specName(st.spec), h('i', { class: 'caret' })),
        seg([['trace', '따라 쓰기'], ['blank', '빈 틀']], st.mode, v => { st.mode = v; S.save(); drawControls(); build(); }, '연습 방식'),
        seg([['L', '크게'], ['M', '중간'], ['S', '작게']], st.size, v => { st.size = v; if (st.set !== 'custom' && st.set !== 'read') st.set = T.SIZES[v].set; st.idx = T.pickIdx(st.set); back.length = 0; S.save(); drawControls(); build(); }, '글씨 크기'),
        h('label', { class: 'pickset' }, h('span', {}, '글감'), setSel),
        st.set === 'custom' ? custom : null].filter(Boolean));
    }
    function paint(scores, order) {
      const c = pad.bgCtx(), paper = paperOf();
      c.fillStyle = paper.bg; c.fillRect(0, 0, pad.w, pad.h);
      for (let r = 0; r < lay.rows; r++) for (let k = 0; k < lay.cols; k++) gridCell(c, k * cell, r * cell, cell, paper, lay.model[r]);
      for (const cl of lay.all) {
        if (cl.model) T.drawChar(c, cl.ch, st.spec, cl.c * cell, cl.r * cell, cell, paper.ink, 0.92);
        else if (st.mode === 'trace') T.drawChar(c, cl.ch, st.spec, cl.c * cell, cl.r * cell, cell, paper.ink, paper.dark ? 0.28 : 0.2);
      }
      if (scores) lay.cells.forEach((cl, i) => {
        const x = cl.c * cell, y = cl.r * cell, s = scores[i];
        c.fillStyle = `rgba(${tint(s)},.14)`; c.fillRect(x, y, cell, cell);
        c.fillStyle = `rgb(${tint(s)})`; c.font = `700 ${Math.max(10, Math.round(cell * 0.16))}px sans-serif`; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(String(s), x + 4, y + 3);
        if (order && order[i] && !order[i].ok) { c.fillStyle = '#8a3b2e'; c.textAlign = 'right'; c.fillText('획순', x + cell - 4, y + 3); }
      });
    }
    async function build() {
      const my = ++token, t = text(), W = Math.max(200, padWrap.clientWidth - 8), H = Math.max(120, padWrap.clientHeight - 8);
      scored = false; result.replaceChildren(); root.querySelector('.practice')?.classList.remove('scored'); padWrap.querySelector('.stamp')?.remove();
      await T.prepare(st.spec, t); if (my !== token) return;
      // 칸 크기는 쓸 자리(너비와 높이)에 맞춘다. 크기별로 한 줄에 놓는 칸 수와 가장 큰 칸이 다르다
      const sz = T.SIZES[st.size], fit = { L: [6, 240], M: [10, 140], S: [16, 84] }[st.size], mul = st.mode === 'blank' ? 2 : 1;
      let lines = [], cols = 1; cell = 0;
      for (let per = Math.min(fit[0], Math.max(2, [...t].length)); per >= 2; per--) {
        const ls = T.wrap(t, per).slice(0, sz.rows), cs = Math.max(...ls.map(l => [...l].length)), c = Math.floor(Math.min(fit[1], W / cs, H / (ls.length * mul)));
        if (c > cell) { cell = c; lines = ls; cols = cs; }
      }
      cell = Math.max(36, cell);
      lay = { cols, rows: lines.length * mul, model: [], all: [], cells: [] };
      lines.forEach((line, i) => {
        const wr = st.mode === 'blank' ? i * 2 + 1 : i;
        if (st.mode === 'blank') lay.model[wr - 1] = true;
        [...line].forEach((ch, k) => { if (ch === ' ') return; if (st.mode === 'blank') lay.all.push({ ch, c: k, r: wr - 1, model: true }); const cl = { ch, c: k, r: wr }; lay.all.push(cl); lay.cells.push(cl); });
      });
      pad.cell = cell; pad.resize(cols * cell, lay.rows * cell); pad.clear(); paint();
    }
    function grade() {
      if (scored) return;
      if (!pad.strokes.length) { T.toast('먼저 칸 안에 글씨를 써 주세요.'); return; }
      const at = new Map(lay.cells.map((cl, i) => [cl.c + ',' + cl.r, i])), buckets = lay.cells.map(() => []);
      for (const s of pad.strokes) for (const p of T.resample(s.pts, Math.max(1, cell * 0.02))) {
        const x = p[0] / cell, y = p[1] / cell, r = Math.floor(y); let k = Math.floor(x), i = at.get(k + ',' + r);
        if (i == null) { const a = at.get(k - 1 + ',' + r), b = at.get(k + 1 + ',' + r); i = a != null && (b == null || x - k < 0.5) ? a : b; }
        if (i != null) buckets[i].push([x - lay.cells[i].c, y - lay.cells[i].r]);
      }
      // 획순: 획을 통째로 칸에 나누어(획 가운데가 놓인 칸) 쓴 순서대로 살핀다. 지우개로 잘린 획이 있는 칸은 건너뛴다
      const inCell = lay.cells.map(() => []), cut = new Set();
      for (const s of pad.strokes) {
        if (s.pts.length < 2) continue;
        let mx = 0, my = 0; for (const p of s.pts) { mx += p[0]; my += p[1]; } mx /= s.pts.length * cell; my /= s.pts.length * cell;
        const i = at.get(Math.floor(mx) + ',' + Math.floor(my)); if (i == null) continue;
        if (s.dense) cut.add(i); inCell[i].push(s.pts.map(p => [p[0] / cell - lay.cells[i].c, p[1] / cell - lay.cells[i].r]));
      }
      const order = lay.cells.map((cl, i) => (cut.has(i) ? null : T.checkOrder(cl.ch, inCell[i])));
      const wrongOrder = lay.cells.map((cl, i) => (order[i] && !order[i].ok ? { ch: cl.ch, ...order[i] } : null)).filter(Boolean), checked = order.filter(Boolean).length;
      const scores = lay.cells.map((cl, i) => T.scoreCell(buckets[i], T.charPts(cl.ch, st.spec), st.mode));
      const total = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length), n = lay.cells.length;
      const secs = Math.max(1, (pad.lastUp - pad.firstDown) / 1000), cpm = Math.round((n / secs) * 60), pass = total >= T.PASS;
      scored = true; pad.locked = true; clearInterval(tick); paint(scores, order); root.querySelector('.practice')?.classList.add('scored');
      const rw = logged() ? T.reward({ score: total, chars: n, size: st.size, mode: st.mode, cpm }) : null;
      if (pass) padWrap.append(stampEl(stampOf()));
      const weak = lay.cells.filter((_, i) => scores[i] < T.PASS).map(c => c.ch);
      result.replaceChildren(h('div', { class: 'scorecard ' + (pass ? 'pass' : 'fail') },
        h('div', { class: 'big' }, h('b', {}, String(total)), h('span', {}, '점')),
        h('div', { class: 'detail' },
          h('p', { class: 'verdict' }, pass ? '통과! 본보기와 85% 넘게 닮았습니다.' : `통과까지 ${T.PASS - total}점. ${weak.length ? '‘' + [...new Set(weak)].slice(0, 4).join(', ') + '’ 글자를 본보기에 더 가깝게 써 보세요.' : ''}`),
          wrongOrder.length
            ? h('p', { class: 'ordnote bad' }, '획순: ' + wrongOrder.slice(0, 3).map(w => `‘${w.ch}’ ${w.at}번째 획의 ${w.kind === 'dir' ? '방향이 반대' : '순서가 다름'}`).join(' · ') + (wrongOrder.length > 3 ? ` 외 ${wrongOrder.length - 3}자` : '') + ' ',
              h('button', { class: 'linkbtn', type: 'button', onclick: () => { st.order = Object.assign({ mode: 'guide', done: 0 }, st.order, { set: 4, i: 0, text: [...new Set(wrongOrder.map(w => w.ch))].join('') }); S.save(); location.hash = '#order'; } }, '획순 연습하기'))
            : checked ? h('p', { class: 'ordnote' }, checked === n ? '획순도 모두 맞았습니다.' : `획순을 살핀 ${checked}자는 모두 맞았습니다.`) : null,
          h('p', { class: 'muted' }, `빠르기 ${cpm}글자/분 · ${secs.toFixed(1)}초 · 목표 ${T.SIZES[st.size].cpm}글자/분`),
          rw ? h('p', { class: 'gain' }, h('b', {}, `경험치 +${rw.xp}`), h('span', {}, h('i', { class: 'drop' }), `+${rw.coins}`), rw.notes.length ? h('small', {}, rw.notes.join(' · ')) : null) : h('p', { class: 'muted' }, '연습을 통과하면 경험치와 잉크방울이 쌓입니다.'),
          rw && rw.up ? h('p', { class: 'levelup' }, `레벨 ${rw.level} 달성!` + (rw.unlocked.length ? ' 새로 열림: ' + rw.unlocked.join(', ') : '')) : null),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', type: 'button', onclick: build }, '다시 쓰기'), h('button', { class: 'btn', type: 'button', onclick: nextText }, '다음 글'))));
    }
    pad.onInk = () => {
      clearInterval(tick);
      if (pad.firstDown && !scored) tick = setInterval(() => { if (!document.body.contains(timer)) return clearInterval(tick); timer.textContent = ((performance.now() - pad.firstDown) / 1000).toFixed(1) + '초'; }, 100);
      else timer.textContent = '0.0초';
    };
    padWrap.append(pad.el);
    const foot = h('div', { class: 'pfoot' }, padTools(pad, build),
      h('div', { class: 'tools end' }, h('button', { class: 'btn ghost', type: 'button', onclick: prevText }, '이전 글'), h('button', { class: 'btn ghost', type: 'button', onclick: nextText }, '다른 글'), timer, h('button', { class: 'btn go', type: 'button', onclick: grade }, '채점하기')));
    // 한 화면에 들어오게: 위에 고르는 줄, 가운데 쓰는 자리, 아래에 도구. 채점 결과는 도구 줄 자리에 뜬다
    root.append(h('section', { class: 'practice' }, controls, padWrap, foot, result));
    drawControls(); build();
    let rz; const onResize = () => { clearTimeout(rz); rz = setTimeout(() => { if (!document.body.contains(padWrap)) return window.removeEventListener('resize', onResize); if (!pad.strokes.length) build(); }, 200); };
    window.addEventListener('resize', onResize);
  }

  // ---------- 사진 올리기 공용 ----------
  async function savePdf(canvas, base) {
    let blob, name;
    if (window.jspdf) { const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297); blob = pdf.output('blob'); name = base + '.pdf'; }
    else { blob = await new Promise(r => canvas.toBlob(r, 'image/png')); name = base + '.png'; }
    return S.saveFile(name, blob);
  }
  // 사진 위에 네 모서리 손잡이를 띄우고, 버튼을 누르면 onGo(gray, 사진 픽셀 좌표의 모서리)를 부른다
  function markStage(img, maxW, goLabel, onGo, onCancel) {
    const W = Math.min(560, Math.max(220, maxW)), H = Math.round((W * img.height) / img.width), cv = h('canvas', { width: String(W), height: String(H) });
    cv.getContext('2d').drawImage(img, 0, 0, W, H);
    const gray = T.toGray(img, 1600), found = T.findMarks(gray), marks = found || [[0.1, 0.14], [0.9, 0.14], [0.9, 0.95], [0.1, 0.95]];
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.append(poly);
    const upd = () => poly.setAttribute('points', marks.map(m => m[0] * W + ',' + m[1] * H).join(' '));
    const box = h('div', { class: 'photo', style: `width:${W}px;height:${H}px` }, cv, svg);
    marks.forEach((m, i) => {
      const d = h('div', { class: 'handle', style: `left:${m[0] * W}px;top:${m[1] * H}px`, 'aria-label': `모서리 ${i + 1}` }, String(i + 1));
      d.addEventListener('pointerdown', e => { e.preventDefault(); d.setPointerCapture(e.pointerId); });
      d.addEventListener('pointermove', e => { if (!d.hasPointerCapture(e.pointerId)) return; const r = box.getBoundingClientRect(); m[0] = Math.max(0, Math.min(1, (e.clientX - r.left) / W)); m[1] = Math.max(0, Math.min(1, (e.clientY - r.top) / H)); d.style.left = m[0] * W + 'px'; d.style.top = m[1] * H + 'px'; upd(); });
      box.append(d);
    });
    upd();
    const go = h('button', { class: 'btn', type: 'button', onclick: async () => { go.disabled = true; try { await onGo(gray, marks.map(m => [m[0] * gray.W, m[1] * gray.H])); } finally { go.disabled = false; } } }, goLabel);
    const el = h('div', { class: 'stagebox' }, h('p', { class: 'muted' }, found ? '검은 네모 네 개를 찾았습니다. 번호가 네모 한가운데에 있는지 확인하고, 어긋났으면 끌어서 맞춰 주세요.' : '검은 네모를 자동으로 찾지 못했습니다. 번호 1~4를 왼쪽 위부터 시계 방향으로 네모 한가운데에 끌어다 놓아 주세요.'), box, h('div', { class: 'row' }, go, h('button', { class: 'btn ghost', type: 'button', onclick: () => { el.remove(); onCancel && onCancel(); } }, '사진 취소')));
    return el;
  }
  function photoInput(id, onImg) {
    const file = h('input', { id, type: 'file', accept: 'image/*' });
    file.addEventListener('change', () => { const f = file.files[0]; if (!f) return; const img = new Image(); img.onload = () => onImg(img); img.onerror = () => T.toast('사진을 열지 못했습니다. JPG나 PNG 사진으로 올려 주세요.'); img.src = URL.createObjectURL(f); });
    return file;
  }
  // 종이에 쓴 자모 사진으로 글씨체 만들기
  function photoFontCard(root) {
    const stage = h('div', {}), sheet = document.createElement('canvas');
    const dl = h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
      dl.disabled = true;
      try { await T.prepare({ kind: 'web', family: 'Gowun Batang' }, '또박또박 내 글씨체 견본지'); await T.prepare({ kind: 'web', family: 'Gowun Dodum' }, T.BASE_JAMO.join('')); T.renderFontSheet(sheet); if (await savePdf(sheet, 'ttobak-font-sheet')) T.toast('견본지를 저장했습니다. A4에 인쇄해 주세요.'); }
      catch (e) { T.toast(e.message || '견본지를 저장하지 못했습니다.'); }
      dl.disabled = false;
    } }, '글씨체 견본지 받기 (PDF)');
    const file = photoInput('fontPhoto', img => stage.replaceChildren(markStage(img, root.clientWidth - 48, '이 사진으로 글씨체 만들기', async (gray, marks) => {
      const { jamo, missing } = T.readFontSheet(gray, marks), got = Object.keys(jamo).length;
      if (got < 6) { T.toast('글씨를 거의 찾지 못했습니다. 모서리 번호 위치와 사진 밝기를 확인해 주세요.'); return; }
      const ink = cssVar('--ink');
      const still = missing.filter(k => !(S.font && S.font[k]));
      modal(h('h2', {}, `자모 ${got}자를 읽었습니다`),
        h('p', { class: 'muted' }, missing.length ? `읽지 못한 글자: ${missing.join(' ')}. ` + (still.length ? '저장한 뒤 ‘자모 고치기’에서 화면에 직접 써 넣을 수 있습니다.' : '이 글자들은 지금 글씨체의 것을 그대로 둡니다.') : '모든 칸을 읽었습니다. 모양이 이상한 글자는 저장한 뒤 ‘자모 고치기’에서 다시 쓸 수 있습니다.'),
        h('div', { class: 'jamogrid' }, T.BASE_JAMO.filter(k => jamo[k]).map(k => { const b = h('div', { class: 'jcell' }), cv = h('canvas', { width: '88', height: '88' }); T.drawStrokes(cv.getContext('2d'), T.thumb(jamo[k]), 0, 0, 88, ink, 0.05); b.append(cv); return b; })),
        h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: closeModal }, '취소'),
          h('button', { class: 'btn', type: 'button', onclick: async () => { closeModal(); const merged = Object.assign({}, S.font || {}, jamo); for (const key of Object.keys(jamo)) { delete merged[key + ':f']; delete merged[key + ':t']; } await S.saveFont(merged); T.toast('사진으로 내 글씨체를 만들었습니다.'); root.replaceChildren(); fontHome(root); } }, '이 글씨로 저장')));
    })));
    return h('section', { class: 'card' }, h('h2', {}, '종이에 써서 사진으로 만들기'),
      h('p', { class: 'muted' }, '견본지를 인쇄해 자모 24자를 펜으로 쓰고, 사진을 찍어 올리면 종이 글씨 그대로 글씨체가 만들어집니다.'),
      h('ul', { class: 'plain' }, h('li', {}, '진한 펜으로 쓰고, 그림자가 지지 않는 밝은 곳에서 종이를 똑바로 찍어 주세요.'), h('li', {}, '획이 서로 떨어지지 않게, 칸 왼쪽 위 이름표는 피해서 써 주세요.')),
      h('div', { class: 'row' }, dl), h('div', { class: 'ctl' }, h('label', { class: 'lab', for: 'fontPhoto' }, '견본지 사진'), file), stage);
  }

  // ---------- 내 글씨체 ----------
  function textBlock(cv, text, spec, cell, width, color) {
    const pos = []; let x = 0, y = 0;
    for (const ch of [...text]) { if (ch === '\n') { x = 0; y++; continue; } const a = T.advance(ch) * cell; if (x + a > width && x > 0) { x = 0; y++; if (ch === ' ') continue; } pos.push([ch, x, y]); x += a; }
    const hh = (y + 1) * cell * 1.1, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = width * dpr; cv.height = hh * dpr; cv.style.width = width + 'px'; cv.style.height = hh + 'px';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const [ch, px, py] of pos) T.drawChar(c, ch, spec, px, py * cell * 1.1, cell, color, 1);
  }
  function viewMyFont(root) {
    if (!logged()) return lockedView(root, '3분 동안 자음과 모음 24자를 쓰면 나만의 글씨체가 만들어지고, 폰트 파일로 받을 수 있습니다.');
    S.font ? fontHome(root) : fontIntro(root);
  }
  function fontIntro(root) {
    root.replaceChildren(h('section', { class: 'card' }, h('h2', {}, '3분 글씨 쓰기로 내 글씨체 만들기'),
      h('p', {}, '글자 28자를 한 칸에 하나씩 써 주세요. 쓴 글자에서 첫소리·모음·받침 모양을 따로 가려내, 받침 있는 글자와 겹모음, 쌍자음까지 조합해 한글 2,350자 글씨체를 만듭니다.'),
      h('ul', { class: 'plain' }, h('li', {}, '평소 쓰는 대로, 칸을 넉넉히 채워서 써 주세요. 낯선 글자도 있지만 보이는 대로 쓰면 됩니다.'), h('li', {}, '첫소리 → 모음 → 받침 순서로 써 주세요.'), h('li', {}, '마음에 안 들면 지우고 다시 쓸 수 있습니다. 나중에 한 자씩 고칠 수도 있습니다.'), h('li', {}, '완성된 글씨체는 TTF 폰트 파일로 받을 수 있습니다.')),
      h('button', { class: 'btn', type: 'button', onclick: () => capture(root, T.FONT_CHARS.slice(), {}) }, '3분 글씨 쓰기 시작')), photoFontCard(root));
  }
  function capture(root, queue, jamo) {
    const total = queue.length, pad = new InkPad(), size = Math.min(300, Math.max(200, root.clientWidth - 48));
    const big = h('div', { class: 'prompt' }), prog = h('span', {}), clock = h('span', { class: 'timer' }, '3:00'), t0 = Date.now();
    let i = 0;
    pad.cell = size; pad.resize(size, size);
    const bg = () => { const c = pad.bgCtx(), p = T.PAPERS[0]; c.fillStyle = p.bg; c.fillRect(0, 0, size, size); gridCell(c, 0, 0, size, p, false); };
    const show = () => { const k = queue[i]; big.replaceChildren(h('b', {}, k), h('span', {}, T.JAMO_NAMES[k] || '이 글자를 써 주세요')); prog.textContent = `${i + 1} / ${total}`; pad.clear(); bg(); prevBtn.disabled = i === 0; };
    const prevBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => { if (i > 0) { i--; show(); } } }, '이전 글자');
    const tm = setInterval(() => { if (!document.body.contains(clock)) return clearInterval(tm); const left = Math.max(0, 180 - Math.floor((Date.now() - t0) / 1000)); clock.textContent = left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : '천천히 마무리하세요'; }, 500);
    const next = async () => {
      if (!pad.strokes.length) { T.toast('칸 안에 글자를 써 주세요.'); return; }
      const k = queue[i], drawn = pad.strokes.map(s => T.rdp(s.pts.map(p => [p[0] / size, p[1] / size]), 0.006));
      if (T.JAMO_NAMES[k]) { jamo[k] = drawn; jamo[k + ':f'] = null; jamo[k + ':t'] = null; } // 자모 하나를 고치면 그 자모의 자리별 모양도 새 것으로
      else {
        // 글자째 받은 것은 첫소리·모음·받침으로 갈라 담는다
        const got = T.splitSyllable(k, drawn);
        if (!got) { T.toast('획이 모자랍니다. 첫소리, 모음, 받침을 모두 써 주세요.'); return; }
        for (const key in got) { jamo[key] = got[key]; if (key.endsWith(':t') && !jamo[key.slice(0, 1)]) jamo[key.slice(0, 1)] = got[key]; }
      }
      if (++i < total) return show();
      clearInterval(tm); const merged = Object.assign({}, S.font || {}, jamo); for (const key in merged) if (!merged[key]) delete merged[key];
      await S.saveFont(merged);
      T.toast(total > 1 ? '내 글씨체가 완성됐습니다.' : '글자를 고쳤습니다.'); root.replaceChildren(); fontHome(root);
    };
    root.replaceChildren(h('section', { class: 'card stage center' },
      h('div', { class: 'row between wide' }, prog, clock), big, pad.el,
      padTools(pad, () => { pad.clear(); bg(); }),
      h('div', { class: 'row' }, total > 1 ? prevBtn : null, h('button', { class: 'btn', type: 'button', onclick: next }, total > 1 ? '다음' : '저장'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { clearInterval(tm); root.replaceChildren(); viewMyFont(root); } }, total > 1 ? '그만두고 돌아가기' : '취소'))));
    show();
  }
  async function download(btn, spec, family, file) {
    const label = btn.textContent; btn.disabled = true;
    try {
      const buf = await T.buildFont(spec, family, p => { btn.textContent = `글씨체 굽는 중 ${Math.round(p * 100)}%`; });
      const ok = await S.saveFile(file, new Blob([buf], { type: 'font/ttf' }));
      if (ok) T.toast('폰트 파일을 저장했습니다. 파일을 열어 설치하면 문서에서도 쓸 수 있습니다.');
    } catch (e) { T.toast(e.message || '폰트를 만들지 못했습니다.'); }
    btn.textContent = label; btn.disabled = false;
  }
  function fontHome(root) {
    const st = S.state, ink = cssVar('--ink');
    const width = () => Math.max(220, Math.min(720, root.clientWidth - 48));
    const prev = h('canvas', { class: 'sample block' }), typed = h('textarea', { id: 'tryText', rows: '2', maxlength: '120' }, '');
    typed.value = '오늘도 또박또박, 바른 글씨 고운 마음!';
    const drawPrev = () => textBlock(prev, typed.value || ' ', { kind: 'mine' }, 44, width(), ink);
    typed.addEventListener('input', drawPrev);
    const dl1 = h('button', { class: 'btn', type: 'button', onclick: () => download(dl1, { kind: 'mine' }, 'Ttobak MyHand', 'ttobak-myhand.ttf') }, '내 글씨체 폰트 받기 (TTF)');
    const jamoGrid = h('div', { class: 'jamogrid' }, T.BASE_JAMO.map(k => { const b = h('button', { type: 'button', class: S.font[k] ? '' : 'empty', 'data-k': k, title: T.JAMO_NAMES[k] + ' 다시 쓰기', onclick: () => capture(root, [k], {}) }); const cv = h('canvas', { width: '88', height: '88' }); if (S.font[k]) T.drawStrokes(cv.getContext('2d'), T.thumb(S.font[k]), 0, 0, 88, ink, 0.05); b.append(cv); return b; }));
    // 융합
    const cmp = h('canvas', { class: 'sample block' }), tVal = h('output', { for: 'blendT' }, '');
    const slider = h('input', { id: 'blendT', type: 'range', min: '0', max: '100', step: '5', value: String(st.blend.t) });
    const chips = h('div', { class: 'seg wrap', role: 'group', 'aria-label': '합칠 글씨체' });
    const bspec = () => ({ kind: 'blend', family: st.blend.family, t: st.blend.t });
    const sample = '바른 글씨 고운 마음';
    async function drawCmp() {
      chips.replaceChildren(...T.FONTS.map(f => h('button', { type: 'button', class: f.family === st.blend.family ? 'on' : '', 'aria-pressed': String(f.family === st.blend.family), onclick: () => { st.blend.family = f.family; S.save(); drawCmp(); } }, f.name)));
      tVal.textContent = `내 글씨 ${100 - st.blend.t} : ${T.fontInfo(st.blend.family).name} ${st.blend.t}`;
      await T.prepare(bspec(), sample);
      const cell = Math.min(52, Math.floor(width() / 10)), w = width(), dpr = Math.min(window.devicePixelRatio || 1, 2), rows = [['내 글씨', { kind: 'mine' }], [T.fontInfo(st.blend.family).name, { kind: 'web', family: st.blend.family }], ['융합 결과', bspec()]];
      const rh = cell + 22; cmp.width = w * dpr; cmp.height = rows.length * rh * dpr; cmp.style.width = w + 'px'; cmp.style.height = rows.length * rh + 'px';
      const c = cmp.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mut = cssVar('--ink-2'), acc = cssVar('--accent');
      rows.forEach(([name, spec], r) => { c.fillStyle = mut; c.font = '12px sans-serif'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(name, 0, r * rh + 2); let x = 0; for (const ch of [...sample]) { T.drawChar(c, ch, spec, x, r * rh + 16, cell, r === 2 ? acc : ink, 1); x += T.advance(ch) * cell; } });
    }
    slider.addEventListener('input', () => { st.blend.t = +slider.value; drawCmp(); }); slider.addEventListener('change', () => S.save());
    const dl2 = h('button', { class: 'btn ghost', type: 'button', onclick: () => download(dl2, bspec(), 'Ttobak Blend', 'ttobak-blend.ttf') }, '융합 글씨체 폰트 받기 (TTF)');
    const pick = spec => { st.spec = spec; S.save(); location.hash = '#practice'; T.toast(T.specName(spec) + '로 연습합니다.'); };
    root.append(
      h('section', { class: 'card' }, h('h2', {}, '내 글씨체'), h('label', { for: 'tryText', class: 'lab' }, '내 글씨체로 써 보기'), typed, prev,
        h('div', { class: 'row' }, dl1, h('button', { class: 'btn ghost', type: 'button', onclick: () => pick({ kind: 'mine' }) }, '내 글씨체로 연습하기')),
        h('p', { class: 'muted small' }, '폰트에는 한글 2,350자와 자모, 문장 부호 네 개(. , ! ?)가 들어갑니다. 숫자와 영문은 기본 글꼴로 보입니다.')),
      h('section', { class: 'card' }, h('h2', {}, '오픈 글씨체와 합쳐 다듬기'),
        h('p', { class: 'muted' }, '획 모양은 내 글씨 그대로 두고, 획의 자리·길이·간격을 고른 글씨체에 맞춰 균형을 바로잡습니다. 비율을 오른쪽으로 옮길수록 고른 글씨체에 가까워집니다.'),
        chips, h('div', { class: 'ctl' }, h('label', { class: 'lab', for: 'blendT' }, '융합 비율'), slider, tVal), cmp,
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => pick(bspec()) }, '융합 글씨체로 연습하기'), dl2)),
      h('section', { class: 'card' }, h('h2', {}, '자모 고치기'), h('p', { class: 'muted' }, '마음에 들지 않는 자모를 누르면 그 글자만 다시 쓸 수 있습니다.'), jamoGrid,
        h('button', { class: 'btn ghost', type: 'button', onclick: () => capture(root, T.FONT_CHARS.slice(), {}) }, '처음부터 다시 만들기')), photoFontCard(root));
    drawPrev(); drawCmp();
  }

  // ---------- 종이 연습 ----------
  function viewPaper(root) {
    if (!logged()) return lockedView(root, 'A4 연습지를 PDF로 받아 종이에 쓰고, 사진을 올리면 글씨 점수를 매겨 줍니다.');
    const st = S.state, opt = { size: st.size, mode: st.mode, set: st.set === 'custom' ? T.SIZES[st.size].set : st.set };
    const prev = h('canvas', { class: 'a4' }), ctl = h('div', { class: 'controls' }); let sheet = null, token = 0;
    async function make() {
      const my = ++token;
      ctl.replaceChildren(
        h('div', { class: 'ctl' }, h('span', { class: 'lab' }, '글씨체'), h('button', { class: 'btn ghost pick', type: 'button', onclick: () => pickFont(make) }, T.specName(st.spec), h('i', { class: 'caret' }))),
        h('div', { class: 'ctl' }, h('span', { class: 'lab' }, '방식'), seg([['trace', '희미한 글씨 따라 쓰기'], ['blank', '빈 틀에 쓰기']], opt.mode, v => { opt.mode = v; make(); }, '연습 방식')),
        h('div', { class: 'ctl' }, h('span', { class: 'lab' }, '크기'), seg(Object.entries(T.SIZES).map(([k, v]) => [k, v.name]), opt.size, v => { opt.size = v; opt.set = T.SIZES[v].set; make(); }, '글씨 크기')),
        h('div', { class: 'ctl' }, h('span', { class: 'lab' }, '글감'), seg(Object.entries(T.SETS).map(([k, v]) => [k, v.name]), opt.set, v => { opt.set = v; make(); }, '글감')));
      const lines = T.sheetLines(T.shuffle(T.SETS[opt.set].items), opt.size, opt.mode);
      const id = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
      const sh = { id, size: opt.size, mode: opt.mode, spec: JSON.parse(JSON.stringify(st.spec)), lines, ts: Date.now() };
      await T.prepare(sh.spec, lines.join('') ); await T.prepare({ kind: 'web', family: 'Gowun Batang' }, '또박또박 손글씨 연습지'); if (my !== token) return;
      sheet = sh; T.renderSheet(sh, prev);
    }
    const dl = h('button', { class: 'btn', type: 'button', onclick: async () => {
      if (!sheet) return; dl.disabled = true;
      try {
        let blob, name;
        if (window.jspdf) { const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); pdf.addImage(prev.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297); blob = pdf.output('blob'); name = `ttobak-${sheet.id}.pdf`; }
        else { blob = await new Promise(r => prev.toBlob(r, 'image/png')); name = `ttobak-${sheet.id}.png`; }
        if (await S.saveFile(name, blob)) { if (!st.sheets.some(s => s.id === sheet.id)) { st.sheets.unshift(sheet); st.sheets.length = Math.min(8, st.sheets.length); S.save(); } T.toast('연습지를 저장했습니다. A4에 실제 크기로 인쇄해 주세요.'); drawPick(); }
      } catch (e) { T.toast(e.message || '연습지를 저장하지 못했습니다.'); }
      dl.disabled = false;
    } }, 'A4 연습지 받기 (PDF)');

    // 사진 채점
    const pick = h('select', { id: 'sheetPick' }), file = photoInput('photo', img => { out.replaceChildren(); stage.replaceChildren(markStage(img, root.clientWidth - 48, '채점하기', async (gray, marks) => { const sh = st.sheets.find(s => s.id === pick.value); if (!sh) { T.toast('어느 연습지인지 골라 주세요.'); return; } await T.prepare(sh.spec, sh.lines.join('')); showPaperResult(sh, T.analyzeSheet(sh, gray, marks)); }, () => { file.value = ''; out.replaceChildren(); })); }), stage = h('div', { class: 'photostage' }), out = h('div', { class: 'result', 'aria-live': 'polite' });
    function drawPick() {
      pick.replaceChildren(...(st.sheets.length ? st.sheets.map(s => h('option', { value: s.id }, `${s.id} · ${T.SIZES[s.size].name} · ${s.mode === 'blank' ? '빈 틀' : '따라 쓰기'} · ${new Date(s.ts).toLocaleDateString('ko-KR')}`)) : [h('option', { value: '' }, '먼저 연습지를 받아 주세요')]));
    }
    function showPaperResult(sh, res) {
      const sc = 0.5, cv = h('canvas', { class: 'a4', width: String(T.SHEET.W * sc), height: String(T.SHEET.H * sc) }), c = cv.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
      for (const cl of res.cells) {
        const x = cl.x * sc, y = cl.y * sc, cell = res.cell * sc, px = cell / cl.N;
        T.drawChar(c, cl.ch, sh.spec, x, y, cell, '#17695a', 0.22);
        c.fillStyle = '#1b2330'; for (let j = 0; j < cl.N; j++) for (let i = 0; i < cl.N; i++) if (cl.ink[j * cl.N + i]) c.fillRect(x + i * px, y + j * px, px + 0.5, px + 0.5);
        c.fillStyle = `rgba(${tint(cl.score)},.15)`; c.fillRect(x, y, cell, cell); c.strokeStyle = '#ccc'; c.strokeRect(x + 0.5, y + 0.5, cell, cell);
        c.fillStyle = `rgb(${tint(cl.score)})`; c.font = '700 11px sans-serif'; c.textBaseline = 'top'; c.textAlign = 'left'; c.fillText(String(cl.score), x + 3, y + 2);
      }
      const empty = res.cells.every(c => c.score === 0), pass = res.total >= T.PASS;
      const rw = empty ? null : T.reward({ score: res.total, chars: res.cells.length, size: sh.size, mode: sh.mode, cpm: 0, paper: true });
      out.replaceChildren(h('div', { class: 'scorecard ' + (pass ? 'pass' : 'fail') },
        h('div', { class: 'big' }, h('b', {}, String(res.total)), h('span', {}, '점')),
        h('div', { class: 'detail' }, h('p', { class: 'verdict' }, empty ? '글씨를 찾지 못했습니다. 모서리 번호 위치와 사진 밝기를 확인하고 다시 올려 주세요.' : pass ? '통과! 종이 글씨가 본보기와 85% 넘게 닮았습니다.' : `통과까지 ${T.PASS - res.total}점. 붉게 표시된 칸을 다시 연습해 보세요.`),
          rw ? h('p', { class: 'gain' }, h('b', {}, `경험치 +${rw.xp}`), h('span', {}, h('i', { class: 'drop' }), `+${rw.coins}`), h('small', {}, '종이 연습은 경험치 1.5배')) : null,
          rw && rw.up ? h('p', { class: 'levelup' }, `레벨 ${rw.level} 달성!` + (rw.unlocked.length ? ' 새로 열림: ' + rw.unlocked.join(', ') : '')) : null)),
        h('p', { class: 'muted small' }, '초록 본보기 위에 사진에서 읽은 내 글씨를 겹쳐 보여 줍니다.'), cv);
      if (pass) out.firstChild.append(stampEl(stampOf(), true));
    }
    root.append(
      h('section', { class: 'card' }, h('h2', {}, '1. 연습지 만들기'), ctl, h('div', { class: 'a4wrap' }, prev), h('div', { class: 'row' }, dl, h('button', { class: 'btn ghost', type: 'button', onclick: make }, '다른 글로 바꾸기'))),
      h('section', { class: 'card' }, h('h2', {}, '2. 종이에 쓰고 사진으로 채점받기'),
        h('ul', { class: 'plain' }, h('li', {}, '진한 펜으로 쓰고, 그림자가 지지 않는 밝은 곳에서 찍어 주세요.'), h('li', {}, '네 모서리의 검은 네모가 모두 보이게 종이를 똑바로 찍어 주세요.')),
        h('div', { class: 'ctl' }, h('label', { class: 'lab', for: 'sheetPick' }, '연습지'), pick), h('div', { class: 'ctl' }, h('label', { class: 'lab', for: 'photo' }, '사진'), file), stage, out));
    make(); drawPick();
  }

  // ---------- 꾸미기 ----------
  function viewShop(root) {
    if (!logged()) return lockedView(root, '레벨이 오르면 새 펜과 잉크 색이 열리고, 잉크방울로 종이와 도장을 뽑을 수 있습니다.');
    const st = S.state, lv = level();
    const redraw = () => { root.replaceChildren(); viewShop(root); };
    const item = (on, locked, onclick, ...kids) => h('button', { type: 'button', class: 'item' + (on ? ' on' : '') + (locked ? ' locked' : ''), disabled: locked, 'aria-pressed': String(!!on), onclick }, kids);
    const penDemo = p => { const cv = h('canvas', { width: '120', height: '44' }); const pts = []; for (let i = 0; i <= 40; i++) pts.push([10 + i * 2.5, 22 + Math.sin(i / 5) * 12 * (1 - i / 80), i * (8 + 10 * Math.abs(Math.cos(i / 6)))]); drawInk(cv.getContext('2d'), { pts, pen: p, hex: cssVar('--ink') }, 60); return cv; };
    function gacha() {
      if (st.coins < T.GACHA_COST) { T.toast(`잉크방울이 ${T.GACHA_COST - st.coins}개 모자랍니다. 연습을 통과하면 모을 수 있습니다.`); return; }
      const pool = T.PAPERS.slice(1).map(p => ['papers', p]).concat(T.STAMPS.slice(1).map(s => ['stamps', s]));
      let r = Math.random() * pool.reduce((a, [, x]) => a + T.RAR[x.rar].w, 0), got = pool[0];
      for (const p of pool) { r -= T.RAR[p[1].rar].w; if (r <= 0) { got = p; break; } }
      const [kind, it] = got, dup = st[kind].includes(it.id);
      st.coins -= T.GACHA_COST; if (dup) st.coins += 20; else st[kind].push(it.id); S.save();
      modal(h('div', { class: 'center pop' }, h('p', { class: 'rar ' + it.rar }, T.RAR[it.rar].name), kind === 'papers' ? paperSwatch(it) : stampEl(it),
        h('h2', {}, kind === 'papers' ? it.name : `‘${it.text}’ 도장`), h('p', { class: 'muted' }, dup ? '이미 가진 아이템이라 잉크방울 20개를 돌려받았습니다.' : '새 아이템입니다. 아래 모음에서 골라 쓸 수 있습니다.'),
        h('div', { class: 'row' }, !dup ? h('button', { class: 'btn', type: 'button', onclick: () => { st[kind === 'papers' ? 'paper' : 'stamp'] = it.id; S.save(); closeModal(); redraw(); } }, '바로 쓰기') : null, h('button', { class: 'btn ghost', type: 'button', onclick: () => { closeModal(); redraw(); } }, '닫기'))));
    }
    root.append(
      h('section', { class: 'card' }, h('h2', {}, '펜'), h('p', { class: 'muted' }, `지금 레벨 ${lv}. 레벨이 오르면 새 펜이 열립니다.`),
        h('div', { class: 'grid' }, T.PENS.map(p => item(st.pen === p.id, p.lv > lv, () => { st.pen = p.id; S.save(); redraw(); }, penDemo(p), h('b', {}, p.name), p.lv > lv ? h('small', {}, `Lv.${p.lv}에 열림`) : null)))),
      h('section', { class: 'card' }, h('h2', {}, '잉크 색'),
        h('div', { class: 'grid tight' }, T.COLORS.map(c => item(st.color === c.id, c.lv > lv, () => { st.color = c.id; S.save(); redraw(); }, h('i', { class: 'dot', style: 'background:' + (c.css || c.hex) }), h('b', {}, c.name), c.lv > lv ? h('small', {}, `Lv.${c.lv}`) : null)))),
      h('section', { class: 'card gacha' }, h('h2', {}, '아이템 뽑기'), h('p', { class: 'muted' }, '종이 스킨 7종과 통과 도장 5종 가운데 하나가 나옵니다. 이미 가진 것이 나오면 20개를 돌려받습니다.'),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: gacha }, h('i', { class: 'drop' }), `${T.GACHA_COST}개로 한 번 뽑기`), h('span', { class: 'muted' }, `가진 잉크방울 ${st.coins}개`))),
      h('section', { class: 'card' }, h('h2', {}, '종이'), h('div', { class: 'grid' }, T.PAPERS.map(p => { const own = st.papers.includes(p.id); return item(st.paper === p.id, !own, () => { st.paper = p.id; S.save(); redraw(); }, paperSwatch(p), h('b', {}, p.name), h('small', {}, own ? T.RAR[p.rar].name : '뽑기로 얻습니다')); }))),
      h('section', { class: 'card' }, h('h2', {}, '통과 도장'), h('div', { class: 'grid' }, T.STAMPS.map(s => { const own = st.stamps.includes(s.id); return item(st.stamp === s.id, !own, () => { st.stamp = s.id; S.save(); redraw(); }, stampEl(s, true), h('small', {}, own ? T.RAR[s.rar].name : '뽑기로 얻습니다')); }))));
  }

  // ---------- 기록 ----------
  function viewRecord(root) {
    if (!logged()) return lockedView(root, '점수, 빠르기, 레벨과 연속 연습 기록이 쌓입니다.');
    const st = S.state, lv = level(), a = T.needXp(lv), b = T.needXp(lv + 1), d = st.day.d === T.today() ? st.day : { L: 0, M: 0, S: 0, bonus: 0 };
    const stat = (v, l) => h('div', { class: 'stat' }, h('b', {}, v), h('span', {}, l));
    const recent = st.hist.slice(0, 20).reverse();
    const nextPen = T.PENS.find(p => p.lv > lv), nextCol = T.COLORS.find(c => c.lv > lv);
    root.append(
      h('section', { class: 'card' }, h('h2', {}, `레벨 ${lv}`), h('div', { class: 'xpbar' }, h('i', { style: `width:${Math.round(((st.xp - a) / (b - a)) * 100)}%` })),
        h('p', { class: 'muted' }, `다음 레벨까지 경험치 ${b - st.xp}` + (nextPen || nextCol ? ` · 다음에 열리는 것: ${[nextPen && `${nextPen.name}(Lv.${nextPen.lv})`, nextCol && `${nextCol.name} 잉크(Lv.${nextCol.lv})`].filter(Boolean).join(', ')}` : '')),
        h('div', { class: 'stats' }, stat(String(st.streak || 0) + '일', '연속 연습'), stat(String(st.chars), '쓴 글자'), stat(String(st.hist.filter(x => x.s >= T.PASS).length), '최근 통과'), stat(String(st.coins), '잉크방울'))),
      h('section', { class: 'card' }, h('h2', {}, '오늘의 세 가지 크기'), h('p', { class: 'muted' }, d.bonus ? '오늘 세 크기를 모두 통과했습니다. 보너스를 받았습니다.' : '큰 글씨, 중간 글씨, 작은 글씨를 하루에 모두 통과하면 경험치 50과 잉크방울 30개를 더 받습니다.'),
        h('div', { class: 'stats three' }, Object.entries(T.SIZES).map(([k, v]) => h('div', { class: 'stat' + (d[k] ? ' done' : '') }, h('b', {}, d[k] ? '통과' : '아직'), h('span', {}, v.name), h('small', {}, st.best[k] ? `최고 ${st.best[k].s}점${st.best[k].cpm ? ' · ' + st.best[k].cpm + '글자/분' : ''}` : '기록 없음'))))),
      h('section', { class: 'card' }, h('h2', {}, '최근 점수'),
        recent.length ? h('div', { class: 'chart', role: 'img', 'aria-label': '최근 연습 점수 막대 그래프. 가로선은 통과 기준 85점' }, h('i', { class: 'passline' }), recent.map(x => h('span', { class: x.s >= T.PASS ? 'ok' : '', style: `height:${Math.max(3, x.s)}%`, title: `${x.s}점` }))) : h('p', { class: 'muted' }, '아직 기록이 없습니다. 연습 탭에서 첫 줄을 써 보세요.'),
        h('ul', { class: 'hist' }, st.hist.slice(0, 12).map(x => h('li', {}, h('b', { class: x.s >= T.PASS ? 'ok' : '' }, x.s + '점'), h('span', {}, `${T.SIZES[x.sz].name} · ${x.m === 'paper' ? '종이' : x.m === 'blank' ? '빈 틀' : '따라 쓰기'} · ${x.n}자${x.cpm ? ' · ' + x.cpm + '글자/분' : ''}`), h('time', {}, new Date(x.ts).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })))))));
  }

  // ---------- 바른 자세 ----------
  const GRIP_SVG = '<svg viewBox="0 0 320 170" role="img" aria-label="연필을 종이와 약 60도로 기울이고 심에서 2.5~3cm 위를 잡는 그림"><line x1="20" y1="140" x2="300" y2="140" stroke="currentColor" stroke-width="2"/><g transform="translate(110 140) rotate(-60)"><rect x="18" y="-7" width="170" height="14" rx="3" fill="#f4c531" stroke="currentColor"/><polygon points="0,0 18,-7 18,7" fill="#e9d2a8" stroke="currentColor"/><rect x="44" y="-9" width="26" height="18" rx="6" fill="none" stroke="#d2382c" stroke-width="2.5" stroke-dasharray="4 3"/></g><path d="M150 140 A40 40 0 0 0 130 105" fill="none" stroke="currentColor"/><text x="156" y="124" font-size="14" fill="currentColor">약 60°</text><text x="176" y="78" font-size="13" fill="#d2382c">심에서 2.5~3cm 위를 잡습니다</text><text x="22" y="160" font-size="12" fill="currentColor">종이</text></svg>';
  function viewPosture(root) {
    const fig = h('div', { class: 'figure' }); fig.innerHTML = GRIP_SVG;
    const step = (t, d) => h('li', {}, h('b', {}, t), ' ', d);
    // 배움터에서는 학생 사진을 기기 밖으로 보내지 않는다. AI 평가 없이 스스로 살피는 점검표를 둔다
    const aiBox = h('section', { class: 'card' }, h('h2', {}, '스스로 살펴보기'), h('p', { class: 'muted' }, '짝과 서로의 손을 보며 하나씩 확인해 보세요.'),
      h('ul', { class: 'plain' }, ['엄지와 검지가 서로 겹치지 않고 마주 보고 있나요?', '검지가 꺾여 하얗게 될 만큼 세게 누르고 있지 않습니까?', '연필이 손등 쪽(엄지와 검지 사이)에 기대어 있나요?', '손날과 새끼손가락이 종이에 편하게 닿아 있나요?', '쓰고 있는 글자가 손에 가려지지 않고 보이나요?'].map(t => h('li', {}, t))));
    root.append(
      h('section', { class: 'card' }, h('h2', {}, '바르게 펜 잡기'), fig,
        h('ol', { class: 'plain steps' },
          step('세 손가락으로 잡습니다.', '엄지와 검지로 연필을 가볍게 집고, 중지 첫 마디 옆면으로 아래를 받칩니다.'),
          step('심에서 2.5~3cm 위를 잡습니다.', '너무 아래를 잡으면 글자가 손에 가려지고, 너무 위를 잡으면 선이 흔들립니다.'),
          step('엄지와 검지가 겹치지 않게 합니다.', '두 손가락 끝이 서로 마주 보고, 검지가 엄지보다 조금 앞에 옵니다.'),
          step('연필을 약 60도로 기울입니다.', '연필 몸통은 엄지와 검지 사이, 손등 쪽에 편하게 기댑니다.'),
          step('힘을 뺍니다.', '손바닥 안에 달걀 하나를 쥔 듯 둥글게. 검지 끝이 하얗게 되면 너무 세게 누르는 것입니다.'),
          step('손날을 바닥에 붙입니다.', '새끼손가락과 손날이 종이에 닿아 손을 받쳐 주면 선이 떨리지 않습니다.'))),
      h('section', { class: 'card' }, h('h2', {}, '앉는 자세와 종이 놓기'),
        h('ul', { class: 'plain' }, h('li', {}, '허리를 펴고 엉덩이를 의자 깊숙이 넣어 앉습니다. 두 발은 바닥에 나란히 둡니다.'), h('li', {}, '눈과 종이는 30cm쯤 떨어지게, 고개를 너무 숙이지 않습니다.'), h('li', {}, '종이는 몸 가운데에서 쓰는 손 쪽으로 조금 옮겨 놓고, 반대 손으로 가볍게 누릅니다.'), h('li', {}, '오른손잡이는 종이 왼쪽 위를, 왼손잡이는 오른쪽 위를 살짝 올려 기울이면 손목이 편합니다.'), h('li', {}, '태블릿에 쓸 때도 같습니다. 화면을 눕히고 손날을 화면에 붙인 채 ‘펜만 인식’을 켜 보세요.'))),
      aiBox);
  }

  // ---------- 획순 ----------
  const ORDER_SETS = [['자음', 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'], ['모음', 'ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ'], ['쉬운 글자', '가나다라마바사아자차카타파하'], ['받침 글자', '강산달밤봄숲집책꽃눈물별'], ['직접 넣기', '']];
  function viewOrder(root) {
    const st = S.state; if (!st.order) st.order = { set: 0, i: 0, mode: 'guide', text: '', done: 0 };
    const o = st.order, pad = new InkPad(), ink = cssVar('--ink'), pine = cssVar('--accent') || '#2f4a3e';
    let chars = [], ref = [], k = 0, miss = 0, size = 300, anim = 0, flash = null, busy = false;
    const msg = h('p', { class: 'omsg', role: 'status' }), chips = h('div', { class: 'ochips' }), count = h('span', { class: 'muted' });
    const custom = h('input', { type: 'text', maxlength: '20', placeholder: '연습할 글자 (이름 등)', 'aria-label': '연습할 글자' }); custom.value = o.text || '';
    const P = p => [p[0] * size, p[1] * size];
    const path = (c, s, upto) => { c.beginPath(); let left = upto == null ? 1e9 : upto; c.moveTo(...P(s[0])); for (let i = 1; i < s.length && left > 0; i++) { const d = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]), t = Math.min(1, left / Math.max(d, 1e-6)); c.lineTo(...P([s[i - 1][0] + (s[i][0] - s[i - 1][0]) * t, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * t])); left -= d; } c.stroke(); };
    const badge = (c, s, n, on) => { const [x, y] = P(s[0]), r = Math.max(11, size * 0.034); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = on ? '#8a3b2e' : '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = on ? '#8a3b2e' : '#9a958a'; c.stroke(); c.fillStyle = on ? '#fff' : '#6f6a60'; c.font = `600 ${Math.round(r * 1.15)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), x, y + 1); };
    const arrow = (c, s) => { // 지금 그을 획의 끝에 화살촉
      const b = s[s.length - 1]; let a = s[s.length - 2]; for (let i = s.length - 2; i >= 0; i--) if (Math.hypot(b[0] - s[i][0], b[1] - s[i][1]) > 0.04) { a = s[i]; break; }
      const [bx, by] = P(b), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = size * 0.045;
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - L * Math.cos(ang - 0.5), by - L * Math.sin(ang - 0.5)); c.lineTo(bx - L * Math.cos(ang + 0.5), by - L * Math.sin(ang + 0.5)); c.closePath(); c.fillStyle = '#8a3b2e'; c.fill();
    };
    /** 바탕: 칸, 흐린 본보기, 번호. demo 가 있으면 그 획을 그 길이만큼만 진하게 (획순 보기) */
    const draw = demo => {
      const c = pad.bgCtx(), paper = T.PAPERS[0]; c.fillStyle = paper.bg; c.fillRect(0, 0, size, size); gridCell(c, 0, 0, size, paper, false);
      c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = size * 0.06;
      c.strokeStyle = 'rgba(31,29,26,.13)'; ref.forEach(s => path(c, s));
      if (demo) { c.strokeStyle = ink; ref.forEach((s, i) => { if (i < demo.i) path(c, s); else if (i === demo.i) path(c, s, demo.len); }); ref.forEach((s, i) => { if (i <= demo.i) badge(c, s, i + 1, i === demo.i); }); return; }
      const hint = o.mode === 'guide' || flash != null;
      if (hint && k < ref.length) { c.strokeStyle = 'rgba(138,59,46,.38)'; path(c, ref[k]); arrow(c, ref[k]); }
      if (o.mode === 'guide') ref.forEach((s, i) => { if (i > k) badge(c, s, i + 1, false); });
      if (hint && k < ref.length) badge(c, ref[k], k + 1, true);
    };
    const say = (t, bad) => { msg.textContent = t; msg.className = 'omsg' + (bad ? ' bad' : ''); };
    const ask = () => say(k < ref.length ? (o.mode === 'guide' ? `${k + 1}번 획을 빨간 점에서 시작해 화살표 쪽으로 그어 보세요.` : `${k + 1}번째 획을 그어 보세요. (모두 ${ref.length}획)`) : '');
    const load = () => {
      cancelAnimationFrame(anim); busy = false; flash = null;
      const ch = chars[o.i]; ref = T.orderStrokes(ch) || []; k = 0; miss = 0; pad.clear(); pad.locked = false; draw(); ask();
      count.textContent = chars.length ? `${o.i + 1} / ${chars.length} · ${ref.length}획` : '';
      chips.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('on', i === o.i); if (i === o.i && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    };
    const setChars = () => {
      const src = ORDER_SETS[o.set][1] || o.text || '';
      chars = [...src].filter(c => T.orderStrokes(c) && T.orderStrokes(c).length); if (!chars.length) chars = [...'가나다'];
      if (o.i >= chars.length) o.i = 0;
      chips.replaceChildren(...chars.map((c, i) => h('button', { type: 'button', onclick: () => { o.i = i; S.save(); load(); } }, c)));
      custom.hidden = !!ORDER_SETS[o.set][1]; load();
    };
    const go = d => { o.i = (o.i + d + chars.length) % chars.length; S.save(); load(); };
    const play = () => {
      if (busy) return; busy = true; pad.locked = true; pad.clear(); k = 0; say('획순을 잘 보세요.');
      const lens = ref.map(s => { let l = 0; for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return l; });
      let i = 0, t0 = performance.now();
      const step = now => {
        if (!document.body.contains(pad.el)) return;
        const dur = 450 + lens[i] * 700, t = (now - t0) / dur;
        draw({ i, len: lens[i] * Math.min(1, t) });
        if (t >= 1.35) { i++; t0 = now; if (i >= ref.length) { setTimeout(() => { if (document.body.contains(pad.el)) { busy = false; pad.locked = false; draw(); ask(); } }, 500); return; } }
        anim = requestAnimationFrame(step);
      };
      anim = requestAnimationFrame(step);
    };
    pad.onStroke = stroke => {
      if (busy || k >= ref.length) return;
      const u = stroke.pts.map(p => [p[0] / size, p[1] / size]); let r = T.matchStroke(u, ref[k]), early = -1;
      // 뒤에 쓸 획에 훨씬 더 잘 맞으면 순서를 건너뛴 것이다 (ㅂ의 오른쪽 세로와 ㅏ의 세로처럼 가까운 획)
      if (r === 'ok') { const dk = T.matchStroke.d; for (let j = k + 1; j < ref.length; j++) if (T.matchStroke(u, ref[j]) === 'ok' && T.matchStroke.d < dk * 0.6) { early = j; r = ''; break; } }
      if (r === 'ok') {
        stroke.hex = pine; k++; flash = null; pad.redraw();
        if (k < ref.length) { draw(); ask(); return; }
        // 한 글자 끝
        pad.locked = true; busy = true; o.done = (o.done || 0) + 1; st.xp = (st.xp || 0) + (miss ? 1 : 3); S.save(); renderTop(); draw();
        say(miss ? '끝까지 썼습니다. 한 번 더 쓰면 더 잘할 수 있습니다.' : '획순이 모두 맞았습니다. 참 잘했습니다!');
        setTimeout(() => { if (!document.body.contains(pad.el)) return; if (miss) load(); else go(1); }, miss ? 1400 : 1100);
        return;
      }
      // 틀린 획은 지우고 까닭을 알려 준다
      pad.strokes = pad.strokes.filter(x => x !== stroke); pad.past = []; pad.future = []; pad.redraw(); miss++;
      let why = '본보기 선 위에 그어 보세요.';
      if (r === 'rev') why = '방향이 반대입니다. 빨간 점에서 시작해 보세요.';
      else if (early >= 0) why = `순서가 다릅니다. 지금은 ${k + 1}번 획 차례입니다.`;
      else { for (let j = 0; j < ref.length; j++) if (j !== k && T.matchStroke(u, ref[j])) { why = j > k ? `순서가 다릅니다. 지금은 ${k + 1}번 획 차례입니다.` : '그 획은 이미 썼습니다.'; break; } }
      flash = k; draw(); say(why + ` (${k + 1}번 획)`, true);
    };
    const fitSize = () => { const box = wrap.getBoundingClientRect(); const n = Math.floor(Math.max(200, Math.min(box.width - 8, box.height - 8, 560))); if (n !== size || !pad.w) { size = n; pad.cell = size * 0.55; pad.resize(size, size); load(); } };
    const wrap = h('div', { class: 'opad' }, pad.el);
    const setSel = h('select', { 'aria-label': '연습할 묶음', onchange: e => { o.set = +e.target.value; o.i = 0; S.save(); setChars(); } }, ORDER_SETS.map(([n], i) => { const op = h('option', { value: String(i) }, n); if (i === o.set) op.selected = true; return op; }));
    custom.addEventListener('input', () => { o.text = custom.value; o.i = 0; S.save(); setChars(); });
    const modeSeg = seg([['guide', '번호 보고 쓰기'], ['solo', '혼자 쓰기']], o.mode, v => { o.mode = v; S.save(); [...modeSeg.children].forEach((x, i) => { const on = ['guide', 'solo'][i] === v; x.className = on ? 'on' : ''; x.setAttribute('aria-pressed', String(on)); }); load(); }, '연습 방법');
    root.append(h('section', { class: 'order' },
      h('div', { class: 'controls' }, setSel, custom,
        modeSeg, count),
      chips, wrap, msg,
      h('div', { class: 'pfoot' }, h('div', { class: 'tools' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => go(-1) }, '이전 글자'),
        h('button', { class: 'btn', type: 'button', onclick: play }, '획순 보기'),
        h('button', { class: 'btn ghost', type: 'button', onclick: load }, '처음부터'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => go(1) }, '다음 글자')))));
    setChars();
    const ro = new ResizeObserver(() => { if (document.body.contains(wrap)) fitSize(); else ro.disconnect(); }); ro.observe(wrap);
    requestAnimationFrame(fitSize);
  }

  // ---------- 길잡이 ----------
  const VIEWS = { practice: viewPractice, order: viewOrder, myfont: viewMyFont, paper: viewPaper, posture: viewPosture, shop: viewShop, record: viewRecord };
  function route() {
    const name = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'practice', root = $('#view');
    ROOT.querySelectorAll('nav.tabs a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + name));
    root.replaceChildren(); root.className = 'view v-' + name; root.scrollTop = 0; VIEWS[name](root); renderTop();
  }
  const onHash = () => route();
  /** 방을 연다. opts.read 는 눈길 읽기에서 넘겨받은 글 { title, sentences } */
  T.mount = function (root, opts) {
    ROOT = root; S.load();
    // 눈길 읽기에서 읽은 글은 「읽은 글」 글감으로 들어온다. 이 방을 다시 열면 사라진다
    const read = opts && opts.read; delete T.SETS.read;
    if (read) { T.SETS.read = { name: '읽은 글', items: read.sentences }; S.state.set = 'read'; S.state.idx = 0; S.state.size = 'M'; S.save(); }
    else if (S.state.set === 'read') S.state.set = T.SIZES[S.state.size].set;
    const text = !!read;
    if (text) { if (location.hash && location.hash !== '#practice') history.replaceState(null, '', location.pathname + location.search); }
    window.addEventListener('hashchange', onHash);
    document.documentElement.classList.add('tb-open'); // 쓰는 동안 바탕이 밀리거나 당겨서 새로 고쳐지지 않게
    route();
    if (text) T.toast(`「${read.title || '읽은 글'}」을 따라 써 보세요.`); else if (!S.state.nick) askNick(false);
    return () => { window.removeEventListener('hashchange', onHash); document.documentElement.classList.remove('tb-open'); S.flush(); ROOT = document; };
  };
})();
