'use client';

/* 돌아보기. 두 방(눈길 읽기·또박또박)의 기록을 한 화면에 모아 본다. 두 방과 같은 틀(.rv)을 쓴다.
   기록은 두 방이 이 기기에 남긴 것을 읽기만 한다. 여기서 고치거나 서버로 보내지 않는다. */

import { useEffect, useState } from 'react';

import './review.css';
import '../literacy/shell.css';
import { loadSave, LITERACY_KEYS } from '../../../lib/baeumteo/save';

const SIZE_NAME = { L: '큰 글씨', M: '중간 글씨', S: '작은 글씨' };
const MODE_NAME = { trace: '따라 쓰기', blank: '빈 틀', paper: '종이' };
const PASS = 85;

function read(key) {
  try {
    return JSON.parse(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function day(ts) {
  return new Date(ts).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
}

/** 읽기 한 회차의 문제 정답 수. 서술형(ok 가 null)은 세지 않는다 */
function quizScore(quiz) {
  const marked = (quiz || []).filter((q) => q.ok === true || q.ok === false);
  return marked.length ? `${marked.filter((q) => q.ok).length}/${marked.length}` : '—';
}

export default function Review() {
  const [data, setData] = useState(null);

  useEffect(() => {
    const load = () => {
      const reads = (read('eyeread.history') || []).filter((r) => r && r.at).reverse();
      const write = read('oesol.write.v1') || {};
      setData({ nick: loadSave().nick, reads, writes: Array.isArray(write.hist) ? write.hist : [], write });
    };
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  const clearAll = () => {
    if (!window.confirm('이 기기에 있는 읽기·쓰기 기록과 내 글씨체를 모두 지웁니다. 되돌릴 수 없습니다.')) return;
    try {
      for (const key of LITERACY_KEYS) window.localStorage.removeItem(key);
    } catch {
      /* 지울 수 없으면 그대로 둔다 */
    }
    setData((d) => ({ ...d, reads: [], writes: [], write: {} }));
  };

  const reads = data?.reads || [];
  const writes = data?.writes || [];
  const passed = writes.filter((w) => w.s >= PASS).length;
  const avg = writes.length ? Math.round(writes.reduce((sum, w) => sum + w.s, 0) / writes.length) : null;
  const readText = reads.length ? Math.round(reads.reduce((sum, r) => sum + (r.textPct || 0), 0) / reads.length) : null;

  return (
    <div className="rv tb">
      <div className="topbar">
        <a className="home" href="/배움터/문해력" aria-label="외솔 문해력 소개로 돌아가기">‹ 문해력</a>
        <nav className="steps" aria-label="외솔 문해력">
          <a href="/배움터/눈길읽기">읽기</a>
          <a href="/배움터/또박또박">쓰기</a>
          <a href="/배움터/돌아보기" className="on" aria-current="page">돌아보기</a>
        </nav>
        <span className="where">내 기록{data?.nick ? ` · ${data.nick}` : ''}</span>
      </div>
      <div className="rv-body">
      <section className="card">
        <h2>읽기와 쓰기 돌아보기</h2>
        {!data ? (
          <p className="small">기록을 읽는 중입니다.</p>
        ) : !reads.length && !writes.length ? (
          <p className="small">아직 이 기기에 남은 기록이 없습니다. 읽기나 쓰기를 한 번 마치면 여기에 모입니다.</p>
        ) : (
          <>
            <dl className="stats">
              <div><dt>읽은 글</dt><dd>{reads.length}<small>편</small></dd></div>
              <div><dt>글에 머문 눈길</dt><dd>{readText ?? '—'}<small>{readText === null ? '' : '%'}</small></dd></div>
              <div><dt>쓴 글자</dt><dd>{data.write.chars || 0}<small>자</small></dd></div>
              <div><dt>쓰기 평균</dt><dd>{avg ?? '—'}<small>{avg === null ? '' : '점'}</small></dd></div>
              <div><dt>통과</dt><dd>{passed}<small>/{writes.length}번</small></dd></div>
              <div><dt>이어서 쓴 날</dt><dd>{data.write.streak || 0}<small>일</small></dd></div>
            </dl>

            <div className="cols">
              <div>
                <h3>읽기</h3>
                {reads.length ? (
                  <table className="table">
                    <thead><tr><th>날</th><th>글</th><th>글에 머묾</th><th>문제</th></tr></thead>
                    <tbody>
                      {reads.slice(0, 12).map((r, i) => (
                        <tr key={i}>
                          <td>{day(r.at)}</td>
                          <td>{r.title || '제목 없음'}{r.reader ? <small> · {r.reader}</small> : null}{r.sim ? <small> · 체험</small> : null}</td>
                          <td>{r.textPct ?? '—'}%</td>
                          <td>{quizScore(r.quiz)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="small">읽기 기록이 없습니다.</p>
                )}
              </div>
              <div>
                <h3>쓰기</h3>
                {writes.length ? (
                  <table className="table">
                    <thead><tr><th>날</th><th>크기 · 방식</th><th>점수</th><th>빠르기</th></tr></thead>
                    <tbody>
                      {writes.slice(0, 12).map((w, i) => (
                        <tr key={i}>
                          <td>{day(w.ts)}</td>
                          <td>{SIZE_NAME[w.sz] || ''} · {MODE_NAME[w.m] || ''}</td>
                          <td className={w.s >= PASS ? 'pass' : ''}>{w.s}점{w.s >= PASS ? ' 통과' : ''}</td>
                          <td>{w.cpm ? `분당 ${w.cpm}자` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="small">쓰기 기록이 없습니다.</p>
                )}
              </div>
            </div>
            <p className="small">
              최근 12번씩만 보입니다. 읽기의 자세한 결과와 CSV는 눈길 읽기에서, 쓰기의 자세한 기록은 또박또박의
              「기록」에서 봅니다. 여러 학생이 한 태블릿을 쓰면 기록이 섞이므로, 읽기의 「읽는 사람」 칸에 번호를 적어 두세요.
            </p>
            <button type="button" className="btn ghost clear" onClick={clearAll}>이 기기의 읽기·쓰기 기록 지우기</button>
          </>
        )}
      </section>
      </div>
    </div>
  );
}
