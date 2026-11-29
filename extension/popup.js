// 외솔.한국 주소 줄이기 — 팝업
//
// 1) 줄일 주소: 오른쪽 클릭 메뉴가 맡겨 둔 주소가 있으면 그것, 없으면 지금 보고 있는 탭
// 2) 로그인: 외솔.한국에 로그인돼 있으면 그 세션 쿠키(sb-…-auth-token)의 access token 으로
//    만들어 대시보드에 모이게 한다. 토큰을 새로 받지(refresh)는 않는다 — 받으면 사이트 쪽
//    refresh token 이 무효가 되어 사이트에서 로그아웃될 수 있다. 만료됐으면 사이트를 한 번 열게 안내.
// 3) POST https://외솔.한국/api/shorten

const SITE = 'https://xn--im4bl3g.xn--3e0b707e';
const HOST = '외솔.한국';

const EXPIRY_ANON = [
  { value: '7d', label: '1주일' },
  { value: '30d', label: '1개월' },
];
const EXPIRY_USER = [
  ...EXPIRY_ANON,
  { value: '180d', label: '6개월' },
  { value: '365d', label: '1년' },
  { value: 'forever', label: '무제한 (영구)' },
];

const $ = (id) => document.getElementById(id);
let target = { url: '', title: '' };
let session = null; // { token, email } | { expired: true } | null
let shortText = '';

// ── 줄일 주소 ─────────────────────────────────────────────
async function findTarget() {
  const { pendingUrl, pendingTitle } = await chrome.storage.session.get(['pendingUrl', 'pendingTitle']);
  if (pendingUrl) {
    await chrome.storage.session.remove(['pendingUrl', 'pendingTitle']);
    return { url: pendingUrl, title: pendingTitle || '' };
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return { url: tab?.url || '', title: tab?.title || '' };
}

// ── 외솔.한국 로그인 세션 읽기 ──────────────────────────────
function base64UrlDecode(text) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function parseJwt(token) {
  try {
    return JSON.parse(base64UrlDecode(token.split('.')[1]));
  } catch {
    return null;
  }
}

async function readSession() {
  let cookies = [];
  try {
    cookies = await chrome.cookies.getAll({ url: SITE });
  } catch {
    return null;
  }
  // sb-<ref>-auth-token 또는 길면 sb-<ref>-auth-token.0, .1 … 로 나뉘어 있다
  const parts = cookies
    .map((c) => ({ c, m: c.name.match(/^(sb-.+-auth-token)(?:\.(\d+))?$/) }))
    .filter((x) => x.m)
    .sort((a, b) => Number(a.m[2] || 0) - Number(b.m[2] || 0));
  if (!parts.length) return null;

  let raw = parts.map((x) => x.c.value).join('');
  try { raw = decodeURIComponent(raw); } catch { /* 그대로 */ }
  if (raw.startsWith('base64-')) raw = base64UrlDecode(raw.slice(7));

  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  const token = Array.isArray(data) ? data[0] : data?.access_token || data?.currentSession?.access_token;
  if (!token) return null;

  const payload = parseJwt(token);
  if (!payload) return null;
  if (payload.exp && payload.exp * 1000 < Date.now() + 30_000) return { expired: true, email: payload.email };
  return { token, email: payload.email || '' };
}

// ── 화면 ─────────────────────────────────────────────────
function fillExpiry() {
  const options = session?.token ? EXPIRY_USER : EXPIRY_ANON;
  $('expiry').innerHTML = options.map((o) => `<option value="${o.value}">${o.label}</option>`).join('');
  $('expiry').value = session?.token ? 'forever' : '30d';
}

function showWho() {
  const who = $('who');
  if (session?.token) {
    who.innerHTML = `<b>${escapeHtml(session.email)}</b> 로 만듭니다. 만든 주소는 <a href="${SITE}/dashboard" target="_blank">대시보드</a>에 모여요.`;
  } else if (session?.expired) {
    who.innerHTML = `외솔.한국 로그인이 오래되었어요. <a href="${SITE}" target="_blank">외솔.한국</a>을 한 번 열면 다시 이어집니다. 지금은 로그인 없이 만들어요.`;
  } else {
    who.innerHTML = `로그인 없이 만든 주소는 최대 1개월 유지돼요. <a href="${SITE}/login" target="_blank">외솔.한국에 로그인</a>하면 내 주소로 모입니다.`;
  }
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showError(msg) {
  $('error').textContent = msg || '';
}

async function copy() {
  try {
    await navigator.clipboard.writeText(shortText);
    return true;
  } catch {
    return false;
  }
}

async function shorten() {
  showError('');
  const code = $('code').value.trim();
  $('go').disabled = true;
  $('go').textContent = '줄이는 중…';
  try {
    const res = await fetch(`${SITE}/api/shorten`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: JSON.stringify({ url: target.url, customCode: code || undefined, expiry: $('expiry').value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.code) {
      showError(data.error || '줄이지 못했습니다. 잠시 뒤 다시 해 보세요.');
      return;
    }
    shortText = `${HOST}/${data.code}`;
    $('short').textContent = shortText;
    $('short').href = `${SITE}/${encodeURIComponent(data.code)}`;
    const ok = await copy();
    document.querySelector('#done .ok').textContent = ok ? '줄였어요! 주소를 복사해 두었습니다.' : '줄였어요!';
    $('form').hidden = true;
    $('done').hidden = false;
  } catch {
    showError('외솔.한국에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
  } finally {
    $('go').disabled = false;
    $('go').textContent = '한글 주소로 줄이기';
  }
}

async function main() {
  [target, session] = await Promise.all([findTarget(), readSession()]);

  $('pageTitle').textContent = target.title || '이 페이지';
  $('pageUrl').textContent = target.url;
  fillExpiry();
  showWho();

  if (!/^https?:\/\//i.test(target.url)) {
    $('go').disabled = true;
    showError('이 페이지는 줄일 수 없어요. 인터넷 주소(http, https)만 줄일 수 있습니다.');
    return;
  }
  if (target.url.startsWith(SITE)) {
    showError('이미 외솔.한국 주소입니다.');
  }

  $('go').addEventListener('click', shorten);
  $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') shorten(); });
  $('copy').addEventListener('click', async () => {
    $('copy').textContent = (await copy()) ? '복사됨!' : '복사 실패';
    setTimeout(() => { $('copy').textContent = '다시 복사'; }, 1500);
  });
  $('again').addEventListener('click', () => {
    $('done').hidden = true;
    $('form').hidden = false;
    $('code').focus();
  });
  $('code').focus();
}

main();
