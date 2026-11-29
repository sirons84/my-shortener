// 관리자용: 수강 코드 관리
// GET → 코드 목록
// POST { code, tier?, months?, closes?, max?, note? } → 만들기
// PATCH { code, active?: boolean, remove?: boolean } → 켜기·끄기·지우기
import { NextResponse } from 'next/server';
import { getUserFromRequest } from '../../../../lib/apiAuth';
import { isAdmin } from '../../../../lib/constants';
import { listCodes, createCode, updateCode } from '../../../../lib/redeem';

export const dynamic = 'force-dynamic';

async function guard(req) {
  const me = await getUserFromRequest(req);
  return me && isAdmin(me.email) ? me : null;
}

export async function GET(req) {
  if (!(await guard(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    return NextResponse.json(await listCodes());
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  if (!(await guard(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await createCode(body || {}));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}

export async function PATCH(req) {
  if (!(await guard(req))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  try {
    return NextResponse.json(await updateCode(body?.code, { active: body?.active, remove: !!body?.remove }));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
