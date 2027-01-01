// 외솔 배움터 — 눈길 읽기의 계산 (화면을 모르는 순수 함수만)
//
// 앞 카메라 영상에서 얻은 얼굴 랜드마크를 시선 특징으로 바꾸고, 보정 때 모은
// (특징, 화면 좌표) 쌍으로 회귀식을 맞춘 뒤, 읽기 기록을 문단·낱말 단위로 셈한다.
// 영상도 기록도 서버로 가지 않는다. 여기 있는 값은 서버를 모른다.

// 상태 코드: 0 글을 봄, 1 화면 안이지만 글 밖, 2 화면 밖, 3 얼굴을 놓침
export const ST = { TEXT: 0, OFF: 1, AWAY: 2, LOST: 3 };
export const ST_NAME = ['text', 'off_text', 'off_screen', 'no_face'];
// 문단 판정 기준(글자당 초). 0.05초/자 = 분당 1200자보다 빠르면 '읽음'으로 보지 않는다.
export const READ_SPC = 0.05;
export const SKIM_SPC = 0.015;

// 얼굴 랜드마크 → 시선 특징 벡터.
// 눈 안에서의 홍채 위치(눈꼬리 기준, 눈 너비로 정규화)와 눈꺼풀, 눈 방향 블렌드셰이프, 머리 자세를 쓴다.
const BS_NAMES = ['eyeLookInLeft', 'eyeLookOutLeft', 'eyeLookUpLeft', 'eyeLookDownLeft',
  'eyeLookInRight', 'eyeLookOutRight', 'eyeLookUpRight', 'eyeLookDownRight'];
export function extract(res, vw, vh) {
  const lm = res.faceLandmarks?.[0];
  if (!lm || lm.length < 478) return null;
  const P = (i) => [lm[i].x * vw, lm[i].y * vh];
  const eye = (ia, ib, ic, iu, il) => {
    const a = P(ia), b = P(ib), c = P(ic), up = P(iu), lo = P(il);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const u = [(b[0] - a[0]) / w, (b[1] - a[1]) / w], n = [-u[1], u[0]];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const rel = (p, d) => ((p[0] - m[0]) * d[0] + (p[1] - m[1]) * d[1]) / w;
    return { hx: rel(c, u), hy: rel(c, n), lid: rel(up, n), open: rel(lo, n) - rel(up, n) };
  };
  const R = eye(33, 133, 468, 159, 145);   // 화면 왼쪽에 보이는 눈
  const L = eye(362, 263, 473, 386, 374);  // 화면 오른쪽에 보이는 눈
  const bs = {};
  for (const c of res.faceBlendshapes?.[0]?.categories || []) bs[c.categoryName] = c.score;
  const m = res.facialTransformationMatrixes?.[0]?.data;
  const tz = m && m[14] ? m[14] : -40;
  const head = m ? [m[8], m[9], m[4], m[12] / tz, m[13] / tz, tz / 50] : [0, 0, 0, 0, 0, -0.8];
  const blink = ((bs.eyeBlinkLeft || 0) + (bs.eyeBlinkRight || 0)) / 2 > 0.55 || (R.open + L.open) / 2 < 0.12;
  const o1 = P(33), o2 = P(263), nose = P(1);
  return {
    f: [R.hx, L.hx, R.hy, L.hy, (R.lid + L.lid) / 2, ...BS_NAMES.map((k) => bs[k] || 0), ...head],
    blink,
    eyeSpan: Math.hypot(o2[0] - o1[0], o2[1] - o1[1]) / vw,
    cx: nose[0] / vw, cy: nose[1] / vh,
  };
}

// 릿지 회귀. 보정 점 단위로 하나씩 빼고 맞혀 보는 교차검증으로 규제 강도를 고른다.
function solve(A, B) { // A: d×d, B: d×k → X: d×k (부분 피벗 가우스 소거)
  const d = A.length, k = B[0].length;
  const M = A.map((r, i) => [...r, ...B[i]]);
  for (let c = 0; c < d; c++) {
    let p = c;
    for (let r = c + 1; r < d; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const piv = M[c][c] || 1e-12;
    for (let r = c + 1; r < d; r++) {
      const g = M[r][c] / piv;
      if (g) for (let j = c; j < d + k; j++) M[r][j] -= g * M[c][j];
    }
  }
  const X = Array.from({ length: d }, () => new Array(k).fill(0));
  for (let j = 0; j < k; j++) for (let r = d - 1; r >= 0; r--) {
    let s = M[r][d + j];
    for (let c = r + 1; c < d; c++) s -= M[r][c] * X[c][j];
    X[r][j] = s / (M[r][r] || 1e-12);
  }
  return X;
}
function ridge(Z, Y, lambda, skip = -1, groups = null) {
  const d = Z[0].length;
  const A = Array.from({ length: d }, () => new Array(d).fill(0));
  const B = Array.from({ length: d }, () => [0, 0]);
  let n = 0, my = [0, 0];
  for (let i = 0; i < Z.length; i++) if (!groups || groups[i] !== skip) { n++; my[0] += Y[i][0]; my[1] += Y[i][1]; }
  my = [my[0] / n, my[1] / n];
  for (let i = 0; i < Z.length; i++) {
    if (groups && groups[i] === skip) continue;
    const z = Z[i], y0 = Y[i][0] - my[0], y1 = Y[i][1] - my[1];
    for (let a = 0; a < d; a++) {
      const za = z[a]; B[a][0] += za * y0; B[a][1] += za * y1;
      for (let b = a; b < d; b++) A[a][b] += za * z[b];
    }
  }
  for (let a = 0; a < d; a++) { for (let b = 0; b < a; b++) A[a][b] = A[b][a]; A[a][a] += lambda * n; }
  return { W: solve(A, B), my };
}
function applyModel(z, m) {
  let x = m.my[0], y = m.my[1];
  for (let j = 0; j < z.length; j++) { x += z[j] * m.W[j][0]; y += z[j] * m.W[j][1]; }
  return [x, y];
}
export function fitGaze(F, Y, groups) {
  const n = F.length, d = F[0].length;
  const mean = new Array(d).fill(0), sd = new Array(d).fill(0);
  for (const f of F) for (let j = 0; j < d; j++) mean[j] += f[j] / n;
  for (const f of F) for (let j = 0; j < d; j++) sd[j] += (f[j] - mean[j]) ** 2 / n;
  // 보정 중 거의 변하지 않은 특징이 나중에 폭주하지 않게 표준편차에 바닥을 둔다.
  for (let j = 0; j < d; j++) sd[j] = Math.max(Math.sqrt(sd[j]), 0.02);
  const norm = (f) => f.map((v, j) => Math.max(-4, Math.min(4, (v - mean[j]) / sd[j])));
  const Z = F.map(norm);
  const ids = [...new Set(groups)];
  let best = null;
  for (const lambda of [0.003, 0.01, 0.03, 0.1, 0.3, 1, 3]) {
    let err = 0;
    for (const g of ids) {
      const m = ridge(Z, Y, lambda, g, groups);
      let e = 0, c = 0;
      for (let i = 0; i < n; i++) if (groups[i] === g) { const p = applyModel(Z[i], m); e += Math.hypot(p[0] - Y[i][0], p[1] - Y[i][1]); c++; }
      err += e / c;
    }
    if (!best || err < best.err) best = { lambda, err };
  }
  const m = ridge(Z, Y, best.lambda);
  return { predict: (f) => applyModel(norm(f), m), lambda: best.lambda };
}

export class OneEuro { // 떨림은 줄이고 빠른 이동은 따라가는 저역 필터
  constructor(minCut = 0.9, beta = 0.004) { this.minCut = minCut; this.beta = beta; this.x = null; this.dx = 0; }
  reset() { this.x = null; this.dx = 0; }
  step(v, dt) {
    if (this.x === null) { this.x = v; return v; }
    const a = (c) => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
    const dx = (v - this.x) / dt;
    this.dx += a(1) * (dx - this.dx);
    this.x += a(this.minCut + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}

// ── 분석 ──
export function analyze(d) {
  const wordP = [], wordText = [], paraStart = [];
  d.paras.forEach((t, p) => { paraStart.push(wordP.length); t.split(' ').forEach((w) => { wordP.push(p); wordText.push(w); }); });
  const nW = wordP.length, half = Math.max(1, Math.round(d.wordsPerLine / 2));
  const paraDwell = d.paras.map(() => 0), stateTime = [0, 0, 0, 0];
  const diff = new Float64Array(nW + 1);
  const S = d.samples;
  for (let i = 0; i < S.length; i++) {
    const dt = Math.min(200, i + 1 < S.length ? S[i + 1][0] - S[i][0] : 33) / 1000;
    const [, wi, st] = S[i];
    stateTime[st] += dt;
    if (st !== ST.TEXT || wi < 0) continue;
    const p = wordP[wi];
    paraDwell[p] += dt;
    // 낱말 하나가 아니라 같은 문단 안 앞뒤 반 줄에 고르게 나눠 싣는다(좌우 오차 반영).
    const lo = Math.max(paraStart[p], wi - half), hi = Math.min((paraStart[p + 1] ?? nW) - 1, wi + half);
    const share = dt / (hi - lo + 1);
    diff[lo] += share; diff[hi + 1] -= share;
  }
  const wordDwell = new Float64Array(nW);
  for (let i = 0, acc = 0; i < nW; i++) { acc += diff[i]; wordDwell[i] = acc; }

  const paras = d.paras.map((t, p) => {
    const chars = t.replace(/\s/g, '').length, spc = paraDwell[p] / Math.max(1, chars);
    return { p, chars, dwell: paraDwell[p], need: chars * READ_SPC, verdict: spc >= READ_SPC ? 'read' : spc >= SKIM_SPC ? 'skim' : 'none' };
  });

  // 되돌아 읽기: 0.5초 중앙값으로 다듬은 위치가 지금까지의 기준점보다 두 줄 넘게 위로 0.4초 이상 머문 횟수
  const seq = S.filter((s) => s[2] === ST.TEXT && s[1] >= 0);
  const smooth = seq.map((s, i) => {
    const w = seq.slice(Math.max(0, i - 7), i + 8).map((q) => q[1]).sort((a, b) => a - b);
    return [s[0], w[w.length >> 1]];
  });
  let anchor = -1, backSince = 0, regress = 0;
  const jump = 2 * d.wordsPerLine;
  for (const [t, w] of smooth) {
    if (w >= anchor) { anchor = w; backSince = 0; }
    else if (w <= anchor - jump) {
      if (!backSince) backSince = t;
      else if (t - backSince >= 400) { regress++; anchor = w; backSince = 0; }
    } else backSince = 0;
  }
  const total = stateTime.reduce((a, b) => a + b, 0) || 1;
  return { wordP, wordText, paraStart, nW, wordDwell, paras, stateTime, total, smooth, regress };
}
