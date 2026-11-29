// 누리집 펴내기(베타) API — 내 드롭 목록 / 펴내기(교체) / 내리기
//
// 계정당 펴내기 가능 개수는 등급(lib/constants.js 의 TIERS·getLimits)으로 정한다.
// 주소는 단축 주소와 같은 이름 공간을 쓰므로 urls 쪽도 함께 확인한다.

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { supabase } from '../../../lib/supabaseClient';
import { validateCustomCode, getDropLimit } from '../../../lib/constants';
import { DROP_MAX_BYTES, getDropOrigin, calculateDropExpiry } from '../../../lib/drop';
import { rateLimit } from '../../../lib/rateLimit';

const DROP_FIELDS = 'code, title, size_bytes, view_count, is_blocked, expires_at, created_at, updated_at';
const GALLERY_FIELDS = ', in_gallery, gallery_at';

// 갤러리 칸(supabase/migrations/011)을 아직 안 만든 DB 에서도 펴내기는 그대로 되게 한다
const missingColumn = (error) => error && (error.code === '42703' || /in_gallery|gallery_at/.test(error.message || ''));

/** Authorization 헤더로 사용자 확인 */
async function getUser(req) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return null;

  const token = authHeader.split(' ')[1];
  if (!token) return null;

  const { data: { user }, error } = await supabase.auth.getUser(token);
  return error ? null : user;
}

/** <title> 을 뽑아 드롭 이름으로 쓴다 (없으면 코드로 대체) */
function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const title = match[1].replace(/\s+/g, ' ').trim();
  return title ? title.slice(0, 120) : null;
}

// ── 내 드롭 목록 ─────────────────────────────────────────
export async function GET(req) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const list = (fields) => supabaseAdmin
    .from('drops')
    .select(fields)
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  let { data, error } = await list(DROP_FIELDS + GALLERY_FIELDS);
  if (missingColumn(error)) ({ data, error } = await list(DROP_FIELDS));

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    drops: data || [],
    limit: getDropLimit(user),
    enabled: !!getDropOrigin(),
  });
}

// ── 펴내기 / 교체 ──────────────────────────────────────────
export async function POST(req) {
  if (!getDropOrigin()) {
    return NextResponse.json({ error: '누리집 펴내기가 아직 준비되지 않았습니다.' }, { status: 503 });
  }

  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const { allowed } = rateLimit(`drop:${user.id}`, { max: 20, windowMs: 10 * 60 * 1000 });
  if (!allowed) {
    return NextResponse.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const { code: rawCode, html, expiry, replaceCode, gallery } = body || {};

  // 1. 주소 검증
  const codeResult = validateCustomCode(rawCode);
  if (!codeResult.valid) {
    return NextResponse.json({ error: codeResult.reason }, { status: 400 });
  }
  const code = codeResult.code;

  // 2. HTML 검증
  if (typeof html !== 'string' || !html.trim()) {
    return NextResponse.json({ error: 'HTML 내용이 비어 있습니다.' }, { status: 400 });
  }

  const sizeBytes = Buffer.byteLength(html, 'utf8');
  if (sizeBytes > DROP_MAX_BYTES) {
    const mb = (DROP_MAX_BYTES / 1024 / 1024).toFixed(0);
    return NextResponse.json({ error: `파일이 너무 큽니다. (최대 ${mb}MB)` }, { status: 413 });
  }

  if (!/<[a-z!]/i.test(html)) {
    return NextResponse.json({ error: 'HTML 파일이 아닌 것 같습니다.' }, { status: 400 });
  }

  // 3. 주소 중복 확인 — 단축 주소와 드롭 주소는 같은 이름 공간을 공유한다
  const [{ data: usedByUrl }, { data: usedByDrop }] = await Promise.all([
    supabaseAdmin.from('urls').select('code').eq('code', code).maybeSingle(),
    supabaseAdmin.from('drops').select('code, user_id').eq('code', code).maybeSingle(),
  ]);

  if (usedByUrl || (usedByDrop && usedByDrop.user_id !== user.id)) {
    return NextResponse.json({ error: '이미 사용 중인 주소입니다.' }, { status: 409 });
  }

  // 4. 교체할 대상 정하기
  //    - replaceCode 를 보냈으면 그 페이지를 교체 (주소도 바꿀 수 있다)
  //    - 아니면 같은 주소를 이미 내가 쓰고 있을 때 그 페이지를 교체
  //    - 둘 다 아니면 새로 펴내기 (개수 한도 확인)
  const mineQuery = (fields) => supabaseAdmin.from('drops').select(fields).eq('user_id', user.id);
  let { data: mine, error: listError } = await mineQuery('id, code, in_gallery, gallery_at');
  if (missingColumn(listError)) ({ data: mine, error: listError } = await mineQuery('id, code'));

  if (listError) {
    return NextResponse.json({ error: '저장 중 오류가 발생했습니다.' }, { status: 500 });
  }

  const target =
    (replaceCode && (mine || []).find((d) => d.code === replaceCode)) ||
    (usedByDrop && (mine || []).find((d) => d.code === code)) ||
    null;

  if (!target) {
    const limit = getDropLimit(user);
    if (limit !== null && (mine || []).length >= limit) {
      return NextResponse.json(
        { error: `펴낼 수 있는 누리집을 모두 사용했습니다. (최대 ${limit}개) 기존 페이지를 교체하거나 내려주세요.` },
        { status: 403 }
      );
    }
  }

  const payload = {
    code,
    user_id: user.id,
    html,
    title: extractTitle(html),
    size_bytes: sizeBytes,
    expires_at: calculateDropExpiry(expiry),
    updated_at: new Date().toISOString(),
  };
  // 갤러리: 고르면 올리고(처음 올린 시각은 그대로), 안 고르면 내린다.
  // gallery 를 안 보낸 요청(예전 화면)은 지금 상태를 그대로 둔다.
  if (typeof gallery === 'boolean') {
    payload.in_gallery = gallery;
    payload.gallery_at = gallery ? (target?.in_gallery && target.gallery_at) || new Date().toISOString() : null;
  }

  const save = (row) => (target
    ? supabaseAdmin.from('drops').update(row).eq('id', target.id)
    : supabaseAdmin.from('drops').insert(row));

  let inGallery = typeof gallery === 'boolean' ? gallery : !!target?.in_gallery;
  let { error } = await save(payload);
  if (missingColumn(error)) {
    const { in_gallery, gallery_at, ...rest } = payload;
    ({ error } = await save(rest));
    inGallery = false;
  }

  if (error) {
    // 유니크 위반(동시 요청 등)
    if (error.code === '23505') {
      return NextResponse.json({ error: '이미 사용 중인 주소입니다.' }, { status: 409 });
    }
    console.error('Drop save error:', error);
    return NextResponse.json({ error: '저장 중 오류가 발생했습니다.' }, { status: 500 });
  }

  return NextResponse.json({ code, replaced: !!target, inGallery });
}

// ── 갤러리에 올리기 / 내리기 (대시보드) ────────────────────
export async function PATCH(req) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const { code, gallery } = await req.json().catch(() => ({}));
  if (!code) return NextResponse.json({ error: '주소를 지정해주세요.' }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from('drops')
    .update({ in_gallery: !!gallery, gallery_at: gallery ? new Date().toISOString() : null })
    .eq('user_id', user.id)
    .eq('code', code)
    .select('code, in_gallery, gallery_at')
    .maybeSingle();

  if (missingColumn(error)) {
    return NextResponse.json({ error: '갤러리가 아직 준비되지 않았습니다.' }, { status: 503 });
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: '내 누리집이 아닙니다.' }, { status: 404 });
  return NextResponse.json(data);
}

// ── 내리기 ───────────────────────────────────────────────
export async function DELETE(req) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const code = new URL(req.url).searchParams.get('code');
  if (!code) {
    return NextResponse.json({ error: '내릴 주소를 지정해주세요.' }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from('drops')
    .delete()
    .eq('user_id', user.id)
    .eq('code', code);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
