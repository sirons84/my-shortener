'use client';

/* 외솔 문해력의 걸음 표시. 문해력 첫 화면과 두 방(눈길 읽기·또박또박)이 같은 줄을 쓴다.
   두 방은 따로 열어도 되지만, 읽고 → 쓰고 → 돌아보는 한 흐름임을 늘 보이게 한다. */

import Link from 'next/link';

import styles from './steps.module.css';

const STEPS = [
  ['home', '/배움터/문해력', '외솔 문해력', ''],
  ['read', '/배움터/눈길읽기', '읽기', '눈길 읽기'],
  ['write', '/배움터/또박또박', '쓰기', '또박또박'],
  ['record', '/배움터/문해력#record', '돌아보기', '내 기록'],
];

export default function Steps({ here }) {
  return (
    <nav className={styles.steps} aria-label="외솔 문해력">
      {STEPS.map(([id, href, label, sub], i) => (
        <Link key={id} href={href} className={here === id ? styles.here : ''} aria-current={here === id ? 'page' : undefined}>
          {i > 0 && <span className={styles.no}>{i}</span>}
          <b>{label}</b>
          {sub && <em>{sub}</em>}
        </Link>
      ))}
    </nav>
  );
}
