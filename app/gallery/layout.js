// 누리집 갤러리 — 보이는 주소는 /갤러리 (middleware.js 가 이 라우트로 넘긴다)
export const metadata = {
  title: '누리집 갤러리',
  description: '선생님들이 외솔.한국에 펴낸 누리집을 모아 봅니다. 보고, 써 보고, 내 교실에 맞게 다시 지어 보세요.',
};

export default function GalleryLayout({ children }) {
  return children;
}
