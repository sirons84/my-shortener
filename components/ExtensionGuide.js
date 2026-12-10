"use client";

/* 파일 경로: components/ExtensionGuide.js
   첫 화면에 들어오면 화면을 흐리게 하고, 위 메뉴의 「크롬에 추가」만 밝혀
   크롬 확장프로그램 설치와 쓰는 법을 알려 주는 안내(코치 마크).

   - 다시 보지 않기: 이 브라우저에서 더 띄우지 않는다
   - 오늘 보지 않기: 오늘 하루만 띄우지 않는다
   - 닫기: 이번만 닫는다 (다음에 들어오면 다시 뜬다)
   확장프로그램은 컴퓨터 크롬용이라, 위 메뉴에 링크가 보일 때만 띄운다. */

import { useCallback, useEffect, useRef, useState } from "react";
import { FiChrome, FiX } from "react-icons/fi";
import styles from "./ExtensionGuide.module.css";

export const EXT_STORE_URL =
  "https://chromewebstore.google.com/detail/bgdcghlbioommfmpnoaebbcfcajbnlnp";
export const EXT_LINK_ID = "ext-install-link";

const KEY_NEVER = "oesol-ext-guide-never";
const KEY_TODAY = "oesol-ext-guide-hide-day";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // 저장소를 못 쓰는 브라우저에서는 그냥 매번 보여 준다
  }
}

function write(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 저장하지 못해도 닫기는 된다 */
  }
}

export default function ExtensionGuide() {
  const [open, setOpen] = useState(false);
  const [hole, setHole] = useState(null); // 밝혀 줄 자리 {top,left,width,height}
  const cardRef = useRef(null);

  const measure = useCallback(() => {
    const el = document.getElementById(EXT_LINK_ID);
    const r = el?.getBoundingClientRect();
    // 좁은 화면에서는 링크가 숨겨져 크기가 0이다 → 안내도 닫는다
    if (!r || r.width === 0) {
      setOpen(false);
      return;
    }
    const pad = 6;
    setHole({
      top: r.top - pad,
      left: r.left - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
  }, []);

  useEffect(() => {
    if (read(KEY_NEVER) === "1" || read(KEY_TODAY) === today()) return;
    // 머리말이 그려진 뒤에 자리를 잰다
    const t = setTimeout(() => {
      const el = document.getElementById(EXT_LINK_ID);
      if (!el || el.getBoundingClientRect().width === 0) return;
      window.scrollTo(0, 0);
      measure();
      setOpen(true);
    }, 600);
    return () => clearTimeout(t);
  }, [measure]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("keydown", onKey);
    cardRef.current?.focus();
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, measure]);

  if (!open || !hole) return null;

  const close = () => setOpen(false);
  const hideToday = () => {
    write(KEY_TODAY, today());
    close();
  };
  const hideForever = () => {
    write(KEY_NEVER, "1");
    close();
  };

  // 카드는 밝힌 자리 바로 아래, 오른쪽 끝을 맞춰 둔다
  const cardStyle = {
    top: hole.top + hole.height + 16,
    right: Math.max(16, window.innerWidth - (hole.left + hole.width)),
  };

  return (
    <div className={styles.layer}>
      {/* 바깥을 누르면 닫힌다 */}
      <div className={styles.backdrop} onClick={close} aria-hidden="true" />
      {/* 밝혀 주는 자리: 바깥으로 큰 그림자를 드리워 나머지를 흐리게 한다 */}
      {/* 밝힌 자리 자체도 설치 링크다: 안내가 떠 있어도 「크롬에 추가」를 누를 수 있다 */}
      <a
        className={styles.hole}
        style={hole}
        href={EXT_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={close}
        aria-label="크롬에 추가 (크롬 웹 스토어 열기)"
      />

      <section
        ref={cardRef}
        className={styles.card}
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ext-guide-title"
        tabIndex={-1}
      >
        <button type="button" className={styles.x} onClick={close} aria-label="닫기">
          <FiX size={20} />
        </button>

        <p className={styles.kicker}>크롬 확장프로그램이 나왔습니다</p>
        <h2 id="ext-guide-title" className={styles.title}>
          보고 있는 누리집을 바로 한글 주소로
        </h2>

        <h3 className={styles.sub}>설치</h3>
        <ol className={styles.list}>
          <li>위 메뉴의 <strong>「크롬에 추가」</strong>를 누릅니다.</li>
          <li>크롬 웹 스토어에서 <strong>「Chrome에 추가」</strong>를 누릅니다.</li>
          <li>주소창 옆 퍼즐 조각에서 외솔.한국을 <strong>고정</strong>해 둡니다.</li>
        </ol>

        <h3 className={styles.sub}>쓰는 법 (셋 중 편한 것)</h3>
        <ul className={styles.list}>
          <li>줄이고 싶은 누리집에서 <strong>외솔.한국 아이콘</strong>을 누릅니다.</li>
          <li>단축키 <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> 를 누릅니다.</li>
          <li>화면이나 링크를 <strong>오른쪽 클릭</strong>하고 「외솔.한국 주소로 줄이기」를 고릅니다.</li>
        </ul>

        <a
          className={styles.install}
          href={EXT_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={close}
        >
          <FiChrome size={18} aria-hidden="true" />
          크롬 웹 스토어에서 설치
        </a>

        <div className={styles.actions}>
          <button type="button" onClick={hideForever}>다시 보지 않기</button>
          <button type="button" onClick={hideToday}>오늘 보지 않기</button>
          <button type="button" onClick={close}>닫기</button>
        </div>
      </section>
    </div>
  );
}
