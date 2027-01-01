// 또박또박 — 저장. 배움터의 다른 방처럼 로그인이 없고, 기록은 이 기기에만 남는다.
//   별명        : 배움터 공통 저장(oesol.save.v1)의 nick 을 함께 쓴다 (T.host 가 읽고 쓴다)
//   연습 기록    : oesol.write.v1
//   내 글씨체    : oesol.write.font.v1  (자모 획이라 커서 따로 둔다. 저장 코드에는 들어가지 않는다)
// 두 열쇠는 lib/baeumteo/save.js 의 clearSave() 가 함께 지운다.
(function () {
  const T = (window.T = window.T || {});
  const KEY = 'oesol.write.v1', FONT_KEY = 'oesol.write.font.v1';
  const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } } };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  T.today = today;
  const defaults = () => ({
    v: 1, nick: '', xp: 0, coins: 0, pen: 'pencil', color: 'black', paper: 'note10', stamp: 'good', papers: ['note10'], stamps: ['good'],
    spec: { kind: 'web', family: 'Gowun Batang' }, blend: { family: 'Gowun Batang', t: 50 }, mode: 'trace', size: 'M', set: 'phrase', custom: '', idx: 0,
    hist: [], streak: 0, lastDay: '', day: { d: '', L: 0, M: 0, S: 0, bonus: 0 }, best: {}, chars: 0, sheets: [], hasFont: false, penOnly: false,
  });

  const S = (T.Store = {
    kind: 'local', state: defaults(), font: null, onChange: null,
    /** 이 기기의 기록을 읽는다. 별명은 배움터 공통 저장에서 가져온다 */
    load() {
      let data = null; try { data = JSON.parse(LS.get(KEY)); } catch (e) { data = null; }
      this.state = Object.assign(defaults(), data && typeof data === 'object' ? data : {});
      this.state.nick = (T.host && T.host.getNick()) || '';
      let f = null; try { f = JSON.parse(LS.get(FONT_KEY)); } catch (e) { f = null; }
      this.font = f ? T.unpackJamo(f) : null; this.state.hasFont = !!this.font;
      T.clearGlyphCache();
    },
    setNick(nick) { this.state.nick = nick; if (T.host) T.host.setNick(nick); this.onChange && this.onChange(); },
    _tm: null,
    save() { this.onChange && this.onChange(); clearTimeout(this._tm); this._tm = setTimeout(() => this.flush(), 500); },
    flush() { clearTimeout(this._tm); const body = Object.assign({}, this.state); delete body.nick; LS.set(KEY, JSON.stringify(body)); },
    saveFont(jamo) {
      this.font = jamo; this.state.hasFont = true; T.clearGlyphCache();
      if (!LS.set(FONT_KEY, JSON.stringify(Object.assign({ v: 1, ts: Date.now() }, T.packJamo(jamo)))) && T.toast) T.toast('저장 공간이 모자라 글씨체를 이 기기에 남기지 못했습니다.');
      this.save();
    },
    async saveFile(filename, blob) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 20000); return true;
    },
  });

  // 연습 한 번의 보상을 계산해 상태에 반영한다
  T.reward = function ({ score, chars, size, mode, cpm, paper }) {
    const st = S.state, sz = T.SIZES[size], pass = score >= T.PASS, before = T.levelOf(st.xp);
    let xp = Math.round(chars * (score / 100) * sz.xp * (paper ? 1.5 : 1)), coins = pass ? 8 + Math.floor(chars / 2) : 2;
    const notes = [];
    if (pass) { xp += 10; notes.push('통과 +10'); }
    const fast = pass && cpm && cpm >= sz.cpm; if (fast) { xp += 5; notes.push('빠르기 +5'); }
    const d = today();
    if (st.lastDay !== d) {
      const y = new Date(); y.setDate(y.getDate() - 1);
      const yd = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
      st.streak = st.lastDay === yd ? st.streak + 1 : 1; st.lastDay = d;
    }
    if (st.day.d !== d) st.day = { d, L: 0, M: 0, S: 0, bonus: 0 };
    if (pass) st.day[size]++;
    if (!st.day.bonus && st.day.L && st.day.M && st.day.S) { st.day.bonus = 1; xp += 50; coins += 30; notes.push('세 가지 크기 모두 통과 +50'); }
    st.xp += xp; st.chars += chars;
    const after = T.levelOf(st.xp), up = after > before;
    if (up) coins += 40 * (after - before);
    st.coins += coins;
    const b = st.best[size] || (st.best[size] = { s: 0, cpm: 0 });
    if (score > b.s) b.s = score; if (pass && cpm > b.cpm) b.cpm = cpm;
    st.hist.unshift({ ts: Date.now(), s: score, cpm: cpm || 0, sz: size, m: paper ? 'paper' : mode, n: chars });
    st.hist.length = Math.min(st.hist.length, 40);
    S.save();
    const unlocked = up ? T.PENS.filter(p => p.lv > before && p.lv <= after).map(p => p.name).concat(T.COLORS.filter(c => c.lv > before && c.lv <= after).map(c => c.name + ' 잉크')) : [];
    return { xp, coins, pass, up, level: after, notes, unlocked };
  };
})();
