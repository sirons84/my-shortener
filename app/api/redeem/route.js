// 수강 코드 넣기 — POST { code } → { tier, label, until, already }
// 로그인한 사람만. 코드 확인·등급 주기는 lib/redeem.js.
import { NextResponse } from 'next/server';
import { getUserFromRequest } from '../../../lib/apiAuth';
import { rateLimit } from '../../../lib/rateLimit';
import { redeemCode } from '../../../lib/redeem';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '먼저 로그인해 주세요.' }, { status: 401 });

  // 코드 맞히기 막기: 한 사람이 10분에 10번까지
  const { allowed } = rateLimit(`redeem:${user.id}`, { max: 10, windowMs: 10 * 60 * 1000 });
  if (!allowed) return NextResponse.json({ error: '너무 여러 번 넣었습니다. 10분 뒤 다시 해 주세요.' }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  try {
    const result = await redeemCode(user, body?.code);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
