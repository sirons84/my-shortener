/* 파일 경로: app/baeumteo/review/page.js — 돌아보기 (문해력 기록)
   보이는 주소는 /배움터/돌아보기. 눈길 읽기·또박또박과 같은 틀로 화면을 덮는다.
   두 방이 이 기기에 남긴 기록을 읽기만 한다. 서버로 보내는 것은 없다. */

import Review from './Review';

export const metadata = {
  title: '돌아보기 · 외솔 문해력',
  description: '눈길 읽기와 또박또박의 기록을 한 화면에서 돌아봅니다. 기록은 이 기기에만 남습니다.',
  alternates: { canonical: '/배움터/돌아보기' },
};

export default function ReviewPage() {
  return <Review />;
}
