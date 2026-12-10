-- 누리집 공방 — 작업 기록
--
-- 공방에서 짓던 작업(대화·판·펴낸 주소·곳간 연결)을 계정에 저장해
-- 다른 컴퓨터에서도 이어서 고칠 수 있게 한다. 한 사람에 최근 30개까지 둔다(API 가 정리).
-- data 는 화면(app/gongbang/page.js)이 쓰는 모양 그대로의 JSON 이다.
-- 목록에는 title·meta 만 보내고, data 는 「이어서 하기」를 누를 때 한 건씩 읽는다.

create table if not exists gongbang_works (
  user_id     uuid not null references auth.users (id) on delete cascade,
  id          text not null,                      -- 화면이 만든 작업 번호 (w…)
  title       text not null default '',
  meta        jsonb not null default '{}'::jsonb, -- { no, published, table } 목록에 보일 것
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists gongbang_works_recent_idx
  on gongbang_works (user_id, updated_at desc);

-- 서버(API, service role)만 읽고 쓴다. 정책을 두지 않아 브라우저에서 바로는 못 읽는다.
alter table gongbang_works enable row level security;
