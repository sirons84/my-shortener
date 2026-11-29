-- 누리집 갤러리
--
-- 펴낼 때 「누리집 갤러리에 올리기」를 고르면 외솔.한국/갤러리 에 보인다.
-- 만든 사람 이메일·이름은 갤러리에 내보내지 않는다(주소·제목·조회수만).
-- 관리자가 is_blocked 로 막은 페이지, 기간이 끝난 페이지는 갤러리에서도 빠진다.

alter table drops add column if not exists in_gallery boolean not null default false;
alter table drops add column if not exists gallery_at timestamptz;

create index if not exists drops_gallery_idx on drops (gallery_at desc) where in_gallery;
