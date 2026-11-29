// 누리집 갤러리 목록 (누구나 볼 수 있음)
//
// 펴낼 때 「갤러리에 올리기」를 고른 누리집만 보인다. 만든 사람 정보는 내보내지 않는다.
// 막힌 페이지(is_blocked)·기간이 끝난 페이지는 뺀다.

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';

const PAGE_SIZE = 24;

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const page = Math.max(0, Math.floor(Number(params.get('page')) || 0));
  const sort = params.get('sort') === 'views' ? 'views' : 'new';
  const q = (params.get('q') || '').trim().slice(0, 40).replace(/[%_,()]/g, '');

  let query = supabaseAdmin
    .from('drops')
    .select('code, title, view_count, gallery_at, updated_at', { count: 'exact' })
    .eq('in_gallery', true)
    .eq('is_blocked', false)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);

  if (q) query = query.or(`title.ilike.%${q}%,code.ilike.%${q}%`);

  query = sort === 'views'
    ? query.order('view_count', { ascending: false }).order('gallery_at', { ascending: false })
    : query.order('gallery_at', { ascending: false });

  const { data, error, count } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  if (error) {
    // 갤러리 칸(011)을 아직 안 만들었으면 빈 갤러리로 보인다
    if (error.code === '42703' || /in_gallery|gallery_at/.test(error.message || '')) {
      return NextResponse.json({ items: [], total: 0, pageSize: PAGE_SIZE });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    { items: data || [], total: count || 0, pageSize: PAGE_SIZE },
    { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' } }
  );
}
