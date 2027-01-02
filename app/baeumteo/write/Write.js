'use client';

/* 또박또박의 뼈대. 화면을 움직이는 일은 lib/app.js 가 맡는다.

   눈길 읽기와 같은 까닭으로 여기에는 상태가 없다. 획을 긋는 동안 리액트가 다시 그리면
   쓰던 칸이 지워진다. lib/ 의 파일들은 window 를 바로 쓰는 옛 방식 스크립트라
   서버에서는 읽지 않고, 화면이 뜬 뒤에 차례로 불러온다. */

import { useEffect, useRef } from 'react';
import { Gaegu, Gowun_Batang, Gowun_Dodum, Hi_Melody, Nanum_Myeongjo, Nanum_Pen_Script } from 'next/font/google';

import './write.css';
import '../literacy/shell.css';
import { loadSave, writeSave } from '../../../lib/baeumteo/save';
import { checkNick } from '../../../lib/baeumteo/nick';

// 본보기 글씨체. 학교망에서 밖의 글꼴 서버가 막혀도 되도록 사이트에 함께 싣는다.
// 한글 글꼴은 글자 묶음별로 나뉘어 있어, 쓰는 글자의 조각만 내려받는다.
// (next/font 는 설정을 글자 그대로 적어야 해서 여섯 줄을 되풀이한다.)
const gowunBatang = Gowun_Batang({ weight: ['400', '700'], display: 'swap', preload: false });
const nanumMyeongjo = Nanum_Myeongjo({ weight: ['400', '700'], display: 'swap', preload: false });
const gowunDodum = Gowun_Dodum({ weight: '400', display: 'swap', preload: false });
const nanumPen = Nanum_Pen_Script({ weight: '400', display: 'swap', preload: false });
const gaegu = Gaegu({ weight: ['400', '700'], display: 'swap', preload: false });
const hiMelody = Hi_Melody({ weight: '400', display: 'swap', preload: false });

const FONT_CSS = {
  'Gowun Batang': gowunBatang.style.fontFamily,
  'Nanum Myeongjo': nanumMyeongjo.style.fontFamily,
  'Gowun Dodum': gowunDodum.style.fontFamily,
  'Nanum Pen Script': nanumPen.style.fontFamily,
  'Gaegu': gaegu.style.fontFamily,
  'Hi Melody': hiMelody.style.fontFamily,
};

// 눈길 읽기가 「이 글 따라 쓰기」로 넘겨주는 글 (lib/baeumteo/save.js 의 READ_TO_WRITE_KEY 와 같은 값)
const HANDOFF = 'oesol.read2write';

function takeHandoff() {
  try {
    const raw = sessionStorage.getItem(HANDOFF);
    if (!raw) return null;
    sessionStorage.removeItem(HANDOFF);
    const got = JSON.parse(raw);
    return got && Array.isArray(got.sentences) && got.sentences.length ? got : null;
  } catch {
    return null;
  }
}

export default function Write() {
  const root = useRef(null);

  useEffect(() => {
    let cleanup = null;
    let gone = false;
    (async () => {
      const [ot, pdf] = await Promise.all([import('opentype.js'), import('jspdf')]);
      window.opentype = ot.default || ot;
      window.jspdf = pdf;
      await import('./lib/data');
      await import('./lib/ks2350');
      await import('./lib/engine');
      await import('./lib/store');
      await import('./lib/app');
      if (gone) return;
      const T = window.T;
      T.FONT_CSS = FONT_CSS;
      // 별명은 배움터의 다른 방과 같은 저장을 쓴다
      T.host = {
        getNick: () => loadSave().nick,
        setNick: (nick) => writeSave({ ...loadSave(), nick }),
        checkNick,
      };
      cleanup = T.mount(root.current, { read: takeHandoff() });
    })();
    return () => {
      gone = true;
      if (cleanup) cleanup();
    };
  }, []);

  return (
    <div ref={root} className="tb">
      {/* 패드 한 화면을 통째로 쓴다. 배움터 머리와 바닥은 가리고, 돌아가는 길만 이 줄에 둔다 */}
      <div className="topbar">
        <a className="home" href="/배움터/문해력" aria-label="외솔 문해력 소개로 돌아가기">‹ 문해력</a>
        <nav className="steps" aria-label="외솔 문해력">
          <a href="/배움터/눈길읽기">읽기</a>
          <a href="/배움터/또박또박" className="on" aria-current="page">쓰기</a>
          <a href="/배움터/돌아보기">돌아보기</a>
        </nav>
        <span className="where">또박또박</span>
        <nav className="tabs" aria-label="또박또박 화면">
          <a href="#practice">연습</a>
          <a href="#order">획순</a>
          <a href="#myfont">내 글씨체</a>
          <a href="#paper">종이</a>
          <a href="#posture">자세</a>
          <a href="#shop">꾸미기</a>
          <a href="#record">기록</a>
        </nav>
        <div id="me" className="me"></div>
      </div>
      <div id="view" className="view"></div>
      <div id="modal" className="modal"></div>
      <div id="toast" className="toast" role="status"></div>
    </div>
  );
}
