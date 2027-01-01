/* 파일 경로: app/baeumteo/literacy/page.js — 외솔 문해력 소개
   보이는 주소는 /배움터/문해력. 배움터 안에는 이 소개 한 쪽만 둔다.
   읽기(눈길 읽기)·쓰기(또박또박)·돌아보기는 배움터 틀 밖에서 패드 화면을 통째로 쓰는 따로 된 서비스다. */

import Link from 'next/link';

import styles from './page.module.css';

export const metadata = {
  title: '외솔 문해력 · 외솔 배움터',
  description:
    '글을 읽고, 읽은 글을 또박또박 따라 쓰고, 읽기와 쓰기를 돌아보는 두 가지 서비스를 소개합니다. 패드에서 쓰고, 기록은 기기에만 남습니다.',
  alternates: { canonical: '/배움터/문해력' },
};

const SERVICES = [
  {
    no: '1',
    name: '눈길 읽기',
    kind: '읽기 · 3~6학년',
    href: '/배움터/눈길읽기',
    go: '눈길 읽기 열기',
    desc: '글을 읽는 동안 패드 앞 카메라로 눈길을 따라가, 어느 문단을 얼마나 읽었는지 살핍니다. 다 읽으면 내용 확인 문제를 풀고, 답의 근거가 된 문단에 눈길이 얼마나 머물렀는지 함께 봅니다.',
    points: ['선생님이 글과 문제를 고르거나 직접 넣습니다', '보정 40초 뒤 화면 가득 글을 읽습니다', '읽기 흐름 그래프와 문단별 머문 시간을 봅니다'],
    need: '패드 거치대 · 앞 카메라 · 밝은 자리',
  },
  {
    no: '2',
    name: '또박또박',
    kind: '쓰기 · 1~6학년',
    href: '/배움터/또박또박',
    go: '또박또박 열기',
    desc: '칸 공책 위에 본보기 글씨를 따라 씁니다. 본보기와 닮은 정도와 빠르기를 알려 주고, 85점을 넘기면 통과입니다. 눈길 읽기에서 읽은 글을 그대로 가져와 쓸 수 있습니다.',
    points: ['큰·중간·작은 글씨, 따라 쓰기와 빈 틀', '내 글씨로 글씨체를 만들고 폰트로 받습니다', 'A4 연습지를 뽑아 종이에 쓰고 사진으로 살핍니다'],
    need: '패드 · 펜(S펜 권장)',
  },
];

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
            두 서비스는 패드 화면을 통째로 쓰도록 따로 만들었습니다. 로그인 없이 별명 하나로 함께 쓰고, 기록은 그
            기기에만 남습니다. 카메라 영상과 손글씨 사진은 기기 밖으로 나가지 않습니다.
          </p>
        </div>
      </header>
      <hr className={styles.rule} />

      <div className={styles.wrap}>
        <div className={styles.body}>
          <section className={styles.ways} aria-label="두 가지 서비스">
            {SERVICES.map((s) => (
              <article key={s.no} className={styles.way}>
                <span className={styles.no}>{s.no}</span>
                <h2>{s.name} <em>{s.kind}</em></h2>
                <p>{s.desc}</p>
                <ul>
                  {s.points.map((point) => <li key={point}>{point}</li>)}
                </ul>
                <p className={styles.need}>준비물: {s.need}</p>
                <Link href={s.href} className={styles.go}>{s.go}</Link>
              </article>
            ))}
          </section>

          <section className={styles.flow}>
            <h2>한 시간 수업의 흐름</h2>
            <ol>
              <li><b>읽기</b> 눈길 읽기에서 글 한 편을 읽고 문제를 풉니다.</li>
              <li><b>쓰기</b> 결과 화면의 「이 글 따라 쓰기」로 읽은 글을 또박또박에 가져가 따라 씁니다.</li>
              <li><b>돌아보기</b> 읽기와 쓰기 기록을 한 화면에서 봅니다. <Link href="/배움터/돌아보기">돌아보기 열기</Link></li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
