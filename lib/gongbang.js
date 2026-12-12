// 누리집 공방 — AI 에게 줄 지침과 하루 사용 횟수.
//
// 횟수는 새 표를 만들지 않고 계정의 app_metadata.gongbang_usage = { date: 'YYYY-MM-DD'(한국 날짜), count } 에 둔다.
// app_metadata 는 서버(서비스 키)만 쓸 수 있어 사용자가 고칠 수 없다.
// 동시에 여러 번 누르면 한두 번 덜 셀 수 있지만, 요금 상한을 지키는 용도로는 충분하다.
import { supabaseAdmin } from './supabaseAdmin';
import { GONGBANG_TRIAL, getGongbangLimit, trialUsed } from './constants';

export const GONGBANG_MODEL = process.env.OPENAI_MODEL || 'gpt-6-luna';
export const PROMPT_MAX_CHARS = 2000;

/** 한국 시간 기준 오늘 날짜 'YYYY-MM-DD' */
export function todayKst(now = new Date()) {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 오늘 쓴 횟수 */
export function usedToday(user) {
  const u = user?.app_metadata?.gongbang_usage;
  return u && u.date === todayKst() ? Number(u.count) || 0 : 0;
}

/** 오늘 횟수를 1 올린다. 올린 뒤의 횟수를 돌려준다. */
export async function bumpUsage(user) {
  const count = usedToday(user) + 1;
  const meta = { ...(user.app_metadata || {}), gongbang_usage: { date: todayKst(), count } };
  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, { app_metadata: meta });
  if (error) throw new Error(error.message);
  return count;
}

/**
 * 공방 체험 시작 — 공방이 잠긴 계정이 한 번만, GONGBANG_TRIAL.days 일 동안 쓴다. { until } 을 돌려준다.
 * 등급은 그대로 두고 app_metadata.gongbang_trial 만 적는다(한도는 lib/constants.js getLimits 가 읽는다).
 */
export async function startTrial(user) {
  const limit = getGongbangLimit(user);
  if (limit === null || limit > 0) throw new Error('이미 누리집 공방을 쓸 수 있습니다.');
  if (trialUsed(user)) throw new Error('체험은 한 번만 할 수 있습니다. 연수 수강 코드가 있으면 넣어 주세요.');
  const now = new Date();
  const until = new Date(now.getTime() + GONGBANG_TRIAL.days * 24 * 60 * 60 * 1000).toISOString();
  const meta = { ...(user.app_metadata || {}), gongbang_trial: { started: now.toISOString(), until } };
  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, { app_metadata: meta });
  if (error) throw new Error(error.message);
  return { until };
}

// ── AI 지침 ────────────────────────────────────────────────
// 첫 줄에 곳간이 필요한지 적게 해서 화면이 「곳간 연결」 버튼을 보일지 정한다.
export const NEEDS_DB_LINE = /^\s*곳간\s*[:：]\s*(필요|없음)/m;

const BASE_RULES = `너는 초등·중등 교사를 돕는 웹 개발자다. 교사가 우리말로 부탁한 것을 HTML 파일 한 장으로 만든다.

[출력 형식 — 반드시 지켜라]
1) 첫 줄에 「곳간: 필요」 또는 「곳간: 없음」 한 줄만 쓴다.
   - 점수·투표·응답·출석·신청처럼 여러 사람(기기)이 남긴 기록을 모아 두고 다시 봐야 하면 「곳간: 필요」.
   - 화면만 보여 주거나 한 기기 안에서 끝나는 것(안내문, 시간표, 퀴즈, 뽑기, 타이머 등)이면 「곳간: 없음」.
2) 둘째 줄에 「한 줄: 」 뒤에 이번에 무엇을 만들었는지(고쳤다면 무엇을 바꿨는지) 40자 안팎 우리말로 쓴다.
3) 그다음 줄부터 \`\`\`html 코드 블록 하나에 완성된 HTML 전체를 넣는다. 블록 밖에는 다른 설명을 쓰지 않는다.

[HTML 규칙]
- <!doctype html> 부터 </html> 까지 빠짐없이. CSS 와 JS 는 파일 안에 넣는다.
- 외부 자료는 cdn.jsdelivr.net, cdnjs.cloudflare.com, fonts.googleapis.com(구글 글꼴)만 쓴다. 다른 서버·API 는 부르지 않는다.
- 화면 글은 모두 자연스러운 우리말로. 제목(<title>)도 우리말로 짧게.
- 휴대폰·태블릿·교실 큰 화면에서 모두 보기 좋게(반응형). 가로로 넘치지 않게.
- 학생이 누르기 쉬운 큰 버튼, 밝고 깔끔한 색. 글자는 충분히 크게.
- 이름·전화번호·주소·생년월일 같은 개인정보를 받는 칸은 만들지 않는다. 학생은 번호나 모둠으로 구분한다.
- localStorage 는 화면 설정 정도에만 쓴다. 여러 사람이 함께 봐야 하는 기록은 곳간에 둔다.
- 오류가 나도 화면이 멈추지 않게 처리하고, 사용자가 알아볼 수 있는 우리말 안내를 보여 준다.`;

const DB_RULES_WAITING = `
[기록 곳간]
아직 연결된 곳간이 없다. 곳간이 필요한 앱이라도 지금은 기록을 브라우저 안(메모리)에만 두고, 화면 위쪽에
"아직 기록 곳간이 연결되지 않았어요. 저장한 기록은 새로고침하면 사라져요." 라는 작은 안내를 넣어라.`;

function dbRules(table) {
  return `
[기록 곳간 연동 — 이 표에 기록을 저장하고 읽어라]
표 이름: ${table.name}
표 주소: ${table.url}
- 읽기: GET 표주소 → 모든 행이 JSON 배열로 온다. 행마다 row(번호)와 at(시각)이 붙는다. ?since={row}를 붙이면 그 뒤 행만 온다.
- 추가: POST 표주소, 본문은 JSON 객체 하나(Content-Type: application/json). 키 없이 된다. 응답 {"ok":true,"row":23,"at":"..."}
- 실패하면 {"ok":false,"error":"이유"}가 온다. 화면에 "저장 실패: 이유"를 보여 주고 입력은 지우지 마라.
- 열 이름은 객체의 키가 그대로 쓰인다. row 와 at 은 예약어라 쓰지 마라. 키는 짧은 영어(camelCase)로.
- 행 하나는 2KB 이하. 전화번호·주민번호 같은 값은 서버가 거부한다.
- 이 앱은 학생이 여는 앱이다. 읽기와 추가만 쓰고, 고치기·지우기(교사 키)는 쓰지 마라. 교사 키는 없다.
- 화면을 주기적으로 새로 읽어야 하면 10초 이상 간격으로, ?since 를 써서 새 행만 받아 합쳐라.
- CORS 가 열려 있어 그대로 fetch 하면 된다.`;
}

const EDIT_RULES = `
[고치기 — 이어서 고치는 대화]
교사가 지금 판의 HTML 전체와 지금까지 한 요청들을 함께 보낸다. 이번 요청에 맞게 그 HTML 을 고쳐라.
- 요청한 부분만 바꾸고 나머지 화면·글·색·기능·저장 방식은 그대로 둔다. 처음부터 새로 짓지 마라.
- 지금까지 한 요청은 이미 HTML 에 반영돼 있다. 맥락으로만 참고하고, 이번 요청과 부딪치면 이번 요청을 따른다.
- 출력 형식은 같다. 「한 줄:」에는 바꾼 것을 쓰고, HTML 은 일부가 아니라 전체를 다시 낸다.
- 요청이 모호하면 가장 자연스러운 쪽으로 고치고, 「한 줄:」에 어떻게 해석했는지 짧게 밝힌다.`;

export const EDIT_HTML_MAX = 300_000;
export const EDIT_HISTORY_MAX = 12;

/**
 * @param {{ table?: { url: string, name: string } | null, edit?: boolean }} opts
 */
export function buildInstructions({ table, edit = false } = {}) {
  return BASE_RULES + (table ? dbRules(table) : DB_RULES_WAITING) + (edit ? EDIT_RULES : '');
}

/** 고치기 요청: 지금 HTML + 지금까지 한 요청 + 이번 요청을 한 덩어리로 */
export function editInput({ html, history, ask }) {
  const past = history.length
    ? history.map((h, i) => `${i + 1}. ${h}`).join('\n')
    : '(없음)';
  return `[지금까지 한 요청]
${past}

[지금 판 HTML]
\`\`\`html
${html}
\`\`\`

[이번 요청]
${ask}`;
}

/** 곳간을 붙여 다시 지을 때 원래 요청 뒤에 덧붙이는 말 */
export function connectPrompt(prompt) {
  return `${prompt}\n\n(이번에는 위 [기록 곳간 연동] 의 표에 기록을 저장하고 읽도록 만들어 줘. 첫 줄은 「곳간: 필요」로 써.)`;
}
