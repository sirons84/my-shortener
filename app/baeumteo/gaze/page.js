/* 파일 경로: app/baeumteo/gaze/page.js — 눈길 읽기 (문해력)
   보이는 주소는 /배움터/눈길읽기. 미들웨어가 이 경로로 넘긴다.
   앞 카메라를 쓰는 유일한 방이라, 미들웨어가 이 주소에만 카메라 권한을 열어 준다.
   영상은 기기 안에서만 처리하고 서버로 보내지 않는다. */

import styles from './page.module.css';
import Gaze from './Gaze';
import Steps from '../literacy/Steps';

export const metadata = {
  title: '눈길 읽기 · 외솔 배움터',
  description:
    '글을 읽는 동안 앞 카메라로 눈길을 따라가 어느 문단을 얼마나 읽었는지 살피고, 읽은 뒤 내용 확인 문제를 풉니다. 영상은 기기 밖으로 나가지 않습니다.',
  alternates: { canonical: '/배움터/눈길읽기' },
};

export default function GazePage() {
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.wrap}>
          <h1>눈길 읽기</h1>
          <p>
            글을 읽는 동안 태블릿 앞 카메라로 눈길을 따라가, 어느 문단을 얼마나 읽었는지 살핍니다. 다 읽은 뒤에는
            내용 확인 문제를 풀고, 답의 근거가 된 문단에 눈길이 얼마나 머물렀는지 함께 봅니다.
          </p>
          <p className={styles.small}>
            카메라 영상은 이 기기 안에서만 쓰이고 저장하거나 보내지 않습니다. 기록도 이 기기에만 남습니다. 태블릿을
            거치대에 세우고 얼굴 쪽이 밝은 곳에서 쓰세요. 순위는 없습니다.
          </p>
          <Steps here="read" />
        </div>
      </header>
      <hr className={styles.rule} />

      <div className={styles.wrap}>
        <Gaze />
      </div>
    </div>
  );
}
