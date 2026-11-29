// 수강 코드 — 연수생이 코드를 넣으면 정해진 등급을 정해진 기간 동안 받는다. (예: 쌤동네 연수 → 쌤동네 등급 6개월)
//
// 새 표를 만들 수 없어 코드 목록은 첫 관리자 계정(ADMIN_EMAILS[0])의 app_metadata.redeem_codes 에 둔다.
// app_metadata 는 서비스 키로만 쓸 수 있어 사용자가 고칠 수 없다.
//   { code, tier, months, closes(ISO|null 입력 마감), max(null = 제한 없음), used, active, note, createdAt }
// 동시에 여러 명이 넣으면 used 가 한두 번 덜 셀 수 있다(인원 상한이 살짝 넘칠 수 있음). 연수 규모에서는 괜찮다.
import { supabaseAdmin } from './supabaseAdmin';
import { ADMIN_EMAILS, TIERS, TIMED_TIERS, getTier, monthsFromNow, tierUntil } from './constants';

let storeUserId = null;

async function storeUser() {
  if (storeUserId) {
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(storeUserId);
    if (!error && data?.user) return data.user;
    storeUserId = null;
  }
  const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 10000 });
  if (error) throw new Error(error.message);
  const owner = (data?.users || []).find((u) => (u.email || '').toLowerCase() === ADMIN_EMAILS[0]);
  if (!owner) throw new Error('수강 코드를 둘 관리자 계정을 찾지 못했습니다.');
  storeUserId = owner.id;
  return owner;
}

/** 코드 비교용: 앞뒤 공백·가운데 공백을 없애고 영문은 대문자로 */
export function normalizeCode(raw) {
  return String(raw || '').replace(/\s+/g, '').toUpperCase().slice(0, 40);
}

export async function listCodes() {
  const owner = await storeUser();
  const codes = owner.app_metadata?.redeem_codes;
  return Array.isArray(codes) ? codes : [];
}

async function saveCodes(codes) {
  const owner = await storeUser();
  const meta = { ...(owner.app_metadata || {}), redeem_codes: codes };
  const { error } = await supabaseAdmin.auth.admin.updateUserById(owner.id, { app_metadata: meta });
  if (error) throw new Error(error.message);
  return codes;
}

/** 관리자: 코드 만들기 */
export async function createCode({ code, tier = 'ssam', months, closes = null, max = null, note = '' }) {
  const c = normalizeCode(code);
  if (c.length < 4) throw new Error('코드는 4자 이상으로 정해 주세요.');
  if (!TIERS[tier] || tier === 'admin') throw new Error('줄 수 없는 등급입니다.');
  const m = Math.floor(Number(months ?? TIMED_TIERS[tier] ?? 6));
  if (!(m >= 1 && m <= 36)) throw new Error('기간은 1~36개월로 정해 주세요.');
  const codes = await listCodes();
  if (codes.some((x) => x.code === c)) throw new Error('이미 있는 코드입니다.');
  const closeTime = closes ? Date.parse(closes) : NaN;
  const rec = {
    code: c,
    tier,
    months: m,
    closes: Number.isFinite(closeTime) ? new Date(closeTime).toISOString() : null,
    max: max === null || max === '' || max === undefined ? null : Math.max(1, Math.floor(Number(max)) || 1),
    used: 0,
    active: true,
    note: String(note || '').slice(0, 60),
    createdAt: new Date().toISOString(),
  };
  return saveCodes([rec, ...codes]);
}

/** 관리자: 코드 켜기·끄기·지우기 */
export async function updateCode(code, { active, remove } = {}) {
  const c = normalizeCode(code);
  const codes = await listCodes();
  if (!codes.some((x) => x.code === c)) throw new Error('없는 코드입니다.');
  const next = remove ? codes.filter((x) => x.code !== c) : codes.map((x) => (x.code === c ? { ...x, active: !!active } : x));
  return saveCodes(next);
}

/**
 * 연수생: 코드 넣기. 성공하면 { tier, label, until } 을 돌려준다.
 * - 이미 공방을 쓸 수 있는 높은 등급(관리자·외솔)은 바꾸지 않는다.
 * - 같은 코드를 다시 넣으면 기간을 늘리지 않고 지금 상태를 알려 준다.
 * - 기한이 끝나면 넣기 전 등급(tier_after)으로 돌아간다.
 */
export async function redeemCode(user, raw) {
  const c = normalizeCode(raw);
  if (!c) throw new Error('수강 코드를 넣어 주세요.');
  const codes = await listCodes();
  const rec = codes.find((x) => x.code === c);
  if (!rec || !rec.active) throw new Error('맞는 수강 코드가 아닙니다. 다시 확인해 주세요.');
  if (rec.closes && Date.parse(rec.closes) < Date.now()) throw new Error('입력 기간이 끝난 수강 코드입니다.');

  const meta = { ...(user.app_metadata || {}) };
  const redeemed = Array.isArray(meta.redeemed) ? meta.redeemed : [];
  const now = getTier(user);
  const label = TIERS[rec.tier].label;

  if (redeemed.includes(c)) {
    const until = tierUntil(user);
    if (now === rec.tier) return { tier: now, label, until, already: true };
    throw new Error('이미 사용한 수강 코드입니다.');
  }
  if (now === 'admin' || now === 'vvip') {
    throw new Error(`지금 ${TIERS[now].label} 등급이라 코드를 넣지 않아도 됩니다.`);
  }
  if (rec.max !== null && rec.used >= rec.max) throw new Error('이 수강 코드는 정원이 다 찼습니다. 강사에게 알려 주세요.');

  // 기한: 이미 같은 등급 기한이 더 길면 그대로, 아니면 오늘부터 months 개월
  const fresh = monthsFromNow(rec.months);
  const current = now === rec.tier ? tierUntil(user) : null;
  const until = current && Date.parse(current) > Date.parse(fresh) ? current : fresh;

  // 돌아갈 등급: 따로 정해 둔 등급이 있었을 때만 기억한다(없으면 기본 규칙으로 돌아감)
  if (now !== rec.tier) {
    if (meta.tier) meta.tier_after = now;
    else delete meta.tier_after;
  }
  meta.tier = rec.tier;
  meta.tier_until = until;
  meta.redeemed = [...redeemed, c].slice(-20);

  const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, { app_metadata: meta });
  if (error) throw new Error(error.message);

  // 사용 인원 세기 (다시 읽어서 올린다)
  try {
    const latest = await listCodes();
    await saveCodes(latest.map((x) => (x.code === c ? { ...x, used: (x.used || 0) + 1 } : x)));
  } catch (e) {
    console.error('Redeem count update failed:', e.message);
  }

  return { tier: rec.tier, label, until, already: false };
}
