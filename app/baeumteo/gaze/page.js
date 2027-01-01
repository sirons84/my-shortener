/* 파일 경로: app/baeumteo/gaze/page.js — 눈길 읽기 (문해력)
   보이는 주소는 /배움터/눈길읽기. 미들웨어가 이 경로로 넘긴다.
   앞 카메라를 쓰는 유일한 방이라, 미들웨어가 이 주소에만 카메라 권한을 열어 준다.
   영상은 기기 안에서만 처리하고 서버로 보내지 않는다. */

import styles from './page.module.css';
import Gaze from './Gaze';

export const metadata = {
  title: '눈길 읽기 · 외솔 배움터',
  description:
    '글을 읽는 동안 앞 카메라로 눈길을 따라가 어느 문단을 얼마나 읽었는지 살피고, 읽은 뒤 내용 확인 문제를 풉니다. 영상은 기기 밖으로 나가지 않습니다.',
  alternates: { canonical: '/배움터/눈길읽기' },
};

export default function GazePage() {
  // 방 전체가 패드 화면을 덮는다(gaze.css 의 .gz). 배움터 머리글은 두지 않고 준비 화면을 먼저 보인다.
  return (
    <div className={styles.page}>
      <h1 className={styles.hidden}>눈길 읽기</h1>
      <Gaze />
    </div>
  );
}
