/* 파일 경로: app/baeumteo/literacy/page.js — 외솔 문해력
   보이는 주소는 /배움터/문해력. 읽기(눈길 읽기)와 쓰기(또박또박)를 한 흐름으로 묶고,
   두 방의 기록을 한 화면에서 돌아본다. 기록은 이 기기에만 있다. */

import styles from './page.module.css';
import Steps from './Steps';
import Record from './Record';

export const metadata = {
  title: '외솔 문해력 · 외솔 배움터',
  description:
    '글을 읽고, 읽은 글을 또박또박 따라 쓰고, 읽기와 쓰기 기록을 한 화면에서 돌아봅니다. 기록은 이 기기에만 남습니다.',
  alternates: { canonical: '/배움터/문해력' },
};

export default function LiteracyPage() {
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.wrap}>
          <h1>외솔 문해력</h1>
          <p>
            글을 읽고, 읽은 글을 손으로 따라 쓰고, 어떻게 읽고 썼는지 돌아봅니다. 외솔 최현배 선생은 말과 글을
            바로 쓰는 일이 곧 생각을 바로 세우는 일이라고 보았습니다.
          </p>
          <p className={styles.small}>
            로그인 없이 씁니다. 별명 하나로 두 방을 함께 쓰고, 기록은 이 기기에만 남습니다. 카메라 영상과 손글씨
            사진은 기기 밖으로 나가지 않습니다. 순위는 없습니다.
          </p>
          <Steps here="home" />
        </div>
      </header>
      <hr className={styles.rule} />

      <div className={styles.wrap}>
        <Record />
      </div>
    </div>
  );
}
