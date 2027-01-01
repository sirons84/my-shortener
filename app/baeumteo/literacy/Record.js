'use client';

/* 외솔 문해력 첫 화면의 몸. 두 걸음(읽기·쓰기)으로 가는 길과, 두 방의 기록을 모아 본다.
   기록은 두 방이 이 기기에 남긴 것을 읽기만 한다. 여기서 고치거나 서버로 보내지 않는다. */

import Link from 'next/link';
import { useEffect, useState } from 'react';

import styles from './page.module.css';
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

export default function Record() {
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
    <div className={styles.body}>
      <section className={styles.ways} aria-label="두 걸음">
        <Link href="/배움터/눈길읽기" className={styles.way}>
          <span className={styles.no}>1</span>
          <h2>읽기 <em>눈길 읽기</em></h2>
          <p>글을 읽는 동안 앞 카메라로 눈길을 따라가, 어느 문단을 얼마나 읽었는지 살핍니다. 읽은 뒤 내용 확인 문제를 풉니다.</p>
          <span className={styles.go}>읽으러 가기</span>
        </Link>
        <Link href="/배움터/또박또박" className={styles.way}>
          <span className={styles.no}>2</span>
          <h2>쓰기 <em>또박또박</em></h2>
          <p>읽은 글이나 고른 글을 칸 공책 위에 따라 씁니다. 본보기와 닮은 정도와 빠르기를 알려 주고, 85점을 넘기면 통과입니다.</p>
          <span className={styles.go}>쓰러 가기</span>
        </Link>
      </section>
      <p className={styles.small}>
        읽기를 마치면 결과 화면의 「이 글 따라 쓰기」로 읽은 글을 그대로 쓰기에 가져갈 수 있습니다.
      </p>

      <section id="record" className={styles.record}>
        <h2>내 기록 {data?.nick ? <em>{data.nick}</em> : null}</h2>
        {!data ? (
          <p className={styles.small}>기록을 읽는 중입니다.</p>
        ) : !reads.length && !writes.length ? (
          <p className={styles.small}>아직 이 기기에 남은 기록이 없습니다. 읽기나 쓰기를 한 번 마치면 여기에 모입니다.</p>
        ) : (
          <>
            <dl className={styles.stats}>
              <div><dt>읽은 글</dt><dd>{reads.length}<small>편</small></dd></div>
              <div><dt>글에 머문 눈길</dt><dd>{readText ?? '—'}<small>{readText === null ? '' : '%'}</small></dd></div>
              <div><dt>쓴 글자</dt><dd>{data.write.chars || 0}<small>자</small></dd></div>
              <div><dt>쓰기 평균</dt><dd>{avg ?? '—'}<small>{avg === null ? '' : '점'}</small></dd></div>
              <div><dt>통과</dt><dd>{passed}<small>/{writes.length}번</small></dd></div>
              <div><dt>이어서 쓴 날</dt><dd>{data.write.streak || 0}<small>일</small></dd></div>
            </dl>

            <div className={styles.cols}>
              <div>
                <h3>읽기</h3>
                {reads.length ? (
                  <table className={styles.table}>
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
                  <p className={styles.small}>읽기 기록이 없습니다.</p>
                )}
              </div>
              <div>
                <h3>쓰기</h3>
                {writes.length ? (
                  <table className={styles.table}>
                    <thead><tr><th>날</th><th>크기 · 방식</th><th>점수</th><th>빠르기</th></tr></thead>
                    <tbody>
                      {writes.slice(0, 12).map((w, i) => (
                        <tr key={i}>
                          <td>{day(w.ts)}</td>
                          <td>{SIZE_NAME[w.sz] || ''} · {MODE_NAME[w.m] || ''}</td>
                          <td className={w.s >= PASS ? styles.pass : ''}>{w.s}점{w.s >= PASS ? ' 통과' : ''}</td>
                          <td>{w.cpm ? `분당 ${w.cpm}자` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className={styles.small}>쓰기 기록이 없습니다.</p>
                )}
              </div>
            </div>
            <p className={styles.small}>
              최근 12번씩만 보입니다. 읽기의 자세한 결과와 CSV는 눈길 읽기에서, 쓰기의 자세한 기록은 또박또박의
              「기록」에서 봅니다. 여러 학생이 한 태블릿을 쓰면 기록이 섞이므로, 읽기의 「읽는 사람」 칸에 번호를 적어 두세요.
            </p>
            <button type="button" className={styles.clear} onClick={clearAll}>이 기기의 읽기·쓰기 기록 지우기</button>
          </>
        )}
      </section>
    </div>
  );
}
