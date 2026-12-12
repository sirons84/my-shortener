// 앱 전역 상수 및 단축 코드 검증 로직

// 관리자 계정 (서버·클라이언트 양쪽에서 공유)
export const ADMIN_EMAILS = [
  'sirons@usedu.ai.kr',
  'like0617@usedu.ai.kr',
];

/**
 * 관리자 여부 확인
 * @param {string | null | undefined} email
 * @returns {boolean}
 */
export function isAdmin(email) {
  return !!email && ADMIN_EMAILS.includes(email);
}

// ── 회원 등급과 한도 ──────────────────────────────────────────
// 등급은 auth.users 의 app_metadata.tier 에 저장한다(관리자 화면에서 바꿈. 서버만 쓸 수 있는 필드라 사용자가 못 고친다).
// app_metadata.limits = { urls, drops, db, gongbang } 로 개별 계정만 따로 한도를 줄 수도 있다(값 null = 무제한, 키 없음 = 등급 기본).
// gongbang = 누리집 공방에서 AI 로 짓는 횟수(하루). 0 이면 공방을 쓸 수 없다(잠긴 카드).
// 기한이 있는 등급: app_metadata.tier_until(ISO 시각)이 지나면 tier_after(없으면 기본 규칙)로 돌아간다.
//   쌤동네(ssam) 연수 특전처럼 「6개월 동안」 주는 등급에 쓴다. 수강 코드(lib/redeem.js)로 받거나 관리자가 준다.
export const TIERS = {
  admin:    { label: '관리자', urls: null, drops: null, db: null, gongbang: null },
  vvip:     { label: '외솔',   urls: 300,  drops: 50,   db: 50,   gongbang: 30 },
  vip:      { label: '한국',   urls: 200,  drops: 30,   db: 30,   gongbang: 0 },
  training: { label: '연수',   urls: 100,  drops: 20,   db: 20,   gongbang: 0 },
  ssam:     { label: '쌤동네', urls: 100,  drops: 20,   db: 20,   gongbang: 15 },
  teacher:  { label: '울산',   urls: 50,   drops: 5,    db: 5,    gongbang: 0 },
  basic:    { label: '일반',   urls: 30,   drops: 3,    db: 3,    gongbang: 0 },
};
export const LIMIT_KEYS = ['urls', 'drops', 'db', 'gongbang'];
export const TIER_ORDER = ['admin', 'vvip', 'vip', 'training', 'ssam', 'teacher', 'basic'];
// 기한을 붙여 주는 등급과 기본 기간(개월)
export const TIMED_TIERS = { ssam: 6 };

// 누리집 공방 체험: 공방이 잠긴 등급도 한 계정에 한 번, days 일 동안 하루 perDay 번 써 볼 수 있다.
// 등급은 바꾸지 않고 app_metadata.gongbang_trial = { started, until }(ISO) 만 적는다(lib/gongbang.js startTrial).
// 맛보기라 쌤동네(하루 15번)보다 적게 준다. 펴내기·곳간 개수는 늘리지 않고 지금 등급 한도 그대로다(일반 3·울산 5).
export const GONGBANG_TRIAL = { days: 3, perDay: 7 };

/** 지금 체험 중이면 끝나는 시각(ISO), 아니면 null */
export function trialUntil(user, now = Date.now()) {
  const until = user?.app_metadata?.gongbang_trial?.until;
  if (!until) return null;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now ? until : null;
}

/** 체험을 이미 시작한 적이 있는 계정인지 (끝났어도 true) */
export function trialUsed(user) { return !!user?.app_metadata?.gongbang_trial; }

/** 오늘부터 months 개월 뒤(그날 끝, 한국 시간 기준 23:59:59) ISO 시각 */
export function monthsFromNow(months, now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const end = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() + months, kst.getUTCDate(), 23, 59, 59));
  return new Date(end.getTime() - 9 * 3600 * 1000).toISOString();
}

/** 지금 적용 중인 등급 기한(ISO) — 기한이 없거나 이미 지났으면 null */
export function tierUntil(user, now = Date.now()) {
  const until = user?.app_metadata?.tier_until;
  if (!until) return null;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now ? until : null;
}

// 등급을 아직 정해 주지 않은 계정의 기본 등급. 예전 개별 상향 계정은 한국(vip) 등급으로 본다.
const LEGACY_VIP = new Set([
  'rlawngml1217@usedu.ai.kr', 'myjosephin@usedu.ai.kr', 'mossy33@usedu.ai.kr',
  'gpdhkgus@naver.com', '0827minhye@gmail.com', 'gwsh1590@use.go.kr',
]);

/**
 * 계정의 등급 키. user 는 Supabase user 객체(app_metadata·user_metadata·email 사용).
 * @returns {'admin'|'vip'|'teacher'|'basic'}
 */
export function getTier(user) {
  const email = (user?.email || '').trim().toLowerCase();
  if (isAdmin(user?.email)) return 'admin';
  const meta = user?.app_metadata || {};
  let saved = meta.tier;
  // 기한이 지난 등급은 이전 등급(tier_after)으로 — 없으면 아래 기본 규칙
  if (saved && meta.tier_until && !tierUntil(user)) saved = meta.tier_after;
  if (saved && TIERS[saved] && saved !== 'admin') return saved;
  if (LEGACY_VIP.has(email)) return 'vip';
  if (email.endsWith('@usedu.ai.kr') || user?.user_metadata?.region === '울산광역시교육청') return 'teacher';
  return 'basic';
}

/**
 * 계정에 적용되는 한도. 등급 기본값 위에 개별 한도(app_metadata.limits)를 덮는다.
 * @returns {{ tier: string, label: string, urls: number|null, drops: number|null, db: number|null, custom: boolean }}
 */
export function getLimits(user) {
  const tier = getTier(user);
  const base = TIERS[tier];
  const over = (tier !== 'admin' && user?.app_metadata?.limits) || {};
  const pick = (k) => (Object.prototype.hasOwnProperty.call(over, k) ? normalizeLimit(over[k]) : base[k]);
  // 공방이 잠긴 계정이 체험 중이면 체험 횟수만큼 연다
  let gongbang = pick('gongbang');
  const trial = gongbang === 0 && !!trialUntil(user);
  if (trial) gongbang = GONGBANG_TRIAL.perDay;
  return {
    tier, label: base.label,
    urls: pick('urls'), drops: pick('drops'), db: pick('db'), gongbang, trial,
    custom: LIMIT_KEYS.some((k) => Object.prototype.hasOwnProperty.call(over, k)),
  };
}

/** 한도 값 정리: null/undefined/음수 → 무제한(null), 그 외 정수 */
export function normalizeLimit(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

/** 단축 URL 생성 한도 (무제한이면 null) */
export function getCreationLimit(user) { return getLimits(user).urls; }
/** 누리집 펴내기 개수 한도 (무제한이면 null) */
export function getDropLimit(user) { return getLimits(user).drops; }
/** 기록 곳간 표 개수 한도 (무제한이면 null). 본체가 로그인 확인 때 기록 곳간 서버에 넘겨 준다 */
export function getDbLimit(user) { return getLimits(user).db; }
/** 누리집 공방 하루 짓기 횟수 (무제한이면 null, 0 이면 사용 불가) */
export function getGongbangLimit(user) { return getLimits(user).gongbang; }
/** 누리집 공방을 쓸 수 있는 계정인지 */
export function canUseGongbang(user) { const n = getGongbangLimit(user); return n === null || n > 0; }

// 커스텀 코드로 사용할 수 없는 예약어
// (앱 라우트 및 시스템 경로와 충돌하면 단축 링크가 리다이렉트되지 않음)
export const RESERVED_CODES = new Set([
  'login', 'dashboard', 'admin', 'privacy', 'terms', '배움터', 'baeumteo',
  'api', 'r', 'd', 'auth', 'drop', 'drops', 'db', 'v1', '_next', 'static', 'images', 'icons',
  'favicon.ico', 'robots.txt', 'sitemap.xml', '공방', 'gongbang', '갤러리', 'gallery',
]);

/**
 * 사용자 지정 단축 코드 검증
 * @param {string} raw
 * @returns {{ valid: true, code: string } | { valid: false, reason: string }}
 */
export function validateCustomCode(raw) {
  const code = (raw || '').trim();

  if (!code) return { valid: false, reason: '단축 코드가 비어 있습니다.' };
  if (code.length > 50) return { valid: false, reason: '단축 코드는 50자 이하여야 합니다.' };

  // 영문/숫자/한글 등 문자, 숫자, 하이픈(-), 밑줄(_)만 허용
  // (공백·슬래시·점·물음표 등은 URL/라우팅을 깨뜨리므로 불허)
  if (!/^[\p{L}\p{N}_-]+$/u.test(code)) {
    return { valid: false, reason: '단축 코드에는 문자, 숫자, 하이픈(-), 밑줄(_)만 사용할 수 있습니다.' };
  }

  if (RESERVED_CODES.has(code.toLowerCase())) {
    return { valid: false, reason: '사용할 수 없는 예약된 코드입니다.' };
  }

  return { valid: true, code };
}
