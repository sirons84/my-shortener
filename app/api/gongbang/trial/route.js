// 누리집 공방 체험 시작 — POST → { until }
// 공방이 잠긴 계정이 한 번만, 3일 동안(하루 횟수는 lib/constants.js GONGBANG_TRIAL) 써 볼 수 있다. 처리는 lib/gongbang.js startTrial.
import { NextResponse } from 'next/server';
import { getUserFromRequest } from '../../../../lib/apiAuth';
import { rateLimit } from '../../../../lib/rateLimit';
import { startTrial } from '../../../../lib/gongbang';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '먼저 로그인해 주세요.' }, { status: 401 });

  const { allowed } = rateLimit(`gongbang-trial:${user.id}`, { max: 5, windowMs: 10 * 60 * 1000 });
  if (!allowed) return NextResponse.json({ error: '잠시 뒤 다시 해 주세요.' }, { status: 429 });

  try {
    return NextResponse.json(await startTrial(user));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
