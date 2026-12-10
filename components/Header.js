"use client";

import { useState, useEffect } from "react";
import Link from 'next/link';
import Image from 'next/image';
import styles from './Header.module.css';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import TierBadge from './TierBadge';
import { FiChrome } from 'react-icons/fi';

export default function Header() {
  // 로그인 화면·본문과 같은 클라이언트를 써야 쿠키에 든 세션을 읽는다.
  // (lib/supabaseClient 는 localStorage 를 봐서 로그인해도 늘 로그아웃으로 보였다)
  const supabase = createClientComponentClient();
  const [user, setUser] = useState(null);

  useEffect(() => {
    // 세션 정보 확인
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setUser(session?.user ?? null);
    };
    checkUser();

    // 로그인 상태 변화 실시간 감지
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
      }
    );
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      await supabase.auth.signOut();
      // 로그아웃 후에는 자동으로 상태가 업데이트 되어 헤더가 변경됩니다.
    }
  };

  return (
    <header className={styles.header}>
      <div className={styles.wrapper}>
        {/* 메인 로고 (클릭 시 홈으로) */}
        <Link href="/">
          <Image 
            src="/images/logo-woori-ai.svg" 
            alt="우리아이 로고"
            width={180}
            height={50}
            className={styles.logo}
            priority
          />
        </Link>
        
        {/* 우측: 배움터로 가는 길 + 로그인/로그아웃 */}
        <div className={styles.authContainer}>
          {/* 배움터는 자기 껍데기를 쓰므로, 들어가는 길은 여기 하나뿐이다 */}
          <Link href="/배움터" className={styles.navLink}>외솔 배움터</Link>

          {/* 크롬 웹 스토어 설치 — 확장프로그램은 컴퓨터 크롬용이라 좁은 화면에서는 숨긴다 */}
          <a
            id="ext-install-link"
            href="https://chromewebstore.google.com/detail/bgdcghlbioommfmpnoaebbcfcajbnlnp"
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.navLink} ${styles.extLink}`}
            title="보고 있는 누리집을 단추 한 번으로 한글 주소로 줄이는 크롬 확장프로그램"
          >
            <FiChrome size={17} aria-hidden="true" />
            크롬에 추가
          </a>

          {user ? (
            <>
              {/* 로그인 상태: 대시보드 이동 및 로그아웃 버튼 */}
              <TierBadge user={user} />
              <Link href="/dashboard" className={styles.myUrlButton}>나의 URL</Link>
              <button onClick={handleLogout} className={styles.logoutButton}>로그아웃</button>
            </>
          ) : (
            <>
              {/* 로그아웃 상태: 전용 로그인 페이지(/login)로 이동하는 버튼으로 통일 */}
              <Link href="/login" className={styles.myUrlButton} style={{ textDecoration: 'none' }}>
                선생님 로그인
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}