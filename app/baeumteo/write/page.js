/* 파일 경로: app/baeumteo/write/page.js — 또박또박 (문해력 · 쓰기)
   보이는 주소는 /배움터/또박또박. 미들웨어가 이 경로로 넘긴다.
   「눈길 읽기」와 짝이다. 읽은 글을 이 방으로 넘겨 따라 쓸 수 있다.
   기록과 내 글씨체는 이 기기에만 남고 서버로 보내는 것은 없다. */

import styles from './page.module.css';
import Write from './Write';

export const metadata = {
  title: '또박또박 · 외솔 배움터',
  description:
    '칸 공책 위에 본보기 글씨를 따라 쓰면 닮은 정도와 빠르기를 알려 줍니다. 내 글씨로 글씨체를 만들고, A4 연습지를 뽑아 종이에 쓴 글씨도 사진으로 살펴봅니다. 기록은 이 기기에만 남습니다.',
  alternates: { canonical: '/배움터/또박또박' },
};

export default function WritePage() {
  // 방 전체가 패드 화면을 덮는다(write.css 의 .tb). 머리글은 두지 않고, 쓰는 자리를 먼저 보인다.
  return (
    <div className={styles.page}>
      <h1 className={styles.hidden}>또박또박</h1>
      <Write />
    </div>
  );
}
