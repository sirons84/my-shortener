/* 파일 경로: app/baeumteo/write/page.js — 또박또박 (문해력 · 쓰기)
   보이는 주소는 /배움터/또박또박. 미들웨어가 이 경로로 넘긴다.
   「눈길 읽기」와 짝이다. 읽은 글을 이 방으로 넘겨 따라 쓸 수 있다.
   기록과 내 글씨체는 이 기기에만 남고 서버로 보내는 것은 없다. */

import styles from './page.module.css';
import Write from './Write';
import Steps from '../literacy/Steps';

export const metadata = {
  title: '또박또박 · 외솔 배움터',
  description:
    '칸 공책 위에 본보기 글씨를 따라 쓰면 닮은 정도와 빠르기를 알려 줍니다. 내 글씨로 글씨체를 만들고, A4 연습지를 뽑아 종이에 쓴 글씨도 사진으로 살펴봅니다. 기록은 이 기기에만 남습니다.',
  alternates: { canonical: '/배움터/또박또박' },
};

export default function WritePage() {
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.wrap}>
          <h1>또박또박</h1>
          <p>
            한 칸에 한 글자, 본보기 글씨를 따라 씁니다. 다 쓰면 본보기와 얼마나 닮았는지, 얼마나 빨리 썼는지 알려
            줍니다. 85점을 넘기면 통과입니다. 「눈길 읽기」에서 읽은 글을 가져와 따라 쓸 수도 있습니다.
          </p>
          <p className={styles.small}>
            기록과 내 글씨체는 이 기기에만 남고 서버로 보내지 않습니다. 종이에 쓴 글씨 사진도 기기 안에서만
            살펴봅니다. 태블릿 펜으로 쓸 때는 「펜만 인식」을 켜세요. 순위는 없습니다.
          </p>
          <Steps here="write" />
        </div>
      </header>
      <hr className={styles.rule} />

      <div className={styles.wrap}>
        <Write />
      </div>
    </div>
  );
}
