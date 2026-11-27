// 누리집 공방 — 보이는 주소는 /공방 (middleware.js 가 이 라우트로 넘긴다)
export const metadata = {
  title: '누리집 공방',
  description: '우리말로 부탁하면 누리집을 짓고, 외솔.한국 주소로 바로 펴냅니다. 외솔 등급 전용.',
  robots: { index: false, follow: false },
};

export default function GongbangLayout({ children }) {
  return children;
}
