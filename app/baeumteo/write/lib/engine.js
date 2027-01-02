// 글씨 엔진: 자모 조합, 글씨체 융합, 채점, 폰트 내보내기, 연습지·사진 분석
// 좌표는 모두 한 칸을 0..1 로 본 단위 좌표(y 는 아래로 증가)다.
(function () {
  const T = (window.T = window.T || {});
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.split('');
  const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'.split('');
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const PAIR = { ㄲ: 'ㄱㄱ', ㄸ: 'ㄷㄷ', ㅃ: 'ㅂㅂ', ㅆ: 'ㅅㅅ', ㅉ: 'ㅈㅈ', ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
  const VPAIR = { ㅐ: 'ㅏㅣ', ㅒ: 'ㅑㅣ', ㅔ: 'ㅓㅣ', ㅖ: 'ㅕㅣ' };
  const MIX = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ' };
  const HV = 'ㅗㅛㅜㅠㅡ';
  const PUNCT = {
    '.': [[[0.2, 0.86], [0.22, 0.88]]],
    ',': [[[0.24, 0.82], [0.18, 0.95]]],
    '!': [[[0.25, 0.14], [0.25, 0.66]], [[0.25, 0.86], [0.26, 0.88]]],
    '?': [[[0.12, 0.26], [0.2, 0.15], [0.33, 0.16], [0.38, 0.28], [0.26, 0.46], [0.25, 0.66]], [[0.25, 0.86], [0.26, 0.88]]],
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  T.sleep = sleep;
  T.isHangul = ch => { const c = ch.charCodeAt(0); return (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3131 && c <= 0x3163); };

  // ---------- 기하 도우미 ----------
  function bbox(strokes) {
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (const s of strokes) for (const p of s) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function resample(s, step) {
    if (s.length < 2) return s.map(p => [p[0], p[1]]);
    const out = [[s[0][0], s[0][1]]];
    let carry = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      let d = step - carry;
      while (d <= len) { out.push([a[0] + (dx * d) / len, a[1] + (dy * d) / len]); d += step; }
      carry = len - (d - step);
    }
    const e = s[s.length - 1], l = out[out.length - 1];
    if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * 0.3) out.push([e[0], e[1]]);
    return out;
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); const A = pts[a], B = pts[b];
      const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
      let mx = 0, mi = -1;
      // 닫힌 획(ㅇ, ㅁ)은 시작점과 끝점이 같으므로 시작점까지의 거리로 잰다
      for (let i = a + 1; i < b; i++) { const d = L < 1e-6 ? Math.hypot(pts[i][0] - A[0], pts[i][1] - A[1]) : Math.abs((pts[i][0] - A[0]) * dy - (pts[i][1] - A[1]) * dx) / L; if (d > mx) { mx = d; mi = i; } }
      if (mx > eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  T.bbox = bbox; T.resample = resample; T.rdp = rdp;
  T.thumb = strokes => fit(strokes, [0.14, 0.14, 0.86, 0.86], 'c');
  T.strokePts = (strokes, step) => { const o = []; for (const s of strokes) for (const p of resample(s, step)) o.push(p); return o; };

  // ---------- 자모 → 음절 조합 ----------
  // kind: c 자음(틀에 맞춰 늘이되 1.5배 넘게 찌그러뜨리지 않음), v 세로 모음, h 가로 모음
  function fit(strokes, box, kind) {
    const b = bbox(strokes), bw = Math.max(b.w, 0.03), bh = Math.max(b.h, 0.03);
    const W = box[2] - box[0], H = box[3] - box[1];
    let sx = W / bw, sy = H / bh;
    if (kind === 'v') sx = Math.min(sx, sy * 1.2);
    else if (kind === 'h') sy = Math.min(sy, sx * 1.2);
    else { if (sx > sy * 1.5) sx = sy * 1.5; if (sy > sx * 1.5) sy = sx * 1.5; }
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    return strokes.map(s => s.map(p => [cx + (p[0] - bx) * sx, cy + (p[1] - by) * sy]));
  }
  // v: 자리별 모양. 'f' 받침, 't' 가로 모음 위 첫소리. 그 모양을 쓴 적이 없으면 기본 모양을 쓴다
  function place(J, key, box, kind, v) {
    const [x0, y0, x1, y1] = box, w = x1 - x0;
    if (PAIR[key]) {
      const m = (x0 + x1) / 2, g = w * 0.03;
      return place(J, PAIR[key][0], [x0, y0, m - g, y1], 'c', v).concat(place(J, PAIR[key][1], [m + g, y0, x1, y1], 'c', v));
    }
    if (VPAIR[key]) return place(J, VPAIR[key][0], [x0, y0, x0 + w * 0.6, y1], 'v').concat(place(J, 'ㅣ', [x0 + w * 0.74, y0, x1, y1], 'v'));
    const g = (v && J[key + ':' + v]) || J[key];
    return g ? fit(g, box, kind) : [];
  }
  // 음절 틀: 첫소리·가운뎃소리·받침이 놓이는 자리. 조합할 때와, 쓴 글자에서 자모를 가를 때 함께 쓴다
  function parts(cho, jung, jong) {
    const f = !!jong;
    if (MIX[jung]) {
      const [hp, vp] = MIX[jung];
      return f
        ? [[cho, [0.1, 0.06, 0.56, 0.36], 'c', 't'], [hp, [0.06, 0.39, 0.62, 0.6], 'h'], [vp, [0.66, 0.06, 0.92, 0.6], 'v'], [jong, [0.2, 0.67, 0.86, 0.94], 'c', 'f']]
        : [[cho, [0.1, 0.1, 0.58, 0.52], 'c', 't'], [hp, [0.06, 0.57, 0.64, 0.88], 'h'], [vp, [0.68, 0.08, 0.92, 0.92], 'v']];
    }
    if (HV.includes(jung)) return f
      ? [[cho, [0.24, 0.06, 0.76, 0.36], 'c', 't'], [jung, [0.08, 0.4, 0.92, 0.62], 'h'], [jong, [0.2, 0.67, 0.8, 0.94], 'c', 'f']]
      : [[cho, [0.22, 0.08, 0.78, 0.5], 'c', 't'], [jung, [0.08, 0.56, 0.92, 0.9], 'h']];
    return f
      ? [[cho, [0.1, 0.1, 0.56, 0.5], 'c'], [jung, [0.6, 0.06, 0.92, 0.58], 'v'], [jong, [0.18, 0.62, 0.88, 0.93], 'c', 'f']]
      : [[cho, [0.1, 0.18, 0.56, 0.8], 'c'], [jung, [0.6, 0.08, 0.92, 0.92], 'v']];
  }
  const split3 = ch => { const code = ch.charCodeAt(0) - 0xac00; return [CHO[Math.floor(code / 588)], JUNG[Math.floor((code % 588) / 28)], JONG[code % 28]]; };
  function syllable(J, ch) {
    let out = [];
    for (const [key, box, kind, v] of parts(...split3(ch))) out = out.concat(place(J, key, box, kind, v));
    return out;
  }
  // 쓴 글자 한 자를 첫소리·가운뎃소리·받침으로 가른다. 획은 쓴 순서(첫소리 → 가운뎃소리 → 받침)를 지킨다고 보고,
  // 각 획의 가운데가 틀의 어느 자리에 가까운지로 끊는 곳을 정한다. 순서가 맞지 않으면 자리만 보고 가른다.
  // 돌려주는 값: { 'ㄱ': 획들, 'ㅏ': 획들, 'ㄱ:f': 획들 } — 가르지 못하면 null
  T.splitSyllable = function (ch, strokes) {
    const P = parts(...split3(ch)); if (P.some(p => PAIR[p[0]] || VPAIR[p[0]])) return null;
    const S = strokes.filter(s => s.length > 1); if (S.length < P.length) return null;
    // 쓴 글자의 테두리를 틀 전체의 테두리에 맞춘 뒤 견준다
    const ub = bbox(S), tb = { x: Math.min(...P.map(p => p[1][0])), y: Math.min(...P.map(p => p[1][1])), x1: Math.max(...P.map(p => p[1][2])), y1: Math.max(...P.map(p => p[1][3])) };
    const fx = x => tb.x + ((x - ub.x) / Math.max(ub.w, 0.05)) * (tb.x1 - tb.x), fy = y => tb.y + ((y - ub.y) / Math.max(ub.h, 0.05)) * (tb.y1 - tb.y);
    const M = S.map(s => resample(s, 0.03).map(p => [fx(p[0]), fy(p[1])]));
    // 획의 점들이 그 자리 틀 밖으로 얼마나 나가는가(틀 안이면 0)에, 획 가운데와 틀 가운데의 거리를 조금 보탠다
    const costs = M.map(pts => P.map(([, b]) => {
      let out = 0, mx = 0, my = 0;
      for (const p of pts) { const dx = Math.max(b[0] - p[0], 0, p[0] - b[2]), dy = Math.max(b[1] - p[1], 0, p[1] - b[3]); out += dx * dx + dy * dy; mx += p[0]; my += p[1]; }
      mx /= pts.length; my /= pts.length;
      const cx = (mx - (b[0] + b[2]) / 2) / (b[2] - b[0]), cy = (my - (b[1] + b[3]) / 2) / (b[3] - b[1]);
      return (out / pts.length) * 100 + (cx * cx + cy * cy) * 0.15;
    }));
    const cost = (i, k) => costs[i][k];
    const n = S.length, m = P.length; let best = null, bc = 1e9;
    const cuts = (k, from, acc, c) => {
      if (k === m - 1) { let cc = c; for (let i = from; i < n; i++) cc += cost(i, k); if (cc < bc) { bc = cc; best = acc.concat([n]); } return; }
      let cc = c; for (let end = from + 1; end <= n - (m - 1 - k); end++) { cc += cost(end - 1, k); cuts(k + 1, end, acc.concat([end]), cc); }
    };
    cuts(0, 0, [], 0);
    let own = []; { let a = 0; best.forEach((e, k) => { for (let i = a; i < e; i++) own[i] = k; a = e; }); }
    // 순서를 지키지 않고 자리만 본 나눔이 훨씬 잘 맞으면 그쪽을 쓴다 (모음을 먼저 쓰는 아이도 있다)
    const free = S.map((_, i) => { let bk = 0; for (let k = 1; k < m; k++) if (cost(i, k) < cost(i, bk)) bk = k; return bk; });
    const fc = free.reduce((a, k, i) => a + cost(i, k), 0);
    if (fc < bc * 0.6 && P.every((_, k) => free.includes(k))) own = free;
    const out = {};
    P.forEach(([key, , , v], k) => { out[v ? key + ':' + v : key] = S.filter((_, i) => own[i] === k); });
    return out;
  };
  function baseStrokes(J, ch) {
    const c = ch.charCodeAt(0);
    if (c >= 0xac00 && c <= 0xd7a3) return syllable(J, ch);
    if (c >= 0x3131 && c <= 0x3163) {
      if (MIX[ch]) return place(J, MIX[ch][0], [0.1, 0.36, 0.6, 0.74], 'h').concat(place(J, MIX[ch][1], [0.64, 0.1, 0.9, 0.9], 'v'));
      if (HV.includes(ch)) return place(J, ch, [0.1, 0.3, 0.9, 0.7], 'h');
      if (JUNG.includes(ch)) return place(J, ch, [0.28, 0.1, 0.72, 0.9], 'v');
      return place(J, ch, [0.18, 0.18, 0.82, 0.82], 'c');
    }
    return PUNCT[ch] || null;
  }
  // ---------- 획순 ----------
  // 자모마다 바른 획순대로 적은 본보기 획 (0..1 칸, 획마다 긋는 방향대로). 글자는 위의 틀로 조합한다.
  const ring = (cx, cy, r) => { const o = []; for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2; o.push([cx - r * Math.sin(a), cy - r * Math.cos(a)]); } return o; }; // 위에서 시작해 왼쪽으로 돈다
  const ORDER = {
    ㄱ: [[[0.15, 0.2], [0.85, 0.2], [0.8, 0.85]]],
    ㄴ: [[[0.2, 0.15], [0.2, 0.8], [0.85, 0.8]]],
    ㄷ: [[[0.15, 0.2], [0.85, 0.2]], [[0.15, 0.2], [0.15, 0.8], [0.85, 0.8]]],
    ㄹ: [[[0.15, 0.15], [0.85, 0.15], [0.85, 0.5]], [[0.15, 0.5], [0.85, 0.5]], [[0.15, 0.5], [0.15, 0.85], [0.85, 0.85]]],
    ㅁ: [[[0.15, 0.15], [0.15, 0.85]], [[0.15, 0.15], [0.85, 0.15], [0.85, 0.85]], [[0.15, 0.85], [0.85, 0.85]]],
    ㅂ: [[[0.15, 0.1], [0.15, 0.85]], [[0.85, 0.1], [0.85, 0.85]], [[0.15, 0.47], [0.85, 0.47]], [[0.15, 0.85], [0.85, 0.85]]],
    ㅅ: [[[0.5, 0.12], [0.4, 0.48], [0.12, 0.88]], [[0.43, 0.42], [0.88, 0.88]]],
    ㅇ: [ring(0.5, 0.5, 0.38)],
    ㅈ: [[[0.15, 0.18], [0.85, 0.18], [0.15, 0.88]], [[0.5, 0.52], [0.88, 0.88]]],
    ㅊ: [[[0.42, 0.03], [0.58, 0.13]], [[0.15, 0.28], [0.85, 0.28], [0.15, 0.9]], [[0.5, 0.58], [0.88, 0.9]]],
    ㅋ: [[[0.15, 0.18], [0.85, 0.18], [0.8, 0.88]], [[0.15, 0.5], [0.83, 0.5]]],
    ㅌ: [[[0.15, 0.15], [0.85, 0.15]], [[0.15, 0.5], [0.85, 0.5]], [[0.15, 0.15], [0.15, 0.85], [0.85, 0.85]]],
    ㅍ: [[[0.12, 0.15], [0.88, 0.15]], [[0.35, 0.15], [0.35, 0.85]], [[0.65, 0.15], [0.65, 0.85]], [[0.12, 0.85], [0.88, 0.85]]],
    ㅎ: [[[0.4, 0.04], [0.6, 0.1]], [[0.12, 0.3], [0.88, 0.3]], [ring(0.5, 0.68, 0.22)][0]],
    ㅏ: [[[0.3, 0.05], [0.3, 0.95]], [[0.3, 0.5], [0.7, 0.5]]],
    ㅑ: [[[0.3, 0.05], [0.3, 0.95]], [[0.3, 0.38], [0.7, 0.38]], [[0.3, 0.62], [0.7, 0.62]]],
    ㅓ: [[[0.3, 0.5], [0.7, 0.5]], [[0.7, 0.05], [0.7, 0.95]]],
    ㅕ: [[[0.3, 0.38], [0.7, 0.38]], [[0.3, 0.62], [0.7, 0.62]], [[0.7, 0.05], [0.7, 0.95]]],
    ㅗ: [[[0.5, 0.3], [0.5, 0.7]], [[0.05, 0.7], [0.95, 0.7]]],
    ㅛ: [[[0.36, 0.3], [0.36, 0.7]], [[0.64, 0.3], [0.64, 0.7]], [[0.05, 0.7], [0.95, 0.7]]],
    ㅜ: [[[0.05, 0.3], [0.95, 0.3]], [[0.5, 0.3], [0.5, 0.7]]],
    ㅠ: [[[0.05, 0.3], [0.95, 0.3]], [[0.36, 0.3], [0.36, 0.7]], [[0.64, 0.3], [0.64, 0.7]]],
    ㅡ: [[[0.05, 0.5], [0.95, 0.5]]],
    ㅣ: [[[0.5, 0.05], [0.5, 0.95]]],
  };
  /** 글자의 본보기 획을 획순대로 돌려준다. 한글이 아니면 null */
  T.orderStrokes = ch => (T.isHangul(ch) ? baseStrokes(ORDER, ch) : null);
  const plen = s => { let l = 0; for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); return l; };
  const area = s => { let a = 0; for (let i = 0; i < s.length; i++) { const p = s[i], q = s[(i + 1) % s.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  /** 쓴 획 u 가 본보기 획 e 와 맞는지 본다. 'ok' 맞음, 'rev' 모양은 맞는데 방향이 반대, '' 다른 획 */
  T.matchStroke = function (u, e) {
    if (u.length < 2) return '';
    const U = resample(u, 0.02), E = resample(e, 0.02), el = plen(e), ul = plen(u);
    const toE = p => { let b = 9; for (const q of E) { const d = dist(p, q); if (d < b) b = d; } return b; };
    const toU = p => { let b = 9; for (const q of U) { const d = dist(p, q); if (d < b) b = d; } return b; };
    let m1 = 0; for (const p of U) m1 += toE(p); m1 /= U.length;   // 쓴 획이 본보기에서 벗어난 정도
    let m2 = 0; for (const p of E) m2 += toU(p); m2 /= E.length;   // 본보기 가운데 안 그은 정도
    T.matchStroke.d = m1 + m2; // 얼마나 어긋났는지 (여러 획과 견줄 때 쓴다)
    if (m1 > 0.1 || m2 > 0.1 || ul < el * 0.45 || ul > el * 2.2 + 0.1) return '';
    const us = U[0], ue = U[U.length - 1], es = E[0], ee = E[E.length - 1];
    if (dist(es, ee) < 0.08 && el > 0.3) return area(U) * area(E) > 0 ? 'ok' : 'rev'; // 동그라미: 도는 방향을 본다
    const fwd = dist(us, es) + dist(ue, ee), back = dist(us, ee) + dist(ue, es);
    return fwd <= back ? 'ok' : 'rev';
  };

  /** 한 칸에 쓴 획들(쓴 순서대로, 칸 기준 0..1)의 획순을 살핀다.
   *  확실할 때만 말한다: 획 수가 본보기와 같고, 획마다 짝이 하나로 뚜렷할 때.
   *  돌려주는 값: null 알 수 없음 · { ok: true } · { ok: false, kind: 'order' | 'dir', at: 몇 번째로 쓴 획 } */
  T.checkOrder = function (ch, strokes) {
    const ref = T.orderStrokes(ch); if (!ref || !ref.length) return null;
    const us = strokes.filter(s => s.length > 1 && plen(s) > 0.03); if (us.length !== ref.length) return null;
    // 쓴 글자의 테두리를 본보기 테두리에 맞춘다 (크기와 자리가 달라도 견줄 수 있게)
    const ub = bbox(us), rb = bbox(ref);
    const ax = ub.w > 0.08 && rb.w > 0.08 ? rb.w / ub.w : 1, ay = ub.h > 0.08 && rb.h > 0.08 ? rb.h / ub.h : 1;
    const cx = ub.x + ub.w / 2, cy = ub.y + ub.h / 2, rx = rb.x + rb.w / 2, ry = rb.y + rb.h / 2;
    const U = us.map(s => resample(s.map(p => [rx + (p[0] - cx) * ax, ry + (p[1] - cy) * ay]), 0.02)), E = ref.map(s => resample(s, 0.02));
    const gap = (A, B) => { let m = 0; for (const p of A) { let b = 9; for (const q of B) { const d = dist(p, q); if (d < b) b = d; } m += b; } return m / A.length; };
    const n = ref.length, perm = [], used = new Set();
    for (let i = 0; i < n; i++) {
      const c = E.map(e => gap(U[i], e) + gap(e, U[i])); let b = 0; for (let j = 1; j < n; j++) if (c[j] < c[b]) b = j;
      const second = Math.min(...c.filter((_, j) => j !== b), 9);
      if (c[b] > 0.16 || second < c[b] + 0.04 || used.has(b)) return null; // 짝이 흐리면 말하지 않는다
      used.add(b); perm.push(b);
    }
    for (let i = 0; i < n; i++) if (perm[i] !== i) return { ok: false, kind: 'order', at: i + 1 };
    for (let i = 0; i < n; i++) {
      const u = U[i], e = E[i], es = e[0], ee = e[e.length - 1], a = u[0], b = u[u.length - 1];
      if (dist(es, ee) < 0.08 && plen(e) > 0.3) { if (dist(a, b) < 0.15 && area(u) * area(e) < 0) return { ok: false, kind: 'dir', at: i + 1 }; continue; }
      if (dist(a, ee) + dist(b, es) < (dist(a, es) + dist(b, ee)) * 0.6) return { ok: false, kind: 'dir', at: i + 1 };
    }
    return { ok: true };
  };

  T.advance = ch => (ch === ' ' ? 0.45 : PUNCT[ch] ? 0.5 : 1);

  // 저장 형식: 자모마다 "x,y x,y;x,y ..." (0..1000 정수) — 중첩 배열을 피한다
  const SLOTS = [['j', ''], ['f', ':f'], ['t', ':t']];
  const packOne = g => g.map(st => st.map(p => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000)).join(' ')).join(';');
  const unpackOne = v => v.split(';').map(st => st.split(' ').map(p => { const [x, y] = p.split(','); return [x / 1000, y / 1000]; }));
  T.packJamo = jamo => { const o = {}; T.BASE_JAMO.forEach((k, i) => { for (const [pre, suf] of SLOTS) if (jamo[k + suf]) o[pre + i] = packOne(jamo[k + suf]); }); return o; };
  T.unpackJamo = o => { const j = {}; T.BASE_JAMO.forEach((k, i) => { for (const [pre, suf] of SLOTS) { const v = o && o[pre + i]; if (typeof v === 'string' && v) j[k + suf] = unpackOne(v); } }); return j; };

  // ---------- 오픈 글씨체의 뼈대(중심선) ----------
  const G = 56;
  let scratch = null;
  function scratchCtx() {
    if (!scratch) { const c = document.createElement('canvas'); c.width = c.height = G; scratch = c.getContext('2d', { willReadFrequently: true }); }
    return scratch;
  }
  T.drawWeb = function (ctx, ch, fam, x, y, cell, color) {
    const sc = T.fontInfo(fam).scale;
    ctx.font = `${cell * 0.78 * sc}px ${T.cssFam(fam)}, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
    ctx.fillText(ch, x + cell / 2, y + cell * 0.53);
  };
  // Zhang–Suen 세선화
  function thin(m, W, H) {
    const idx = (x, y) => y * W + x;
    let changed = true; const del = [];
    while (changed) {
      changed = false;
      for (let pass = 0; pass < 2; pass++) {
        del.length = 0;
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          if (!m[idx(x, y)]) continue;
          const p2 = m[idx(x, y - 1)], p3 = m[idx(x + 1, y - 1)], p4 = m[idx(x + 1, y)], p5 = m[idx(x + 1, y + 1)], p6 = m[idx(x, y + 1)], p7 = m[idx(x - 1, y + 1)], p8 = m[idx(x - 1, y)], p9 = m[idx(x - 1, y - 1)];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (B < 2 || B > 6) continue;
          const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
          if (A !== 1) continue;
          if (pass === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue;
          del.push(idx(x, y));
        }
        if (del.length) { changed = true; for (const i of del) m[i] = 0; }
      }
    }
    return m;
  }
  T.thin = thin;
  function maskPts(m, W, H) { const o = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) o.push([(x + 0.5) / W, (y + 0.5) / H]); return o; }
  T.maskPts = maskPts;
  const webCache = new Map();
  T.webPts = function (ch, fam) {
    const k = fam + '|' + ch; let v = webCache.get(k); if (v) return v;
    if (ch === ' ') return [];
    const c = scratchCtx(); c.clearRect(0, 0, G, G); T.drawWeb(c, ch, fam, 0, 0, G, '#000');
    const d = c.getImageData(0, 0, G, G).data, m = new Uint8Array(G * G);
    for (let i = 0; i < G * G; i++) m[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    const sk = thin(m, G, G);
    v = maskPts(sk, G, G); webCache.set(k, v); webCache.set('s|' + k, traceSkeleton(sk, G, G)); return v;
  };
  // 본보기 글씨체의 뼈대를 획으로 이은 것 (융합에서 본보기 쪽 끝 모양으로 쓴다)
  T.webStrokes = function (ch, fam) { T.webPts(ch, fam); return webCache.get('s|' + fam + '|' + ch) || []; };
  const fontDone = new Set();
  T.prepare = async function (spec, text) {
    if (!spec || spec.kind === 'mine') return;
    const fam = spec.family, chars = [...new Set(text.replace(/\s/g, ''))].filter(c => !fontDone.has(fam + c));
    if (!chars.length || !document.fonts) return;
    for (let i = 0; i < chars.length; i += 300) {
      const part = chars.slice(i, i + 300).join('');
      try { await Promise.race([document.fonts.load(`40px ${T.cssFam(fam)}`, part), sleep(8000)]); } catch (e) { /* 기본 글꼴로 그린다 */ }
    }
    chars.forEach(c => fontDone.add(fam + c));
  };

  // ---------- 융합: 내 글씨와 오픈 글씨체 사이를 잇는다 ----------
  // t 가 0 이면 내 글씨 그대로, 1 이면 본보기 글씨체 그대로다.
  //   절반까지는 내 획을 바탕으로 본보기 쪽으로 옮기고 당긴다 (획의 생김새는 내 것).
  //   절반부터는 본보기 획을 바탕으로 내 글씨 쪽으로 당긴다 (획의 짜임은 본보기 것, 100 이면 본보기와 같다).
  function blend(strokes, ref, t, refStrokes) {
    if (!ref.length || !strokes.length || t <= 0) return strokes;
    const nearOf = pts => p => { let bd = 1e9, q = null; for (const r of pts) { const d = (r[0] - p[0]) ** 2 + (r[1] - p[1]) ** 2; if (d < bd) { bd = d; q = r; } } return [q, bd]; };
    const near = nearOf(ref);
    const smooth = (s, n) => { for (let k = 0; k < n && s.length > 2; k++) s = s.map((p, i) => (i === 0 || i === s.length - 1 ? p : [(s[i - 1][0] + 2 * p[0] + s[i + 1][0]) / 4, (s[i - 1][1] + 2 * p[1] + s[i + 1][1]) / 4])); return s; };
    // 글자 전체의 크기와 위치를 본보기 쪽으로 맞춘다 (a 만큼)
    const ub = bbox(strokes), rb = bbox([ref]);
    const aligned = a => { const L = (u, r) => u + (r - u) * a, nx0 = L(ub.x, rb.x), nx1 = L(ub.x + ub.w, rb.x + rb.w), ny0 = L(ub.y, rb.y), ny1 = L(ub.y + ub.h, rb.y + rb.h), sx = (nx1 - nx0) / Math.max(ub.w, 0.03), sy = (ny1 - ny0) / Math.max(ub.h, 0.03); return strokes.map(s => resample(s.map(p => [nx0 + (p[0] - ub.x) * sx, ny0 + (p[1] - ub.y) * sy]), 0.025)); };
    if (t > 0.5 && refStrokes && refStrokes.length) {
      // 본보기 획을 내 글씨(본보기 자리에 맞춘 것) 쪽으로 (1 - t) 만큼 당긴다. 내 글씨에 짝이 없는 먼 부분은 덜 움직인다
      const mine = []; for (const s of aligned(1)) for (const p of s) mine.push(p);
      const nm = nearOf(mine), w = 1 - t;
      return refStrokes.map(s => rdp(smooth(resample(s, 0.025).map(p => { const [q, d] = nm(p), k = w * (d < 0.01 ? 1 : Math.max(0, 1 - (Math.sqrt(d) - 0.1) / 0.15)); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; }), w > 0.02 ? 2 : 0), 0.004));
    }
    const u = t;
    let S = aligned(u);
    // 획마다 통째로 옮기고 늘여서(모양은 그대로) 본보기 획 자리에 앉힌다
    for (let round = 0; round < 2; round++) S = S.map(s => {
      const pr = []; for (const p of s) { const [q, d] = near(p); if (d < 0.04) pr.push([p, q]); }
      if (pr.length < 2) return s;
      const fitAxis = k => {
        let mp = 0, mq = 0; for (const [p, q] of pr) { mp += p[k]; mq += q[k]; } mp /= pr.length; mq /= pr.length;
        let v = 0, c = 0; for (const [p, q] of pr) { v += (p[k] - mp) ** 2; c += (p[k] - mp) * (q[k] - mq); }
        const a = v / pr.length > 0.0004 ? Math.max(0.75, Math.min(1.35, c / v)) : 1; return [a, mq - a * mp];
      };
      const [ax, bx] = fitAxis(0), [ay, by] = fitAxis(1);
      return s.map(p => [p[0] + u * (ax * p[0] + bx - p[0]), p[1] + u * (ay * p[1] + by - p[1])]);
    });
    // 남은 차이는 가까운 뼈대 쪽으로 t 만큼 당기고 떨림을 다듬는다
    return S.map(s => rdp(smooth(s.map(p => { const [q, d] = near(p); return d < 0.02 ? [p[0] + (q[0] - p[0]) * t * 0.6, p[1] + (q[1] - p[1]) * t * 0.6] : p; }), 3), 0.004));
  }
  T.blend = blend;

  // ---------- 글자 얻기·그리기 ----------
  const strokeCache = new Map();
  T.specKey = s => (s.kind === 'web' ? 'w:' + s.family : s.kind === 'mine' ? 'm' : 'b:' + s.family + ':' + s.t);
  T.specName = s => (s.kind === 'web' ? T.fontInfo(s.family).name : s.kind === 'mine' ? '내 글씨체' : `융합 (내 글씨 ${100 - s.t} : ${T.fontInfo(s.family).name} ${s.t})`);
  T.clearGlyphCache = () => strokeCache.clear();
  T.charStrokes = function (ch, spec) {
    if (spec.kind === 'web') return null;
    const F = T.Store && T.Store.font; if (!F) return null;
    const k = T.specKey(spec) + ch; if (strokeCache.has(k)) return strokeCache.get(k);
    let s = baseStrokes(F, ch);
    if (s && !s.length) s = null;
    if (s && spec.kind === 'blend' && T.isHangul(ch)) s = blend(s, T.webPts(ch, spec.family), spec.t / 100, T.webStrokes(ch, spec.family));
    strokeCache.set(k, s); return s;
  };
  const fallbackFam = spec => spec.family || 'Gowun Dodum';
  T.charPts = function (ch, spec) {
    if (ch === ' ') return [];
    const s = T.charStrokes(ch, spec);
    return s ? T.strokePts(s, 0.02) : T.webPts(ch, fallbackFam(spec));
  };
  T.drawStrokes = function (ctx, strokes, x, y, cell, color, w) {
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(1, cell * (w || 0.05)); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of strokes) {
      ctx.beginPath(); ctx.moveTo(x + s[0][0] * cell, y + s[0][1] * cell);
      if (s.length === 1) ctx.lineTo(x + s[0][0] * cell + 0.1, y + s[0][1] * cell);
      for (let i = 1; i < s.length; i++) ctx.lineTo(x + s[i][0] * cell, y + s[i][1] * cell);
      ctx.stroke();
    }
  };
  T.drawChar = function (ctx, ch, spec, x, y, cell, color, alpha) {
    if (ch === ' ') return;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    const s = T.charStrokes(ch, spec);
    if (s) T.drawStrokes(ctx, s, x, y, cell, color); else T.drawWeb(ctx, ch, fallbackFam(spec), x, y, cell, color);
    ctx.restore();
  };

  // ---------- 채점 ----------
  // 정밀도(내가 쓴 선이 본보기 위에 있는가) × 재현율(본보기 획을 빠짐없이 썼는가)
  // 허용 오차(칸 크기 대비): d0 안쪽은 만점, d1 바깥은 0점. 희미한 글씨의 획 안에 머물면 통과하도록 맞췄다
  const TOL = { trace: [0.03, 0.09], blank: [0.04, 0.115], paper: [0.04, 0.115] };
  function nearest(p, set) { let b = 1e9; for (const q of set) { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < b) b = d; } return Math.sqrt(b); }
  T.scoreCell = function (user, target, mode) {
    if (!target.length) return null;
    if (user.length < 3) return 0;
    let u = user;
    if (mode !== 'trace') {
      // 빈 틀·종이: 위치와 크기가 조금 달라도 모양을 보도록 무게중심과 퍼짐을 맞춘다
      const c = pts => { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; };
      const r = (pts, m) => Math.sqrt(pts.reduce((a, p) => a + (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2, 0) / pts.length);
      const cu = c(user), ct = c(target);
      const sc = Math.min(1.3, Math.max(0.77, r(target, ct) / (r(user, cu) || 1)));
      const lim = v => Math.max(-0.18, Math.min(0.18, v));
      const dx = lim(ct[0] - cu[0]), dy = lim(ct[1] - cu[1]);
      u = user.map(p => [cu[0] + dx + (p[0] - cu[0]) * sc, cu[1] + dy + (p[1] - cu[1]) * sc]);
    }
    const [d0, d1] = TOL[mode] || TOL.trace;
    const f = d => (d <= d0 ? 1 : d >= d1 ? 0 : 1 - (d - d0) / (d1 - d0));
    let P = 0, R = 0;
    for (const p of u) P += f(nearest(p, target)); P /= u.length;
    for (const q of target) R += f(nearest(q, u)); R /= target.length;
    return Math.round(100 * P * R);
  };

  // ---------- 폰트 내보내기 (opentype.js) ----------
  function outline(path, pts, hw) {
    const p = []; for (const q of pts) { const l = p[p.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 3) p.push(q); }
    const R = v => Math.round(v);
    if (p.length < 2) {
      const c = p[0] || pts[0];
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, x = R(c[0] + Math.cos(a) * hw), y = R(c[1] + Math.sin(a) * hw); i ? path.lineTo(x, y) : path.moveTo(x, y); }
      path.close(); return;
    }
    const n = p.length, dir = [], L = [], Rr = [];
    for (let i = 0; i < n - 1; i++) { const dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], l = Math.hypot(dx, dy); dir.push([dx / l, dy / l]); }
    for (let i = 0; i < n - 1; i++) {
      const d = dir[i], nx = -d[1] * hw, ny = d[0] * hw;
      if (i > 0) {
        const e = dir[i - 1]; let bx = -e[1] - d[1], by = e[0] + d[0]; const bl = Math.hypot(bx, by);
        if (bl > 0.05) { bx = (bx / bl) * hw; by = (by / bl) * hw; L.push([p[i][0] + bx, p[i][1] + by]); Rr.push([p[i][0] - bx, p[i][1] - by]); }
      }
      L.push([p[i][0] + nx, p[i][1] + ny], [p[i + 1][0] + nx, p[i + 1][1] + ny]);
      Rr.push([p[i][0] - nx, p[i][1] - ny], [p[i + 1][0] - nx, p[i + 1][1] - ny]);
    }
    const cap = (c, d) => { const nx = -d[1], ny = d[0], k = 0.7 * hw; return [[c[0] + d[0] * k + nx * k, c[1] + d[1] * k + ny * k], [c[0] + d[0] * hw, c[1] + d[1] * hw], [c[0] + d[0] * k - nx * k, c[1] + d[1] * k - ny * k]]; };
    const d0 = dir[0], dn = dir[n - 2];
    const all = L.concat(cap(p[n - 1], dn), Rr.reverse(), cap(p[0], [-d0[0], -d0[1]]).reverse());
    all.forEach((q, i) => (i ? path.lineTo(R(q[0]), R(q[1])) : path.moveTo(R(q[0]), R(q[1]))));
    path.close();
  }
  T.buildFont = async function (spec, familyName, onProgress) {
    if (!window.opentype) throw new Error('폰트 도구를 불러오지 못했습니다. 네트워크를 확인하고 새로 고쳐 주세요.');
    const ot = window.opentype;
    const list = ['.', ',', '!', '?'].concat([...'ㄱㄲㄳㄴㄵㄶㄷㄸㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅃㅄㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], [...T.KS2350]);
    if (spec.kind === 'blend') await T.prepare(spec, T.KS2350);
    const glyphs = [new ot.Glyph({ name: '.notdef', unicode: 0, advanceWidth: 600, path: new ot.Path() }), new ot.Glyph({ name: 'space', unicode: 32, advanceWidth: 420, path: new ot.Path() })];
    for (let i = 0; i < list.length; i++) {
      const ch = list[i], s = T.charStrokes(ch, spec); if (!s) continue;
      const path = new ot.Path();
      for (const st of s) outline(path, rdp(st, 0.006).map(q => [q[0] * 1000 - 20, 860 - q[1] * 1000]), 27);
      glyphs.push(new ot.Glyph({ name: 'uni' + ch.charCodeAt(0).toString(16).toUpperCase(), unicode: ch.charCodeAt(0), advanceWidth: Math.round(T.advance(ch) * 960), path }));
      if (i % 120 === 0) { onProgress && onProgress(i / list.length); await sleep(0); }
    }
    const font = new ot.Font({ familyName, styleName: 'Regular', unitsPerEm: 1000, ascender: 880, descender: -120, glyphs });
    onProgress && onProgress(1);
    return font.toArrayBuffer();
  };

  // ---------- A4 연습지 ----------
  const SHEET = { W: 1240, H: 1754, x0: 152, y0: 232, gw: 936, mk: 56, marks: [[86, 236], [1154, 236], [1154, 1690], [86, 1690]] };
  T.SHEET = SHEET;
  // 연습지의 칸 배치. 사진 채점도 같은 함수를 써서 칸 위치를 되찾는다.
  T.sheetLayout = function (sh) {
    const cell = T.SIZES[sh.size].sheet, cols = Math.floor(SHEET.gw / cell), rowsAll = Math.floor(1456 / cell);
    const rows = [], cells = [];
    sh.lines.forEach((line, i) => {
      const r = sh.mode === 'blank' ? i * 2 + 1 : i;
      if (r >= rowsAll) return;
      if (sh.mode === 'blank') rows.push({ r: r - 1, model: true, line });
      rows.push({ r, model: false, line });
      [...line].forEach((ch, c) => { if (ch !== ' ' && c < cols) cells.push({ ch, x: SHEET.x0 + c * cell, y: SHEET.y0 + r * cell }); });
    });
    return { cell, cols, rowsAll, rows, cells };
  };
  T.sheetLines = function (texts, size, mode) {
    const cell = T.SIZES[size].sheet, cols = Math.floor(SHEET.gw / cell), rowsAll = Math.floor(1456 / cell);
    const max = mode === 'blank' ? Math.floor(rowsAll / 2) : rowsAll, lines = [];
    for (let k = 0; lines.length < max && k < 200; k++) {
      let t = texts[k % texts.length];
      const n = [...t].length;
      if (n * 2 + 1 <= cols) { let rep = t; while ([...rep].length + 1 + n <= cols) rep += ' ' + t; t = rep; }
      for (const l of T.wrap(t, cols)) if (lines.length < max) lines.push(l);
    }
    return lines;
  };
  T.wrap = function (text, cols) {
    const ch = [...text.trim()], out = []; let i = 0;
    while (i < ch.length) { while (ch[i] === ' ') i++; if (i >= ch.length) break; out.push(ch.slice(i, i + cols).join('').replace(/\s+$/, '')); i += cols; }
    return out;
  };
  T.renderSheet = function (sh, canvas) {
    const lay = T.sheetLayout(sh), c = canvas.getContext('2d'), cell = lay.cell;
    canvas.width = SHEET.W; canvas.height = SHEET.H;
    c.fillStyle = '#fff'; c.fillRect(0, 0, SHEET.W, SHEET.H);
    c.fillStyle = '#000'; for (const [mx, my] of SHEET.marks) c.fillRect(mx - SHEET.mk / 2, my - SHEET.mk / 2, SHEET.mk, SHEET.mk);
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    c.font = '700 44px ' + T.cssFam('Gowun Batang') + ', serif'; c.fillText('또박또박 손글씨 연습지', SHEET.x0, 104);
    c.font = '24px ' + T.cssFam('Gowun Dodum') + ', sans-serif'; c.fillStyle = '#444';
    c.fillText(`연습지 ${sh.id} · ${T.SIZES[sh.size].name} · ${sh.mode === 'blank' ? '빈 틀에 쓰기' : '희미한 글씨 따라 쓰기'} · ${T.specName(sh.spec)}`, SHEET.x0, 150);
    c.textAlign = 'right'; c.fillText('이름 ____________   날짜 ____________', SHEET.x0 + SHEET.gw, 196);
    c.textAlign = 'center'; c.font = '21px ' + T.cssFam('Gowun Dodum') + ', sans-serif'; c.fillStyle = '#666';
    c.fillText('진한 펜으로 쓰고, 네 모서리의 검은 네모가 모두 보이게 사진을 찍어 올리면 점수를 매겨 줍니다.', SHEET.W / 2, 1738);
    for (const row of lay.rows) {
      const y = SHEET.y0 + row.r * cell;
      for (let k = 0; k < lay.cols; k++) {
        const x = SHEET.x0 + k * cell;
        if (row.model) { c.fillStyle = '#f1f1f1'; c.fillRect(x, y, cell, cell); }
        c.strokeStyle = '#d6d6d6'; c.lineWidth = 2; c.setLineDash([]); c.strokeRect(x, y, cell, cell);
        if (!row.model) { c.strokeStyle = '#e6e6e6'; c.lineWidth = 1.5; c.setLineDash([5, 6]); c.beginPath(); c.moveTo(x + cell / 2, y + 4); c.lineTo(x + cell / 2, y + cell - 4); c.moveTo(x + 4, y + cell / 2); c.lineTo(x + cell - 4, y + cell / 2); c.stroke(); }
        const ch = [...row.line][k];
        if (ch && ch !== ' ') { if (row.model) T.drawChar(c, ch, sh.spec, x, y, cell, '#222', 1); else if (sh.mode === 'trace') T.drawChar(c, ch, sh.spec, x, y, cell, '#d9d9d9', 1); }
      }
    }
    c.setLineDash([]);
  };

  // ---------- 사진 분석 ----------
  T.toGray = function (img, maxSide) {
    const sc = Math.min(1, maxSide / Math.max(img.width, img.height)), W = Math.round(img.width * sc), H = Math.round(img.height * sc);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(img, 0, 0, W, H);
    const d = c.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 151 + d[i * 4 + 2] * 28) >> 8;
    return { g, W, H };
  };
  // 네 모서리의 검은 네모 찾기. 순서: 왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래 (0..1 좌표)
  T.findMarks = function (gray) {
    const st = Math.max(1, Math.round(Math.max(gray.W, gray.H) / 520)), W = Math.floor(gray.W / st), H = Math.floor(gray.H / st);
    const g = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = gray.g[y * st * gray.W + x * st];
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
    const rad = Math.round(W / 10), dark = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xa = Math.max(0, x - rad), xb = Math.min(W, x + rad + 1), ya = Math.max(0, y - rad), yb = Math.min(H, y + rad + 1);
      const mean = (I[yb * (W + 1) + xb] - I[ya * (W + 1) + xb] - I[yb * (W + 1) + xa] + I[ya * (W + 1) + xa]) / ((xb - xa) * (yb - ya));
      if (g[y * W + x] < Math.min(mean * 0.6, 130)) dark[y * W + x] = 1;
    }
    const seen = new Uint8Array(W * H), cand = [], stack = [];
    for (let s = 0; s < W * H; s++) {
      if (!dark[s] || seen[s]) continue;
      let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % W, y = (i / W) | 0; n++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && dark[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
        if (x < W - 1 && dark[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
        if (y > 0 && dark[i - W] && !seen[i - W]) { seen[i - W] = 1; stack.push(i - W); }
        if (y < H - 1 && dark[i + W] && !seen[i + W]) { seen[i + W] = 1; stack.push(i + W); }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, area = W * H;
      if (n < area * 0.00025 || n > area * 0.02 || bw / bh < 0.55 || bw / bh > 1.8 || n / (bw * bh) < 0.65) continue;
      cand.push([sx / n / W, sy / n / H]);
    }
    if (cand.length < 4) return null;
    const pick = f => cand.reduce((a, b) => (f(b) > f(a) ? b : a));
    const m = [pick(p => -p[0] - p[1]), pick(p => p[0] - p[1]), pick(p => p[0] + p[1]), pick(p => -p[0] + p[1])];
    return new Set(m).size === 4 ? m : null;
  };
  function homography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i++) { const [X, Y] = src[i], [x, y] = dst[i]; A.push([X, Y, 1, 0, 0, 0, -x * X, -x * Y, x], [0, 0, 0, X, Y, 1, -y * X, -y * Y, y]); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c] || 1e-12;
      for (let k = c; k < 9; k++) A[c][k] /= d;
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    const h = A.map(r => r[8]);
    return (X, Y) => { const w = h[6] * X + h[7] * Y + 1; return [(h[0] * X + h[1] * Y + h[2]) / w, (h[3] * X + h[4] * Y + h[5]) / w]; };
  }
  // 칸 하나의 잉크 마스크를 사진에서 읽는다 (N×N, 가장자리 pad 칸은 버림)
  function readInk(gray, Hm, x0, y0, cell, N, pad) {
    const v = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const [px, py] = Hm(x0 + ((i + 0.5) / N) * cell, y0 + ((j + 0.5) / N) * cell), x = Math.round(px), y = Math.round(py);
      v[j * N + i] = x >= 0 && y >= 0 && x < gray.W && y < gray.H ? gray.g[y * gray.W + x] : 255;
    }
    const th = Array.from(v).sort((a, b) => a - b)[Math.floor(N * N * 0.85)] * 0.6, m = new Uint8Array(N * N); let n = 0;
    for (let j = pad; j < N - pad; j++) for (let i = pad; i < N - pad; i++) if (v[j * N + i] < th) { m[j * N + i] = 1; n++; }
    return { m, n };
  }
  // 세선화한 마스크를 따라가며 획(꺾은선)으로 바꾼다
  function traceSkeleton(m, W, H) {
    const nb = i => { const x = i % W, y = (i / W) | 0, o = []; for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X]) o.push(Y * W + X); } return o; };
    const seen = new Uint8Array(W * H), paths = [];
    const walk = s => {
      const p = [s]; seen[s] = 1; let cur = s, prev = -1;
      for (;;) {
        const c = nb(cur).filter(i => !seen[i]); if (!c.length) break;
        let nx = c[0];
        if (prev >= 0 && c.length > 1) { const dx = (cur % W) - (prev % W), dy = ((cur / W) | 0) - ((prev / W) | 0); let best = -9; for (const i of c) { const d = ((i % W) - (cur % W)) * dx + (((i / W) | 0) - ((cur / W) | 0)) * dy; if (d > best) { best = d; nx = i; } } }
        seen[nx] = 1; p.push(nx); prev = cur; cur = nx;
      }
      return p;
    };
    for (let i = 0; i < W * H; i++) if (m[i] && !seen[i] && nb(i).length === 1) paths.push(walk(i));
    for (let i = 0; i < W * H; i++) if (m[i] && !seen[i]) { const p = walk(i); const a = nb(p[0]).find(k => seen[k] && !p.includes(k)); if (a != null) p.unshift(a); if (p.length > 6 && nb(p[p.length - 1]).includes(p[0])) p.push(p[0]); paths.push(p); }
    return paths.filter(p => p.length >= Math.max(4, W * 0.07)).map(p => {
      // 픽셀 계단을 두 번 다듬은 뒤 점 수를 줄인다
      let s = p.map(i => [((i % W) + 0.5) / W, (((i / W) | 0) + 0.5) / H]);
      for (let k = 0; k < 2 && s.length > 2; k++) s = s.map((q, i) => (i === 0 || i === s.length - 1 ? q : [(s[i - 1][0] + 2 * q[0] + s[i + 1][0]) / 4, (s[i - 1][1] + 2 * q[1] + s[i + 1][1]) / 4]));
      return rdp(s, 0.006);
    });
  }
  T.traceSkeleton = traceSkeleton;
  // 글씨체 견본지: 자모 24칸. 종이에 쓰고 사진을 올리면 내 글씨체가 된다
  const FS = { cell: 220, cols: 4, x0: 180, y0: 262 };
  T.renderFontSheet = function (canvas) {
    const c = canvas.getContext('2d'); canvas.width = SHEET.W; canvas.height = SHEET.H;
    c.fillStyle = '#fff'; c.fillRect(0, 0, SHEET.W, SHEET.H);
    c.fillStyle = '#000'; for (const [mx, my] of SHEET.marks) c.fillRect(mx - SHEET.mk / 2, my - SHEET.mk / 2, SHEET.mk, SHEET.mk);
    c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.font = '700 44px ' + T.cssFam('Gowun Batang') + ', serif'; c.fillText('또박또박 내 글씨체 견본지', SHEET.x0, 104);
    c.font = '24px ' + T.cssFam('Gowun Dodum') + ', sans-serif'; c.fillStyle = '#444'; c.fillText('칸마다 왼쪽 위에 적힌 글자를 진한 펜으로, 칸을 넉넉히 채워 평소 글씨대로 써 주세요.', SHEET.x0, 150);
    c.textAlign = 'center'; c.font = '21px ' + T.cssFam('Gowun Dodum') + ', sans-serif'; c.fillStyle = '#666'; c.fillText('네 모서리의 검은 네모가 모두 보이게 사진을 찍어 ‘내 글씨체’ 탭에 올려 주세요.', SHEET.W / 2, 1738);
    T.BASE_JAMO.forEach((k, i) => {
      const x = FS.x0 + (i % FS.cols) * FS.cell, y = FS.y0 + Math.floor(i / FS.cols) * FS.cell;
      c.strokeStyle = '#d6d6d6'; c.lineWidth = 2; c.setLineDash([]); c.strokeRect(x, y, FS.cell, FS.cell);
      c.strokeStyle = '#e6e6e6'; c.lineWidth = 1.5; c.setLineDash([5, 6]); c.beginPath(); c.moveTo(x + FS.cell / 2, y + 6); c.lineTo(x + FS.cell / 2, y + FS.cell - 6); c.moveTo(x + 6, y + FS.cell / 2); c.lineTo(x + FS.cell - 6, y + FS.cell / 2); c.stroke();
      c.fillStyle = '#c4c4c4'; c.textAlign = 'left'; c.textBaseline = 'top'; c.font = '20px ' + T.cssFam('Gowun Dodum') + ', sans-serif'; c.fillText(k, x + 7, y + 5);
    });
    c.setLineDash([]);
  };
  // 결과: { jamo: 읽어 낸 자모의 획, missing: 글씨를 찾지 못한 자모 }
  T.readFontSheet = function (gray, marks) {
    const Hm = homography(SHEET.marks, marks), N = 76, jamo = {}, missing = [];
    T.BASE_JAMO.forEach((k, i) => {
      const { m, n } = readInk(gray, Hm, FS.x0 + (i % FS.cols) * FS.cell, FS.y0 + Math.floor(i / FS.cols) * FS.cell, FS.cell, N, 5);
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) m[y * N + x] = 0; // 칸 이름표 자리
      const s = n > N * N * 0.4 ? [] : traceSkeleton(thin(m, N, N), N, N);
      if (s.length) jamo[k] = s; else missing.push(k);
    });
    return { jamo, missing };
  };
  // marks: 사진 픽셀 좌표의 네 모서리. 결과: 칸마다 점수와 잉크 마스크
  T.analyzeSheet = function (sh, gray, marks) {
    const lay = T.sheetLayout(sh), Hm = homography(SHEET.marks, marks), N = 40, out = [];
    for (const cl of lay.cells) {
      const v = new Uint8Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const [px, py] = Hm(cl.x + ((i + 0.5) / N) * lay.cell, cl.y + ((j + 0.5) / N) * lay.cell);
        const x = Math.round(px), y = Math.round(py);
        v[j * N + i] = x >= 0 && y >= 0 && x < gray.W && y < gray.H ? gray.g[y * gray.W + x] : 255;
      }
      const sorted = Array.from(v).sort((a, b) => a - b), bg = sorted[Math.floor(N * N * 0.85)], th = bg * 0.6;
      const m = new Uint8Array(N * N); let n = 0;
      for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) if (v[j * N + i] < th) { m[j * N + i] = 1; n++; }
      const ink = m.slice();
      const user = n > N * N * 0.5 ? [] : maskPts(thin(m, N, N), N, N);
      out.push({ ch: cl.ch, x: cl.x, y: cl.y, ink, N, score: T.scoreCell(user, T.charPts(cl.ch, sh.spec), 'paper') });
    }
    const total = out.length ? Math.round(out.reduce((a, c) => a + c.score, 0) / out.length) : 0;
    return { cells: out, total, cell: lay.cell };
  };
})();
