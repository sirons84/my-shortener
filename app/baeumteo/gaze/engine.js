// 외솔 배움터 — 눈길 읽기의 진행 (준비 → 얼굴 맞추기 → 보정 → 읽기 → 문제 → 결과)
//
// Gaze.js 가 그려 둔 뼈대(#gz-…)를 받아 화면을 바꿔 가며 움직인다. 초당 수십 번
// 들어오는 카메라 프레임마다 리액트 상태를 바꾸면 읽기 화면이 다시 그려져 줄 위치가
// 흔들리므로, 이 방만은 DOM 을 직접 만진다. 계산 규칙은 lib/baeumteo/gaze.js 에 있다.
//
// 기록은 이 기기의 localStorage 에만 남는다. 서버로 보내는 것은 없다.

import { ST, ST_NAME, extract, fitGaze, OneEuro, analyze } from '../../../lib/baeumteo/gaze';

// 얼굴 인식 엔진과 모델은 public/baeumteo/gaze 에 함께 싣는다(학교망에서 외부 CDN 이 막혀도 돌게).
const WASM_DIR = '/baeumteo/gaze/wasm';
const MODEL = '/baeumteo/gaze/face_landmarker.task';

const LS_SETUP = 'eyeread.setup';
const LS_LAST = 'eyeread.last';
const LS_HIST = 'eyeread.history'; // 회차별 요약(누적)
const NQ = 3;

/** root 안의 뼈대에 붙어 움직이기 시작한다. 돌려주는 함수를 부르면 카메라를 끄고 물러난다. */
export function mount(root, { passages = [], nick = '', handoffKey = '' } = {}) {
  const $ = (id) => root.querySelector('#gz-' + id);
  const SIM = new URLSearchParams(location.search).has('sim');
  const listeners = [];

  // 카메라 권한은 문서를 받을 때 정해진다. 배움터의 다른 방에서 링크로 넘어오면 카메라가
  // 막힌 문서 그대로이므로, 이 주소로 한 번 새로 받아 온다.
  const policy = document.permissionsPolicy || document.featurePolicy;
  if (!SIM && policy && !policy.allowsFeature('camera')) {
    let tried = false;
    try { tried = sessionStorage.getItem('gz.reload') === '1'; sessionStorage.setItem('gz.reload', '1'); } catch { tried = true; }
    if (!tried) { location.reload(); return () => {}; }
  } else {
    try { sessionStorage.removeItem('gz.reload'); } catch { /* 무시 */ }
  }
  const on = (target, ev, fn) => { target.addEventListener(ev, fn); listeners.push([target, ev, fn]); };

  // ───────────────────────── 화면 전환 ─────────────────────────
  function show(name) {
    root.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'gz-s-' + name));
    root.scrollIntoView({ block: 'start' });
  }
  function loading(msg) {
    $('loading').hidden = !msg;
    if (msg) $('loading-msg').textContent = msg;
  }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* 저장 공간 없음 */ } }
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ───────────────────────── 준비 화면 ─────────────────────────
  let fontSize = 24;
  function initSetup() {
    const s = load(LS_SETUP) || {};
    const first = passages[0] || {};
    // 적어 둔 이름이 없으면 배움터의 다른 방에서 쓰는 별명을 넣어 둔다
    $('reader').value = s.reader || nick || '';
    $('title').value = s.title ?? first.title ?? '';
    $('body').value = s.body ?? first.body ?? '';
    $('showdot').checked = !!s.showdot;
    setFont(s.fs || 24);
    $('fontsize').addEventListener('click', (e) => { if (e.target.dataset.v) setFont(+e.target.dataset.v); });
    buildQuizEditor();
    fillQuizEditor(s.quiz ?? (s.body === undefined ? first.quiz || [] : []));
    // 배움터가 마련해 둔 글을 고르면 제목·본문·문제가 한꺼번에 채워진다
    const sel = $('passage');
    sel.replaceChildren(new Option('직접 넣기 / 고쳐 쓰기', ''), ...passages.map((p, i) => new Option(p.title, String(i))));
    if (s.body === undefined && passages.length) sel.value = '0';
    sel.onchange = () => {
      const p = passages[+sel.value];
      if (sel.value === '' || !p) return;
      $('title').value = p.title; $('body').value = p.body; fillQuizEditor(p.quiz || []);
    };
    refreshHist();
    $('btn-hist').onclick = exportHistory;
    $('btn-last').hidden = !load(LS_LAST);
    $('btn-last').onclick = () => { const d = load(LS_LAST); if (d) showResult(d); };
    $('btn-start').onclick = start;
    if (SIM) {
      $('btn-start').textContent = '체험 시작 (손가락·마우스가 시선 역할)';
      $('simlink').textContent = '카메라로 실제 추적하기';
      $('simlink').href = location.pathname;
    }
    root.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { stopCamera(); show(b.dataset.go); }));
  }
  function setFont(v) {
    fontSize = v;
    $('fontsize').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === v));
  }
  function buildQuizEditor() {
    const mk = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
    $('quiz-edit').replaceChildren(...Array.from({ length: NQ }, (_, i) => {
      const choices = mk('div', { className: 'choices' }, ...[0, 1, 2, 3].map((j) => mk('label', { className: 'choice' },
        mk('input', { type: 'radio', name: `q${i}-ans`, value: j, title: '정답' }),
        mk('input', { type: 'text', id: `gz-q${i}-c${j}`, placeholder: `보기 ${j + 1}`, autocomplete: 'off' }))));
      return mk('div', { className: 'qcard' },
        mk('div', { className: 'qhead' }, mk('b', {}, String(i + 1)), mk('input', { type: 'text', id: `gz-q${i}-text`, placeholder: '문제', autocomplete: 'off' })),
        choices,
        mk('div', { className: 'qfoot' }, mk('span', {}, '정답인 보기 앞의 동그라미를 누르세요. 보기를 모두 비우면 서술형이 됩니다.'),
          mk('label', {}, '근거 문단 번호 ', mk('input', { type: 'number', id: `gz-q${i}-para`, min: 1, inputMode: 'numeric' }))));
    }));
  }
  function fillQuizEditor(list) {
    for (let i = 0; i < NQ; i++) {
      const q = list[i] || {};
      $(`q${i}-text`).value = q.q || '';
      for (let j = 0; j < 4; j++) $(`q${i}-c${j}`).value = q.c?.[j] || '';
      root.querySelectorAll(`input[name=q${i}-ans]`).forEach((r) => (r.checked = q.a === +r.value));
      $(`q${i}-para`).value = q.para || '';
    }
  }
  function readQuizEditor() {
    const out = [];
    for (let i = 0; i < NQ; i++) {
      const q = $(`q${i}-text`).value.trim();
      if (!q) continue;
      const raw = [0, 1, 2, 3].map((j) => $(`q${i}-c${j}`).value.trim());
      const picked = root.querySelector(`input[name=q${i}-ans]:checked`);
      // 빈 보기를 걷어 내면서 정답 번호를 다시 맞춘다
      const keep = raw.map((c, j) => (c ? j : -1)).filter((j) => j >= 0);
      const a = picked ? keep.indexOf(+picked.value) : -1;
      const para = parseInt($(`q${i}-para`).value, 10);
      out.push({ q, c: keep.map((j) => raw[j]), a, para: para > 0 ? para : null });
    }
    return out;
  }
  function readSetup() {
    const paras = $('body').value.split(/\n\s*\n|\r\n\s*\r\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const setup = { reader: $('reader').value.trim(), title: $('title').value.trim(), body: $('body').value,
      showdot: $('showdot').checked, fs: fontSize, quiz: readQuizEditor() };
    store(LS_SETUP, setup);
    return { ...setup, paras };
  }

  let setup = null;
  function showNote(msg) {
    let el = $('setup-note');
    if (!el) { el = document.createElement('p'); el.id = 'gz-setup-note'; el.className = 'status bad'; $('btn-start').parentElement.before(el); }
    el.textContent = msg; el.hidden = !msg;
  }
  async function start() {
    setup = readSetup();
    if (!setup.paras.length) { $('body').focus(); return; }
    const bad = setup.quiz.findIndex((q) => q.c.length && q.a < 0);
    if (bad >= 0) { showNote(`${bad + 1}번 문제의 정답 보기를 골라 주세요.`); return; }
    showNote('');
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* 전체 화면 거부는 무시 */ }
    if (SIM) { startReading(null); return; }
    show('camera');
    setCamStatus('카메라를 준비하는 중…');
    $('btn-calib').disabled = true;
    try {
      loading('얼굴 인식 모델을 불러오는 중…');
      await Promise.all([initCamera(), initModel()]);
      loading(null);
      onFrame = cameraCheckFrame;
      runLoop();
    } catch (err) {
      loading(null);
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      setCamStatus(denied ? '카메라 권한이 없습니다. 주소창의 자물쇠 → 권한에서 카메라를 허용한 뒤 다시 시도하세요.'
        : '카메라 또는 모델을 시작하지 못했습니다: ' + (err?.message || err), 'bad');
    }
  }

  // ───────────────────────── 카메라 · 얼굴 인식 ─────────────────────────
  const video = $('video');
  let stream = null, landmarker = null, looping = false, onFrame = null, lastVideoTime = -1;

  async function initCamera() {
    if (stream) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 카메라를 쓸 수 없습니다(https 주소로 열어야 합니다).');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    video.srcObject = stream;
    await video.play();
  }
  function stopCamera() {
    looping = false; onFrame = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null; video.srcObject = null;
  }
  async function initModel() {
    if (landmarker) return;
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
    const make = (delegate) => FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO', numFaces: 1,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    });
    try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }
  }
  function runLoop() {
    if (looping) return;
    looping = true;
    const tick = () => {
      if (!looping) return;
      if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        let res = null;
        try { res = landmarker.detectForVideo(video, performance.now()); } catch { /* 한 프레임 건너뜀 */ }
        onFrame?.(res ? extract(res, video.videoWidth, video.videoHeight) : null);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function setCamStatus(msg, cls = '') { const el = $('cam-status'); el.textContent = msg; el.className = 'status ' + cls; }
  let camOkSince = 0;
  function cameraCheckFrame(s) {
    let msg, ok = false;
    if (!s) msg = '얼굴이 보이지 않습니다. 카메라를 바라보세요.';
    else if (s.eyeSpan < 0.09) msg = '조금 더 가까이 오세요.';
    else if (s.eyeSpan > 0.30) msg = '조금 뒤로 물러나세요.';
    else if (Math.abs(s.cx - 0.5) > 0.22 || Math.abs(s.cy - 0.5) > 0.25) msg = '얼굴을 화면 가운데로 옮겨 주세요.';
    else { msg = '좋습니다. 이 자세를 유지하세요.'; ok = true; }
    setCamStatus(msg, ok ? 'ok' : 'bad');
    if (!ok) camOkSince = 0; else if (!camOkSince) camOkSince = performance.now();
    $('btn-calib').disabled = !(ok && performance.now() - camOkSince > 600);
  }
  $('btn-calib').onclick = () => calibrate();
  $('btn-recalib').onclick = () => calibrate();

  // ───────────────────────── 보정(특징 → 화면 좌표 회귀) ─────────────────────────
  const CAL_POINTS = [[.5, .5], [.08, .1], [.92, .1], [.92, .9], [.08, .9], [.5, .1], [.92, .5], [.5, .9], [.08, .5],
    [.3, .3], [.7, .7], [.7, .3], [.3, .7]];
  const VAL_POINTS = [[.25, .2], [.75, .45], [.3, .75], [.7, .85]];
  let gazeModel = null, calibInfo = null, calibRun = 0;

  async function calibrate() {
    const run = ++calibRun;
    show('calib');
    const dot = $('calib-dot'), msg = $('calib-msg');
    $('calib-done').hidden = true;
    dot.style.display = 'block';
    const place = (p) => { dot.style.left = p[0] * 100 + '%'; dot.style.top = p[1] * 100 + '%'; };
    const collect = (ms) => new Promise((resolve) => {
      const out = [];
      onFrame = (s) => { if (s && !s.blink) out.push(s.f); };
      setTimeout(() => { onFrame = null; resolve(out); }, ms);
    });
    const pulse = () => { dot.classList.remove('shrink'); void dot.offsetWidth; dot.classList.add('shrink'); };
    const alive = () => run === calibRun && $('s-calib').classList.contains('active');

    msg.textContent = '노란 점이 움직입니다. 머리는 그대로 두고 눈으로만 점 가운데를 따라보세요.';
    place(CAL_POINTS[0]);
    await sleep(2600);
    const F = [], Y = [], G = [];
    for (let i = 0; i < CAL_POINTS.length; i++) {
      if (!alive()) return;
      place(CAL_POINTS[i]); pulse();
      await sleep(750);
      msg.textContent = '';
      for (const f of await collect(1000)) { F.push(f); Y.push(CAL_POINTS[i]); G.push(i); }
    }
    // 머리를 움직여도 같은 곳을 본다는 것을 배우는 단계
    if (!alive()) return;
    place([.5, .5]); dot.classList.remove('shrink');
    msg.textContent = '이번에는 점을 계속 보면서, 고개를 천천히 작게 끄덕이고 좌우로 돌려 보세요.';
    await sleep(1200);
    for (let k = 0; k < 4; k++) for (const f of await collect(1500)) { F.push(f); Y.push([.5, .5]); G.push(100 + k); }
    if (!alive()) return;

    if (F.length < 120) {
      dot.style.display = 'none'; msg.textContent = '';
      showCalibDone(null);
      return;
    }
    gazeModel = fitGaze(F, Y, G);

    msg.textContent = '마지막으로 정확도를 확인합니다. 다시 눈으로만 점을 보세요.';
    let ex = 0, ey = 0, cnt = 0;
    for (const p of VAL_POINTS) {
      if (!alive()) return;
      place(p); pulse();
      await sleep(800);
      const fs = await collect(900);
      if (!fs.length) continue;
      const preds = fs.map((f) => gazeModel.predict(f));
      const med = (k) => preds.map((q) => q[k]).sort((a, b) => a - b)[preds.length >> 1];
      ex += Math.abs(med(0) - p[0]) * innerWidth; ey += Math.abs(med(1) - p[1]) * innerHeight; cnt++;
    }
    dot.style.display = 'none'; msg.textContent = '';
    showCalibDone(cnt ? { ex: ex / cnt, ey: ey / cnt } : null);
  }
  function showCalibDone(err) {
    const lineH = setup.fs * 2.1;
    $('calib-done').hidden = false;
    $('btn-read').disabled = !gazeModel;
    if (!err) {
      $('calib-score').textContent = '보정에 필요한 만큼 눈을 찾지 못했습니다.';
      $('calib-note').textContent = '얼굴 쪽을 밝게 하고, 안경에 빛이 비치지 않게 한 뒤 다시 보정하세요.';
      calibInfo = null; return;
    }
    const lines = err.ey / lineH;
    calibInfo = { errX: Math.round(err.ex), errY: Math.round(err.ey), errLines: +lines.toFixed(1), lambda: gazeModel.lambda };
    $('calib-score').textContent = `위아래 오차 약 ${lines.toFixed(1)}줄 · 좌우 오차 약 ${Math.round(err.ex / innerWidth * 100)}%`;
    $('calib-note').textContent = lines <= 1.5 ? '양호합니다. 줄 단위까지 어느 정도 구분됩니다.'
      : lines <= 3 ? '문단 단위로는 구분됩니다. 더 정확하게 하려면 다시 보정하세요.'
      : '오차가 큽니다. 조명과 거리를 확인하고 다시 보정하는 것을 권합니다.';
  }
  $('btn-read').onclick = () => startReading(gazeModel);

  // ───────────────────────── 글 렌더링 · 줄 계산 ─────────────────────────
  function renderArticle(el, title, paras, fs) {
    el.style.setProperty('--fs', fs + 'px');
    el.textContent = '';
    if (title) { const h = document.createElement('h1'); h.textContent = title; el.append(h); }
    const words = []; // {el, p}
    paras.forEach((text, p) => {
      const pe = document.createElement('p');
      text.split(' ').forEach((w, i) => {
        if (i) pe.append(' ');
        const s = document.createElement('span');
        s.className = 'w'; s.textContent = w;
        pe.append(s);
        words.push({ el: s, p, text: w });
      });
      el.append(pe);
    });
    return words;
  }
  function layoutLines(el, words) { // 낱말을 화면에 놓인 줄 단위로 묶는다(글 요소 기준 좌표)
    const base = el.getBoundingClientRect();
    const lines = [];
    let cur = null;
    words.forEach((w, i) => {
      const r = w.el.getBoundingClientRect();
      const top = r.top - base.top, bottom = r.bottom - base.top, l = r.left - base.left, rr = r.right - base.left;
      if (!cur || cur.p !== w.p || Math.abs(top - cur.top) > (bottom - top) * 0.5) {
        cur = { p: w.p, top, bottom, left: l, right: rr, words: [] };
        lines.push(cur);
      }
      cur.right = Math.max(cur.right, rr);
      cur.words.push({ i, l, r: rr });
    });
    return lines;
  }

  // ───────────────────────── 읽기 · 기록 ─────────────────────────
  let session = null, rd = null, wakeLock = null;

  async function startReading(model) {
    show('read');
    const art = $('article');
    const words = renderArticle(art, setup.title, setup.paras, setup.fs);
    $('s-read').scrollTop = 0;
    await sleep(60);
    rd = {
      model, words, lines: layoutLines(art, words), t0: performance.now(), lastT: 0,
      fx: new OneEuro(), fy: new OneEuro(), lostSince: 0, lastWi: -1, pointer: null,
    };
    session = {
      v: 1, sim: !model, reader: setup.reader, title: setup.title, paras: setup.paras, fs: setup.fs,
      startedAt: new Date().toISOString(), calib: calibInfo, duration: 0,
      wordsPerLine: Math.max(1, Math.round(words.length / rd.lines.length)),
      samples: [], // [t_ms, 낱말 번호(-1 없음), 상태]
    };
    $('gaze-dot').hidden = !(setup.showdot || !model);
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* 화면 꺼짐 방지 미지원 */ }
    if (model) onFrame = readFrame;
    else rd.simTimer = setInterval(() => recordGaze(rd.pointer), 33);
  }
  on(window, 'resize', () => { if (rd) rd.lines = layoutLines($('article'), rd.words); });
  on(document, 'visibilitychange', async () => {
    if (rd && document.visibilityState === 'visible') { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* 무시 */ } }
  });
  $('s-read').addEventListener('pointermove', (e) => { if (rd) rd.pointer = [e.clientX, e.clientY]; });
  $('s-read').addEventListener('pointerdown', (e) => { if (rd) rd.pointer = [e.clientX, e.clientY]; });

  function readFrame(s) {
    if (!rd) return;
    if (!s) return recordGaze(null);
    if (s.blink) return;                       // 눈 깜빡임은 건너뛴다
    const p = rd.model.predict(s.f);
    recordGaze([p[0] * innerWidth, p[1] * innerHeight]);
  }
  function recordGaze(raw) {
    const t = performance.now() - rd.t0;
    const dt = Math.max(0.005, Math.min(0.2, (t - rd.lastT) / 1000));
    rd.lastT = t;
    let state = ST.LOST, wi = -1;
    const dot = $('gaze-dot');
    if (!raw) {
      rd.fx.reset(); rd.fy.reset();
      if (!rd.lostSince) rd.lostSince = t;
    } else {
      rd.lostSince = 0;
      const x = rd.model ? rd.fx.step(raw[0], dt) : raw[0];
      const y = rd.model ? rd.fy.step(raw[1], dt) : raw[1];
      if (!dot.hidden) { dot.style.left = x + 'px'; dot.style.top = y + 'px'; }
      const mx = innerWidth * 0.12, my = innerHeight * 0.12;
      if (x < -mx || x > innerWidth + mx || y < -my || y > innerHeight + my) state = ST.AWAY;
      else { wi = wordAt(x, y); state = wi >= 0 ? ST.TEXT : ST.OFF; }
    }
    session.samples.push([Math.round(t), wi, state]);
    $('track-led').classList.toggle('on', state !== ST.LOST);
    const lost = rd.model && rd.lostSince && t - rd.lostSince > 3000;
    $('toast').hidden = !lost;
    if (lost) $('toast').textContent = '얼굴이 카메라에 보이도록 앉아 주세요';
  }
  function wordAt(x, y) {
    const base = $('article').getBoundingClientRect();
    const ax = x - base.left, ay = y - base.top;
    let best = null, bd = Infinity;
    for (const ln of rd.lines) {
      const d = ay < ln.top ? ln.top - ay : ay > ln.bottom ? ay - ln.bottom : 0;
      if (d < bd) { bd = d; best = ln; }
    }
    if (!best) return -1;
    const h = best.bottom - best.top;
    if (bd > h * 1.2 || ax < -base.width * 0.15 || ax > base.width * 1.15) return -1;
    let w = best.words[0], wd = Infinity;
    for (const c of best.words) {
      const d = ax < c.l ? c.l - ax : ax > c.r ? ax - c.r : 0;
      if (d < wd) { wd = d; w = c; }
    }
    return w.i;
  }
  $('btn-finish').onclick = () => {
    if (!rd) return;
    session.duration = Math.round(performance.now() - rd.t0);
    clearInterval(rd.simTimer);
    rd = null;
    stopCamera();
    try { wakeLock?.release(); } catch { /* 무시 */ }
    if (setup.quiz.length) startQuiz(); else finishSession();
  };

  // ───────────────────────── 내용 확인 문제 ─────────────────────────
  let quizT0 = 0, quizAns = [];
  function startQuiz() {
    quizAns = setup.quiz.map(() => null);
    $('quiz-body').replaceChildren(...setup.quiz.map((q, i) => {
      const box = document.createElement('div'); box.className = 'q';
      const p = document.createElement('p'); p.textContent = `${i + 1}. ${q.q}`;
      box.append(p);
      if (q.c.length) {
        q.c.forEach((c, j) => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'opt'; b.textContent = `${'①②③④'[j]} ${c}`;
          b.onclick = () => { quizAns[i] = j; box.querySelectorAll('.opt').forEach((o, k) => o.classList.toggle('on', k === j)); };
          box.append(b);
        });
      } else {
        const ta = document.createElement('textarea'); ta.rows = 3; ta.placeholder = '답을 써 보세요';
        ta.oninput = () => { quizAns[i] = ta.value.trim() || null; };
        box.append(ta);
      }
      return box;
    }));
    show('quiz');
    $('s-quiz').scrollTop = 0;
    quizT0 = performance.now();
  }
  $('btn-submit').onclick = () => {
    if (!session || session.quiz) return;
    session.quizTime = Math.round(performance.now() - quizT0);
    session.quiz = setup.quiz.map((q, i) => ({ ...q, ans: quizAns[i], ok: q.c.length ? quizAns[i] === q.a : null }));
    finishSession();
  };
  function finishSession() {
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* 무시 */ }
    store(LS_LAST, session);
    addHistory(session);
    showResult(session);
  }

  // 회차별 요약을 기기에 쌓아 둔다(시선 원자료는 용량 때문에 마지막 회차만 보관).
  function addHistory(d) {
    const a = analyze(d), hist = load(LS_HIST) || [];
    hist.push({
      at: d.startedAt, reader: d.reader, title: d.title, sim: d.sim, dur: d.duration, calibLines: d.calib?.errLines ?? null,
      textPct: Math.round(a.stateTime[0] / a.total * 100), awayPct: Math.round((a.stateTime[2] + a.stateTime[3]) / a.total * 100),
      regress: a.regress, paras: a.paras.map((p) => [+p.dwell.toFixed(1), p.verdict]),
      quiz: (d.quiz || []).map((q) => ({ ans: q.c.length ? (q.ans === null ? '' : q.ans + 1) : (q.ans || ''), ok: q.ok, para: q.para })),
      quizTime: d.quizTime ?? null,
    });
    store(LS_HIST, hist.slice(-500));
  }
  function refreshHist() {
    const n = (load(LS_HIST) || []).length;
    $('btn-hist').hidden = !n;
    $('btn-hist').textContent = `누적 기록 ${n}건 CSV`;
  }
  function exportHistory() {
    const hist = load(LS_HIST) || [];
    if (!hist.length) return;
    const mp = Math.max(...hist.map((h) => h.paras.length)), mq = Math.max(...hist.map((h) => h.quiz.length));
    const vl = { read: '읽음', skim: '훑어봄', none: '거의 안 봄' };
    const head = ['일시', '읽는사람', '제목', '체험모드', '전체시간_초', '글본시간_%', '화면밖_%', '보정오차_줄', '되돌아읽기', '읽은문단수', '문단수', '정답수', '선택형문항수', '문제풀이_초'];
    for (let i = 1; i <= mp; i++) head.push(`문단${i}_초`, `문단${i}_판정`);
    for (let i = 1; i <= mq; i++) head.push(`문제${i}_답`, `문제${i}_정오`, `문제${i}_근거문단_초`);
    const rows = hist.map((h) => {
      const mc = h.quiz.filter((q) => q.ok !== null);
      const r = [new Date(h.at).toLocaleString('ko-KR'), h.reader || '', h.title || '', h.sim ? 'Y' : '', (h.dur / 1000).toFixed(0), h.textPct, h.awayPct,
        h.calibLines ?? '', h.regress, h.paras.filter((p) => p[1] === 'read').length, h.paras.length, mc.filter((q) => q.ok).length, mc.length,
        h.quizTime === null ? '' : (h.quizTime / 1000).toFixed(0)];
      for (let i = 0; i < mp; i++) r.push(h.paras[i]?.[0] ?? '', h.paras[i] ? vl[h.paras[i][1]] : '');
      for (let i = 0; i < mq; i++) { const q = h.quiz[i]; r.push(q ? q.ans : '', q ? (q.ok === null ? '' : q.ok ? 'O' : 'X') : '', q?.para && h.paras[q.para - 1] ? h.paras[q.para - 1][0] : ''); }
      return r;
    });
    download('gaze_history.csv', [head, ...rows]);
  }

  // ───────────────────────── 분석 ─────────────────────────
  // ───────────────────────── 결과 화면 ─────────────────────────
  const fmtT = (s) => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`; };
  let result = null;

  function showResult(d) {
    stopReplay();
    const a = analyze(d);
    result = { d, a };
    show('result');
    $('r-title').textContent = d.title || '(제목 없음)';
    const when = new Date(d.startedAt);
    $('r-meta').textContent = [d.reader && `읽는 사람: ${d.reader}`, when.toLocaleString('ko-KR'),
      d.sim ? '체험 모드(카메라 없이 기록)' : d.calib ? `보정 오차 위아래 약 ${d.calib.errLines}줄` : null].filter(Boolean).join(' · ');

    const pct = (v) => Math.round(v / a.total * 100) + '%';
    const nRead = a.paras.filter((p) => p.verdict === 'read').length;
    const mcq = (d.quiz || []).filter((q) => q.ok !== null);
    const stats = [
      [fmtT(d.duration / 1000), '전체 시간'],
      [pct(a.stateTime[0]), '글을 본 시간'],
      [`${nRead} / ${a.paras.length}`, '읽은 것으로 보이는 문단'],
      [a.regress + '회', '되돌아 읽기(추정)'],
      ...(mcq.length ? [[`${mcq.filter((q) => q.ok).length} / ${mcq.length}`, '문제 정답']] : []),
      [pct(a.stateTime[2] + a.stateTime[3]), '화면 밖을 보거나 얼굴 놓침'],
    ];
    $('r-stats').replaceChildren(...stats.map(([v, k]) => {
      const el = document.createElement('div'); el.className = 'stat';
      const b = document.createElement('b'); b.textContent = v;
      const s = document.createElement('span'); s.textContent = k;
      el.append(b, s); return el;
    }));

    // 문단별 막대
    const maxT = Math.max(...a.paras.map((p) => Math.max(p.dwell, p.need)), 1);
    const label = { read: '읽음', skim: '훑어봄', none: '거의 안 봄' };
    $('r-paras').replaceChildren(...a.paras.map((p) => {
      const row = document.createElement('div'); row.className = 'para-row';
      const n = document.createElement('div'); n.className = 'n'; n.textContent = p.p + 1;
      const box = document.createElement('div'); box.className = 'barbox';
      const bar = document.createElement('div'); bar.className = 'bar'; bar.style.width = p.dwell / maxT * 100 + '%';
      bar.style.opacity = 0.35 + 0.5 * Math.min(1, p.dwell / (p.need || 1));
      const mark = document.createElement('div'); mark.className = 'mark'; mark.style.left = p.need / maxT * 100 + '%';
      mark.title = '읽음으로 보는 최소 시간';
      const txt = document.createElement('div'); txt.className = 'txt'; txt.textContent = d.paras[p.p];
      box.append(bar, mark, txt);
      const sec = document.createElement('div'); sec.className = 'sec'; sec.textContent = p.dwell.toFixed(1) + '초';
      const tag = document.createElement('div'); tag.className = 'tag ' + p.verdict; tag.textContent = label[p.verdict];
      row.append(n, box, sec, tag); return row;
    }));
    if (!$('r-paras').nextElementSibling?.classList.contains('legend')) {
      const lg = document.createElement('p'); lg.className = 'legend';
      lg.textContent = '세로 선은 그 문단을 읽는 데 필요한 최소 시간(글자당 0.05초)입니다. 막대가 선을 넘으면 ‘읽음’으로 봅니다.';
      $('r-paras').after(lg);
    }

    // 줄별 분포(낱말 배경색)
    const words = renderArticle($('r-article'), '', d.paras, 20);
    const sorted = [...a.wordDwell].sort((x, y) => x - y);
    const cap = sorted[Math.floor(sorted.length * 0.95)] || 1e-9;
    words.forEach((w, i) => {
      const k = Math.min(1, a.wordDwell[i] / cap);
      if (k > 0.03) w.el.style.background = `rgba(var(--heat), ${(0.08 + 0.62 * k).toFixed(2)})`;
    });
    result.words = words;
    clearTrail();

    // 내용 확인 문제: 정오와 근거 문단에 머문 시간을 나란히
    $('r-quiz-sec').hidden = !d.quiz?.length;
    $('r-quiz').replaceChildren(...(d.quiz || []).map((q, i) => {
      const mk = (cls, ...kids) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
      const bold = (t) => { const b = document.createElement('b'); b.textContent = t; return b; };
      const num = (j) => `${'①②③④'[j]} ${q.c[j]}`;
      const ans = q.c.length
        ? mk('ans', '고른 답: ', bold(q.ans === null ? '답하지 않음' : num(q.ans)), ...(q.ok ? [] : [' · 정답: ', bold(num(q.a))]))
        : mk('ans', '쓴 답: ', bold(q.ans || '답하지 않음'));
      const ev = mk('ev');
      const pp = q.para ? a.paras[q.para - 1] : null;
      if (pp) {
        const tag = document.createElement('span'); tag.className = 'tag ' + pp.verdict; tag.textContent = label[pp.verdict];
        ev.append(`근거 ${q.para}문단에 머문 시간 ${pp.dwell.toFixed(1)}초 `, tag);
      } else ev.append('근거 문단을 지정하지 않았습니다.');
      return mk('rq', mk('mark ' + (q.ok === null ? 'na' : q.ok ? 'ok' : 'no'), q.ok === null ? '–' : q.ok ? 'O' : 'X'), mk('qt', `${i + 1}. ${q.q}`), ans, ev);
    }));
    drawChart();
  }

  function drawChart() {
    if (!result) return;
    const { d, a } = result, cv = $('r-chart');
    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!W) return;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const padL = 44, padR = 12, padT = 12, padB = 28, pw = W - padL - padR, ph = H - padT - padB;
    const T = Math.max(d.duration, 1000);
    const X = (t) => padL + t / T * pw, Y = (w) => padT + w / Math.max(1, a.nW) * ph;
    g.font = '12px system-ui, sans-serif'; g.textBaseline = 'middle';
    // 글을 보지 않은 구간
    g.fillStyle = '#e3e7ec';
    const S = d.samples;
    for (let i = 0, from = -1; i <= S.length; i++) {
      const off = i < S.length && S[i][2] >= ST.AWAY;
      if (off && from < 0) from = S[i][0];
      if (!off && from >= 0) { const to = i < S.length ? S[i][0] : d.duration; if (to - from > 300) g.fillRect(X(from), padT, Math.max(1, X(to) - X(from)), ph); from = -1; }
    }
    // 문단 경계
    g.strokeStyle = '#d9dee5'; g.fillStyle = '#55606e'; g.lineWidth = 1; g.textAlign = 'right';
    a.paraStart.forEach((ws, p) => {
      const y = Math.round(Y(ws)) + 0.5;
      g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
      const yMid = (Y(ws) + Y(a.paraStart[p + 1] ?? a.nW)) / 2;
      g.fillText(`${p + 1}문단`, padL - 6, yMid);
    });
    g.strokeRect(padL + 0.5, padT + 0.5, pw, ph);
    // 시간 눈금
    const stepS = [5, 10, 20, 30, 60, 120, 300, 600].find((s) => T / 1000 / s <= 8) || 600;
    g.textAlign = 'center';
    for (let s = 0; s * 1000 <= T; s += stepS) g.fillText(s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : s + '초', X(s * 1000), H - padB / 2);
    // 시선 점과 다듬은 선
    g.fillStyle = 'rgba(47,74,62,.22)';
    for (const s of S) if (s[2] === ST.TEXT && s[1] >= 0) g.fillRect(X(s[0]) - 1, Y(s[1] + 0.5) - 1, 2, 2);
    g.strokeStyle = '#2f4a3e'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath();
    let prevT = -1e9;
    for (const [t, w] of a.smooth) {
      if (t - prevT > 1500) g.moveTo(X(t), Y(w + 0.5)); else g.lineTo(X(t), Y(w + 0.5));
      prevT = t;
    }
    g.stroke();
  }
  on(window, 'resize', drawChart);

  // 시선 다시 보기(4배속). 시선이 지나간 길을 선으로 이어 쌓아 그린다.
  let replayTimer = null, trail = null;
  function clearTrail() {
    const cv = $('replay-trail'), dpr = window.devicePixelRatio || 1;
    cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.strokeStyle = 'rgba(47,74,62,.55)'; g.lineWidth = 1.6; g.lineJoin = g.lineCap = 'round';
    // 낱말 중심 좌표(글 상자 기준)는 필요할 때 구해 두고 다시 쓴다
    trail = { g, i: -1, prev: null, prevWi: -1, gapFrom: 0, pos: new Map(), w: cv.clientWidth, h: cv.clientHeight };
    return trail;
  }
  function trailPos(wi) {
    let c = trail.pos.get(wi);
    if (!c) {
      const r = result.words[wi].el.getBoundingClientRect(), b = $('replay-trail').getBoundingClientRect();
      c = { x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top };
      trail.pos.set(wi, c);
    }
    return c;
  }
  // 시각 t까지의 표본을 빠짐없이 지나가며 선을 잇고, 마지막에 본 낱말 번호(글 밖이면 -1)를 돌려준다.
  function advanceTrail(t) {
    const S = result.d.samples, tr = trail;
    let cur = -2;
    while (tr.i < S.length - 1 && S[tr.i + 1][0] <= t) {
      const [ts, wi, st] = S[++tr.i];
      if (st !== ST.TEXT || wi < 0 || !result.words[wi]) { if (!tr.gapFrom) tr.gapFrom = ts; cur = -1; continue; }
      const c = trailPos(wi);
      // 글 밖을 1초 넘게 보다 돌아온 경우에는 선을 끊는다
      if (tr.prev && wi !== tr.prevWi && !(tr.gapFrom && ts - tr.gapFrom > 1000)) {
        tr.g.beginPath(); tr.g.moveTo(tr.prev.x, tr.prev.y); tr.g.lineTo(c.x, c.y); tr.g.stroke();
      }
      tr.prev = c; tr.prevWi = wi; tr.gapFrom = 0; cur = wi;
    }
    return cur;
  }
  function stopReplay() {
    clearInterval(replayTimer); replayTimer = null;
    $('replay-dot').hidden = true; $('btn-replay').textContent = '시선 다시 보기';
  }
  $('btn-replay').onclick = () => {
    if (replayTimer) return stopReplay();
    const { d, words } = result;
    if (!d.samples.length) return;
    const dot = $('replay-dot');
    $('btn-replay').textContent = '멈춤';
    dot.parentElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    clearTrail();
    let lastScroll = 0;
    const begin = performance.now();
    replayTimer = setInterval(() => {
      trail.t = (performance.now() - begin) * 4;
      const wi = advanceTrail(trail.t);
      if (wi >= 0) {
        const c = trailPos(wi), r = words[wi].el.getBoundingClientRect();
        dot.hidden = false; dot.style.left = c.x + 'px'; dot.style.top = c.y + 'px';
        if ((r.top < 60 || r.bottom > innerHeight - 60) && performance.now() - lastScroll > 800) {
          lastScroll = performance.now();
          words[wi].el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else if (wi === -1) dot.hidden = true;
      if (trail.t >= d.duration) stopReplay();
    }, 33);
  };
  // 글 상자 크기가 바뀌면(화면 회전 등) 그때까지 그린 선을 새 배치에 맞춰 다시 그린다.
  on(window, 'resize', () => {
    const cv = $('replay-trail');
    if (!result || !trail || trail.i < 0 || !cv.clientWidth || (cv.clientWidth === trail.w && cv.clientHeight === trail.h)) return;
    const t = trail.t;
    clearTrail(); trail.t = t;
    advanceTrail(t);
  });

  // 내보내기
  function download(name, rows) {
    const csv = '\ufeff' + rows.map((r) => r.map((c) => /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  // 파일 이름은 영문·숫자만 쓴다(한글 이름은 일부 환경에서 'download'로 바뀐다).
  const fileBase = () => {
    const t = new Date(result.d.startedAt), z = (n) => String(n).padStart(2, '0');
    return `gaze_${t.getFullYear()}${z(t.getMonth() + 1)}${z(t.getDate())}_${z(t.getHours())}${z(t.getMinutes())}`;
  };
  $('btn-csv').onclick = () => {
    const { d, a } = result;
    download(fileBase() + '.csv', [['시간_ms', '상태', '문단', '낱말번호', '낱말'],
      ...d.samples.map(([t, wi, st]) => [t, ST_NAME[st], wi >= 0 ? a.wordP[wi] + 1 : '', wi >= 0 ? wi + 1 : '', wi >= 0 ? a.wordText[wi] : ''])]);
  };
  $('btn-csv2').onclick = () => {
    const { d, a } = result, label = { read: '읽음', skim: '훑어봄', none: '거의 안 봄' };
    download(fileBase() + '_paragraphs.csv', [['읽는사람', '문단', '글자수', '머문시간_초', '글자당_초', '판정', '첫머리'],
      ...a.paras.map((p) => [d.reader || '', p.p + 1, p.chars, p.dwell.toFixed(2), (p.dwell / Math.max(1, p.chars)).toFixed(3), label[p.verdict], d.paras[p.p].slice(0, 30)]),
      ...(d.quiz?.length ? [[], ['읽는사람', '문제', '고른답', '정답', '정오', '근거문단', '근거문단_머문시간_초', '근거문단_판정'],
        ...d.quiz.map((q, i) => { const pp = q.para ? a.paras[q.para - 1] : null; return [d.reader || '', `${i + 1}. ${q.q}`,
          q.c.length ? (q.ans === null ? '' : q.c[q.ans]) : (q.ans || ''), q.c.length ? q.c[q.a] : '', q.ok === null ? '' : q.ok ? 'O' : 'X',
          q.para || '', pp ? pp.dwell.toFixed(2) : '', pp ? label[pp.verdict] : '']; })] : [])]);
  };
  // 읽은 글을 「또박또박」으로 넘겨 따라 쓴다. 한 칸에 한 글자를 쓰므로 한글과 띄어쓰기만 남기고,
  // 한 줄에 들어가게 문장을 40자 안쪽으로 끊는다. 숫자가 낀 낱말(1894년)은 뺀다. 넘기는 자리는 이 탭의 sessionStorage 다.
  $('btn-write').onclick = () => {
    const sentences = [];
    for (const para of result.d.paras || []) {
      for (const raw of para.split(/(?<=[.!?。])\s+|\n+/)) {
        let words = raw.replace(/\S*\d\S*/g, ' ').replace(/[^가-힣\s]/g, ' ').trim().split(/\s+/).filter(Boolean), line = '';
        for (const w of words) {
          if (line && (line + ' ' + w).length > 40) { sentences.push(line); line = w; } else line = line ? line + ' ' + w : w;
        }
        if (line.replace(/\s/g, '').length >= 4) sentences.push(line.slice(0, 40));
      }
    }
    if (!sentences.length) { alertNoHangul(); return; }
    try { sessionStorage.setItem(handoffKey || 'oesol.read2write', JSON.stringify({ title: result.d.title || '', sentences: sentences.slice(0, 60) })); } catch { /* 넘기지 못해도 방은 열린다 */ }
    window.location.assign('/배움터/또박또박');
  };
  function alertNoHangul() { const b = $('btn-write'); b.textContent = '따라 쓸 한글 문장이 없습니다'; b.disabled = true; }
  $('btn-new').onclick = () => { stopReplay(); $('btn-last').hidden = !load(LS_LAST); refreshHist(); show('setup'); };

  initSetup();

  // 방을 나가면 카메라와 타이머를 반드시 끈다
  return () => {
    calibRun += 1;
    if (rd) clearInterval(rd.simTimer);
    rd = null;
    stopReplay();
    stopCamera();
    try { wakeLock?.release(); } catch { /* 무시 */ }
    listeners.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
  };
}
