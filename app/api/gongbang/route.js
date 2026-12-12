// 누리집 공방 — AI 로 HTML 한 장 짓기
//
// GET  → { allowed, limit, used, remaining, ready, trial } 오늘 남은 횟수와 준비 상태
//        trial = { until(체험 중이면 끝나는 시각), available(체험을 시작할 수 있음), ended(체험이 끝남), days, perDay }
//        체험 시작은 /api/gongbang/trial
// POST { prompt, table?: { url, name }, edit?: { html, history: string[] } }
//      → AI 가 쓰는 글을 그대로 흘려보낸다(text/plain 스트림).
//      첫 줄은 「곳간: 필요|없음」, 둘째 줄 「한 줄: …」, 그 뒤에 ```html 코드 블록. 화면(app/gongbang)이 잘라 쓴다.
//      edit 가 있으면 「고치기」: 지금 판 HTML 과 지금까지 한 요청을 함께 보내 prompt 대로 고친 전체 HTML 을 받는다.
//      (서버는 대화를 저장하지 않는다. 대화 기록은 화면이 들고 있다가 매번 보낸다.)
//      중간에 문제가 생기면 스트림 끝에 [[공방오류:이유]] 를 붙인다.
//
// 외솔 등급·관리자만 쓸 수 있다(등급의 gongbang 한도가 0 이면 막힘). 하루 횟수는 lib/gongbang.js.
// OpenAI 키는 서버 환경변수 OPENAI_API_KEY 에만 둔다. 모델은 OPENAI_MODEL(기본 gpt-6-luna).
import { NextResponse } from 'next/server';
import { getUserFromRequest } from '../../../lib/apiAuth';
import { GONGBANG_TRIAL, getGongbangLimit, getLimits, trialUsed, trialUntil } from '../../../lib/constants';
import { rateLimit } from '../../../lib/rateLimit';
import {
  GONGBANG_MODEL, PROMPT_MAX_CHARS, EDIT_HTML_MAX, EDIT_HISTORY_MAX,
  usedToday, bumpUsage, buildInstructions, connectPrompt, editInput,
} from '../../../lib/gongbang';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // 큰 HTML 은 1분 넘게 걸릴 수 있다

const ORIGIN_OK = /^https:\/\/oesol\.dev\/v1\/t\/[A-Za-z0-9_-]{4,64}$|^http:\/\/localhost:\d+\/v1\/t\/[A-Za-z0-9_-]{4,64}$/;

function status(user) {
  const limit = getGongbangLimit(user);
  const allowed = limit === null || limit > 0;
  const used = usedToday(user);
  return {
    allowed,
    limit,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
    ready: !!process.env.OPENAI_API_KEY,
    trial: {
      until: getLimits(user).trial ? trialUntil(user) : null,
      available: !allowed && !trialUsed(user),
      ended: !allowed && trialUsed(user),
      days: GONGBANG_TRIAL.days,
      perDay: GONGBANG_TRIAL.perDay,
    },
  };
}

export async function GET(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  return NextResponse.json(status(user));
}

export async function POST(req) {
  const user = await getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });

  const st = status(user);
  if (!st.allowed) {
    return NextResponse.json({ error: st.trial.ended ? '체험 기간이 끝났습니다. 누리집 공방은 외솔·쌤동네 등급에서 쓸 수 있습니다.' : '누리집 공방은 외솔·쌤동네 등급에서 쓸 수 있습니다.' }, { status: 403 });
  }
  if (!st.ready) {
    return NextResponse.json({ error: '누리집 공방이 아직 준비 중입니다. (AI 연결 전)' }, { status: 503 });
  }
  if (st.remaining !== null && st.remaining <= 0) {
    return NextResponse.json({ error: `오늘 지을 수 있는 횟수(${st.limit}번)를 모두 썼습니다. 내일 다시 이용해 주세요.` }, { status: 429 });
  }

  // 같은 사람이 짧은 시간에 몰아서 누르는 것 막기 (하루 한도와 별개)
  const { allowed } = rateLimit(`gongbang:${user.id}`, { max: 6, windowMs: 60 * 1000 });
  if (!allowed) {
    return NextResponse.json({ error: '조금 천천히 눌러 주세요. 1분 뒤 다시 시도해 주세요.' }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) return NextResponse.json({ error: '만들고 싶은 것을 적어 주세요.' }, { status: 400 });
  if (prompt.length > PROMPT_MAX_CHARS) {
    return NextResponse.json({ error: `요청은 ${PROMPT_MAX_CHARS}자까지 적을 수 있습니다.` }, { status: 400 });
  }

  let table = null;
  if (body?.table) {
    const url = String(body.table.url || '');
    const name = String(body.table.name || '').slice(0, 60);
    if (!ORIGIN_OK.test(url)) return NextResponse.json({ error: '곳간 표 주소가 올바르지 않습니다.' }, { status: 400 });
    table = { url, name: name || '기록' };
  }

  let edit = null;
  if (body?.edit) {
    const html = typeof body.edit.html === 'string' ? body.edit.html : '';
    if (!html.includes('<') || html.length > EDIT_HTML_MAX) {
      return NextResponse.json({ error: '고칠 HTML 이 없거나 너무 큽니다. 새로 지어 주세요.' }, { status: 400 });
    }
    const history = (Array.isArray(body.edit.history) ? body.edit.history : [])
      .filter((h) => typeof h === 'string' && h.trim())
      .slice(-EDIT_HISTORY_MAX)
      .map((h) => h.trim().slice(0, 400));
    edit = { html, history };
  }

  const upstream = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: GONGBANG_MODEL,
      instructions: buildInstructions({ table, edit: !!edit }),
      input: edit ? editInput({ ...edit, ask: prompt }) : table ? connectPrompt(prompt) : prompt,
      store: false,
      stream: true,
    }),
  }).catch(() => null);

  if (!upstream || !upstream.ok || !upstream.body) {
    let reason = 'AI 서버에 연결하지 못했습니다.';
    if (upstream) {
      const detail = await upstream.json().catch(() => null);
      console.error('Gongbang OpenAI error:', upstream.status, detail?.error?.message);
      if (upstream.status === 429) reason = 'AI 사용량이 많아 잠시 막혔습니다. 조금 뒤 다시 시도해 주세요.';
      else if (upstream.status === 401) reason = 'AI 키 설정에 문제가 있습니다. 관리자에게 알려 주세요.';
    }
    return NextResponse.json({ error: reason }, { status: 502 });
  }

  // AI 가 답을 시작한 경우에만 횟수를 센다
  let used = st.used + 1;
  try {
    used = await bumpUsage(user);
  } catch (e) {
    console.error('Gongbang usage update failed:', e.message);
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buf = '';
      let finished = false;
      const fail = (msg) => {
        if (!finished) controller.enqueue(encoder.encode(`\n[[공방오류:${msg}]]`));
        finished = true;
      };
      try {
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          // SSE 는 빈 줄로 사건을 나눈다
          let idx;
          while ((idx = buf.indexOf('\n\n')) !== -1) {
            const chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
            if (!data || data === '[DONE]') continue;
            let ev;
            try { ev = JSON.parse(data); } catch { continue; }
            if (ev.type === 'response.output_text.delta' && typeof ev.delta === 'string') {
              controller.enqueue(encoder.encode(ev.delta));
            } else if (ev.type === 'response.incomplete') {
              fail('AI 답이 너무 길어 중간에 끊겼습니다. 요청을 조금 줄여 다시 지어 주세요.');
            } else if (ev.type === 'response.failed' || ev.type === 'error') {
              console.error('Gongbang stream error:', JSON.stringify(ev).slice(0, 500));
              fail('AI 가 답을 끝내지 못했습니다. 다시 지어 주세요.');
            } else if (ev.type === 'response.completed') {
              finished = true;
            }
          }
        }
      } catch (e) {
        console.error('Gongbang stream read error:', e?.message);
        fail('AI 연결이 끊겼습니다. 다시 지어 주세요.');
      } finally {
        controller.close();
        reader.cancel().catch(() => {});
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Gongbang-Used': String(used),
      'X-Gongbang-Remaining': st.limit === null ? 'unlimited' : String(Math.max(0, st.limit - used)),
    },
  });
}
