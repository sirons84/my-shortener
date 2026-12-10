// 누리집 공방 — 작업 기록 (계정에 저장)
//
// GET            → { works: [{ id, title, meta, at }] }  내 작업 목록 (본문 없이, 최근 것부터)
// GET ?id=…      → { id, title, meta, at, data }          한 작업의 본문
// PUT { id, title, meta, data } → { at }                  저장(있으면 덮어씀). 30개를 넘으면 오래된 것부터 지운다
// DELETE ?id=…   → { ok: true }
//
// 표는 supabase/migrations/012_gongbang_works.sql. 본인 것만 읽고 쓴다(user_id 로 거른다).
// 표가 아직 없으면 503 을 돌려주고, 화면은 그 브라우저에만 저장하는 방식으로 계속 돈다.
import { NextResponse } from 'next/server';
import { getUserFromRequest } from '../../../../lib/apiAuth';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { rateLimit } from '../../../../lib/rateLimit';

export const dynamic = 'force-dynamic';

const TABLE = 'gongbang_works';
const MAX_WORKS = 30;
const MAX_DATA_CHARS = 2_000_000; // 작업 하나의 JSON 크기 (요청 본문 한도 4.5MB 안쪽)
const ID_OK = /^w[a-z0-9]{6,30}$/;

const ms = (iso) => Date.parse(iso) || Date.now();
const unavailable = () => NextResponse.json({ error: '작업 기록 저장소가 아직 준비되지 않았습니다.' }, { status: 503 });

function cleanMeta(meta) {
  const no = Number(meta?.no);
  return {
    no: Number.isFinite(no) && no > 0 ? Math.floor(no) : 1,
    published: typeof meta?.published === 'string' ? meta.published.slice(0, 80) : '',
    table: !!meta?.table,
  };
}

export async function GET(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id');
  if (id) {
    if (!ID_OK.test(id)) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
    const { data, error } = await supabaseAdmin
      .from(TABLE)
      .select('id, title, meta, data, updated_at')
      .eq('user_id', user.id)
      .eq('id', id)
      .maybeSingle();
    if (error) return unavailable();
    if (!data) return NextResponse.json({ error: '작업을 찾지 못했습니다.' }, { status: 404 });
    return NextResponse.json({ id: data.id, title: data.title, meta: data.meta, at: ms(data.updated_at), data: data.data });
  }

  const { data, error } = await supabaseAdmin
    .from(TABLE)
    .select('id, title, meta, updated_at')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(MAX_WORKS);
  if (error) return unavailable();
  return NextResponse.json({
    works: data.map((w) => ({ id: w.id, title: w.title, meta: w.meta, at: ms(w.updated_at) })),
  });
}

export async function PUT(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const { allowed } = rateLimit(`gongbang-works:${user.id}`, { max: 60, windowMs: 60 * 1000 });
  if (!allowed) return NextResponse.json({ error: '조금 뒤에 다시 저장합니다.' }, { status: 429 });

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const id = typeof body?.id === 'string' ? body.id : '';
  const data = body?.data;
  if (!ID_OK.test(id) || !data || typeof data !== 'object' || Array.isArray(data) || typeof data.html !== 'string' || !data.html) {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }
  if (JSON.stringify(data).length > MAX_DATA_CHARS) {
    return NextResponse.json({ error: '작업이 너무 커서 계정에 저장하지 못했습니다.' }, { status: 413 });
  }

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from(TABLE).upsert(
    {
      user_id: user.id,
      id,
      title: typeof body.title === 'string' ? body.title.slice(0, 120) : '',
      meta: cleanMeta(body.meta),
      data,
      updated_at: now,
    },
    { onConflict: 'user_id,id' }
  );
  if (error) return unavailable();

  // 30개를 넘은 오래된 작업은 지운다 (실패해도 저장은 된 것이므로 넘어간다)
  const { data: extra } = await supabaseAdmin
    .from(TABLE)
    .select('id')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .range(MAX_WORKS, MAX_WORKS + 100);
  if (extra?.length) {
    await supabaseAdmin.from(TABLE).delete().eq('user_id', user.id).in('id', extra.map((w) => w.id));
  }

  return NextResponse.json({ at: ms(now) });
}

export async function DELETE(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id') || '';
  if (!ID_OK.test(id)) return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });

  const { error } = await supabaseAdmin.from(TABLE).delete().eq('user_id', user.id).eq('id', id);
  if (error) return unavailable();
  return NextResponse.json({ ok: true });
}
