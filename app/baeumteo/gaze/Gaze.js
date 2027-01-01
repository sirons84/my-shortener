'use client';

/* 눈길 읽기의 뼈대. 화면을 움직이는 일은 engine.js 가 맡는다.

   여기서는 상태를 두지 않는다. 한 번 그린 뒤 리액트가 다시 그릴 일이 없어야
   engine.js 가 바꿔 놓은 화면이 지워지지 않는다. */

import { useEffect, useRef } from 'react';

import './gaze.css';
import '../literacy/shell.css';
import { mount } from './engine';
import config from '../../../data/games/gaze.json';
import { loadSave, READ_TO_WRITE_KEY } from '../../../lib/baeumteo/save';

export default function Gaze() {
  const root = useRef(null);

  useEffect(() => mount(root.current, { passages: config.passages, nick: loadSave().nick, handoffKey: READ_TO_WRITE_KEY }), []);

  return (
    <div ref={root} className="gz">
      {/* 또박또박과 같은 윗줄. 읽기·보정·문제 화면에서는 가려진다 */}
      <div className="topbar">
        <a className="home" href="/배움터/문해력" aria-label="외솔 문해력 소개로 돌아가기">‹ 문해력</a>
        <nav className="steps" aria-label="외솔 문해력">
          <a href="/배움터/눈길읽기" className="on" aria-current="page">읽기</a>
          <a href="/배움터/또박또박">쓰기</a>
          <a href="/배움터/돌아보기">돌아보기</a>
        </nav>
        <span className="where">눈길 읽기</span>
        <span className="note">카메라 영상은 이 기기 안에서만 쓰이고 저장하지 않습니다</span>
      </div>
      {/* 1. 준비 */}
      <section id="gz-s-setup" className="screen active">
        <div className="panel">
              <h2>읽을 글 준비 <em>선생님이 맞춰 둡니다</em></h2>

          <label className="field"><span>읽는 사람 <em>(선택)</em></span>
            <input id="gz-reader" type="text" autoComplete="off" placeholder="예: 3번" />
          </label>
          <label className="field"><span>글 고르기</span>
            <select id="gz-passage" defaultValue="" />
          </label>
          <label className="field"><span>글 제목</span>
            <input id="gz-title" type="text" autoComplete="off" />
          </label>
          <label className="field"><span>글 본문 <em>(빈 줄로 문단을 나눕니다)</em></span>
            <textarea id="gz-body" rows={10}></textarea>
          </label>

          <div className="field"><span>내용 확인 문제 <em>(읽은 뒤에 풉니다. 쓰지 않을 문제는 비워 두세요)</em></span>
            <div id="gz-quiz-edit" className="quiz-edit"></div>
          </div>

          <div className="row">
            <div className="field"><span>글자 크기</span>
              <div className="seg" id="gz-fontsize">
                <button type="button" data-v="20">보통</button>
                <button type="button" data-v="24" className="on">크게</button>
                <button type="button" data-v="28">아주 크게</button>
              </div>
            </div>
            <label className="check"><input id="gz-showdot" type="checkbox" /> 읽는 동안 시선 점 보이기 <em>(확인용)</em></label>
          </div>

          <div className="actions">
            <button id="gz-btn-start" className="primary">카메라 켜고 시작</button>
            <button id="gz-btn-last" className="ghost" hidden>지난 기록 보기</button>
            <button id="gz-btn-hist" className="ghost" hidden></button>
          </div>
          <p className="hint">태블릿은 거치대에 세워 두고, 눈에서 30~45cm 거리에서 사용하세요. 얼굴 쪽이 밝아야 잘 됩니다.
            <a href="?sim=1" id="gz-simlink">카메라 없이 체험하기</a></p>
        </div>
      </section>

      {/* 2. 카메라 확인 */}
      <section id="gz-s-camera" className="screen">
        <div className="panel narrow">
          <h2>얼굴 위치 맞추기</h2>
          <div className="camwrap">
            <video id="gz-video" playsInline muted />
            <div className="oval"></div>
          </div>
          <p id="gz-cam-status" className="status">카메라를 준비하는 중…</p>
          <ul className="tips">
            <li>얼굴이 타원 안에 들어오게 앉습니다.</li>
            <li>다음 단계에서 화면에 나타나는 점을 <b>눈으로만</b> 따라봅니다.</li>
            <li>보정이 끝난 뒤에는 태블릿과 자세를 되도록 그대로 둡니다.</li>
          </ul>
          <div className="actions">
            <button id="gz-btn-calib" className="primary" disabled>보정 시작</button>
            <button className="ghost" data-go="setup">뒤로</button>
          </div>
        </div>
      </section>

      {/* 3. 보정 */}
      <section id="gz-s-calib" className="screen dark">
        <p id="gz-calib-msg" className="calib-msg"></p>
        <div id="gz-calib-dot" className="calib-dot"><i></i></div>
        <div id="gz-calib-done" className="panel narrow" hidden>
          <h2>보정 결과</h2>
          <p id="gz-calib-score" className="score"></p>
          <p id="gz-calib-note" className="hint"></p>
          <div className="actions">
            <button id="gz-btn-read" className="primary">읽기 시작</button>
            <button id="gz-btn-recalib" className="ghost">다시 보정</button>
          </div>
        </div>
      </section>

      {/* 4. 읽기 */}
      <section id="gz-s-read" className="screen paper">
        <div id="gz-track-led" className="led" title="추적 상태"></div>
        <div id="gz-toast" className="toast" hidden></div>
        <article id="gz-article" className="article"></article>
        <div className="read-end">
          <button id="gz-btn-finish" className="primary">다 읽었어요</button>
        </div>
        <div id="gz-gaze-dot" className="gaze-dot" hidden></div>
      </section>

      {/* 4-2. 내용 확인 문제 */}
      <section id="gz-s-quiz" className="screen paper">
        <div className="quiz">
          <h1>내용 확인 문제</h1>
          <p className="hint">글은 다시 볼 수 없어요. 기억나는 대로 답해 보세요.</p>
          <div id="gz-quiz-body"></div>
          <button id="gz-btn-submit" className="primary">다 풀었어요</button>
        </div>
      </section>

      {/* 5. 결과 */}
      <section id="gz-s-result" className="screen">
        <div className="panel wide">
          <div className="result-head">
            <div>
              <h1 id="gz-r-title"></h1>
              <p id="gz-r-meta" className="hint"></p>
            </div>
            <div className="actions tight">
              <button id="gz-btn-replay" className="ghost">시선 다시 보기</button>
              <button id="gz-btn-csv" className="ghost">시선 기록 CSV</button>
              <button id="gz-btn-csv2" className="ghost">문단·문제 요약 CSV</button>
              <button id="gz-btn-write" className="ghost">이 글 따라 쓰기</button>
              <button id="gz-btn-new" className="primary">새로 읽기</button>
            </div>
          </div>

          <div id="gz-r-stats" className="stats"></div>

          <h2>읽기 흐름</h2>
          <p className="hint">가로는 시간, 세로는 글의 위치(위→아래)입니다. 선이 오른쪽 아래로 내려가면 순서대로 읽은 것이고, 위로 튀면 되돌아가 읽은 것입니다. 회색 띠는 글을 보지 않은 구간입니다.</p>
          <canvas id="gz-r-chart" className="chart"></canvas>

          <h2>문단별 머문 시간</h2>
          <div id="gz-r-paras" className="paras"></div>

          <div id="gz-r-quiz-sec" hidden>
            <h2>내용 확인 문제</h2>
            <p className="hint">문제마다 답의 근거가 되는 문단에 시선이 얼마나 머물렀는지 함께 보여 줍니다.</p>
            <div id="gz-r-quiz" className="rquiz"></div>
          </div>

          <h2>줄별 시선 분포</h2>
          <p className="hint">색이 진할수록 시선이 오래 머문 줄입니다. ‘시선 다시 보기’를 누르면 시선이 지나간 길이 선으로 이어져 쌓입니다. 카메라 방식은 위아래로 1~2줄쯤 오차가 있으므로, 줄 단위는 참고용으로 보고 문단 단위로 판단하세요.</p>
          <div className="heatwrap">
            <article id="gz-r-article" className="article"></article>
            <canvas id="gz-replay-trail" className="trail"></canvas>
            <div id="gz-replay-dot" className="gaze-dot" hidden></div>
          </div>
        </div>
      </section>

      <div id="gz-loading" className="loading" hidden><div className="spin"></div><p id="gz-loading-msg">불러오는 중…</p></div>
    </div>
  );
}
