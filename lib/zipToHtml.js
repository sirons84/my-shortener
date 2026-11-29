// ZIP 으로 묶은 누리집(HTML + CSS·JS·그림)을 HTML 한 장으로 합친다. (브라우저에서만 쓴다)
//
// 누리집 펴내기는 HTML 한 장만 보관·서빙하므로, ZIP 안의 파일을 읽어
//   <link rel="stylesheet" href="style.css">  → <style>…</style>
//   <script src="app.js"></script>           → <script>…</script>
//   <img src="cat.png">, CSS url(...)        → data: 주소
// 로 바꿔 넣는다. 사용자에게 「index.html 이 있어야 한다」 같은 규칙을 설명하지 않도록
// 첫 화면은 알아서 고른다: index.html → HTML 이 하나뿐이면 그것 → 여러 개면 고르게 한다.

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp', avif: 'image/avif',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
  mp4: 'video/mp4', webm: 'video/webm',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  json: 'application/json', css: 'text/css', js: 'text/javascript', txt: 'text/plain',
};

const ext = (p) => (p.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const isHtml = (p) => /\.html?$/i.test(p);
const isExternal = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u); // http:, data:, mailto:, //cdn, #id

/** 경로 정리: a/./b/../c → a/c */
function normalize(path) {
  const out = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

/** 기준 파일(base)에서 본 상대 주소를 ZIP 안 경로로 */
function resolve(base, ref) {
  const clean = decodeURIComponentSafe(ref.split(/[?#]/)[0]);
  if (!clean) return null;
  if (clean.startsWith('/')) return normalize(clean); // /assets/x.js (Vite 기본) → 맨 위 기준
  const dir = base.includes('/') ? base.slice(0, base.lastIndexOf('/') + 1) : '';
  return normalize(dir + clean);
}

function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/**
 * ZIP 을 열어 HTML 파일 목록을 돌려준다.
 * @returns {{ zip, files: Map<string, JSZipObject>, pages: string[], entry: string|null }}
 *   entry 가 null 이면 여러 쪽 가운데 첫 화면을 사용자가 골라야 한다.
 */
export async function openZip(file) {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(file);

  // 맥 압축 찌꺼기는 빼고, 모든 파일이 한 폴더 안에 있으면 그 폴더를 벗긴다
  let names = Object.keys(zip.files).filter(
    (n) => !zip.files[n].dir && !n.startsWith('__MACOSX/') && !/(^|\/)\.DS_Store$/.test(n)
  );
  const firstDirs = new Set(names.map((n) => (n.includes('/') ? n.split('/')[0] : '')));
  const strip = firstDirs.size === 1 && !firstDirs.has('') ? `${[...firstDirs][0]}/` : '';

  const files = new Map();
  for (const n of names) files.set(normalize(n.slice(strip.length)), zip.files[n]);
  names = [...files.keys()];

  const pages = names.filter(isHtml).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  if (pages.length === 0) throw new Error('ZIP 안에 HTML 파일이 없습니다.');

  const index = pages.find((p) => /(^|\/)index\.html?$/i.test(p) && !p.includes('/'))
    || pages.find((p) => /(^|\/)index\.html?$/i.test(p));
  const entry = index || (pages.length === 1 ? pages[0] : null);

  return { files, pages, entry };
}

/** 고른 첫 화면을 기준으로 HTML 한 장을 만든다 */
export async function inlineZip({ files }, entry) {
  const cache = new Map();
  const dataUri = async (path) => {
    if (cache.has(path)) return cache.get(path);
    const f = files.get(path);
    if (!f) return null;
    const uri = `data:${MIME[ext(path)] || 'application/octet-stream'};base64,${await f.async('base64')}`;
    cache.set(path, uri);
    return uri;
  };
  const text = async (path) => (files.get(path) ? files.get(path).async('string') : null);

  // CSS 안의 url(...) 과 @import 를 풀어 넣는다
  const inlineCss = async (css, base, depth = 0) => {
    if (depth < 4) {
      const imports = [...css.matchAll(/@import\s+(?:url\()?\s*['"]?([^'")\s]+)['"]?\s*\)?\s*;/g)];
      for (const m of imports) {
        if (isExternal(m[1])) continue;
        const p = resolve(base, m[1]);
        const inner = p && (await text(p));
        if (inner != null) css = css.replace(m[0], await inlineCss(inner, p, depth + 1));
      }
    }
    const urls = [...new Set([...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]))];
    for (const u of urls) {
      if (isExternal(u)) continue;
      const p = resolve(base, u);
      const uri = p && (await dataUri(p));
      if (uri) css = css.split(u).join(uri);
    }
    return css;
  };

  const html = await text(entry);
  const doc = new DOMParser().parseFromString(html, 'text/html');

  for (const link of [...doc.querySelectorAll('link[href]')]) {
    const href = link.getAttribute('href');
    if (isExternal(href)) continue;
    const rel = (link.getAttribute('rel') || '').toLowerCase();
    const p = resolve(entry, href);
    if (rel.includes('stylesheet')) {
      const css = p && (await text(p));
      if (css == null) continue;
      const style = doc.createElement('style');
      style.textContent = await inlineCss(css, p);
      link.replaceWith(style);
    } else if (rel.includes('modulepreload') || rel.includes('preload') || rel.includes('prefetch')) {
      link.remove(); // 한 장으로 합치면 필요 없다
    } else if (rel.includes('icon')) {
      const uri = p && (await dataUri(p));
      if (uri) link.setAttribute('href', uri);
    }
  }

  for (const s of [...doc.querySelectorAll('script[src]')]) {
    const src = s.getAttribute('src');
    if (isExternal(src)) continue;
    const p = resolve(entry, src);
    const code = p && (await text(p));
    if (code == null) continue;
    s.removeAttribute('src');
    // 스크립트 안의 </script 가 태그를 닫아 버리지 않게
    s.textContent = code.replace(/<\/script/gi, '<\\/script');
  }

  for (const style of [...doc.querySelectorAll('style')]) {
    style.textContent = await inlineCss(style.textContent, entry);
  }

  for (const el of [...doc.querySelectorAll('[style]')]) {
    const v = el.getAttribute('style');
    if (v.includes('url(')) el.setAttribute('style', await inlineCss(v, entry));
  }

  for (const el of [...doc.querySelectorAll('img[src], source[src], audio[src], video[src], video[poster], input[type=image][src]')]) {
    for (const attr of ['src', 'poster']) {
      const v = el.getAttribute(attr);
      if (!v || isExternal(v)) continue;
      const p = resolve(entry, v);
      const uri = p && (await dataUri(p));
      if (uri) el.setAttribute(attr, uri);
    }
  }

  for (const el of [...doc.querySelectorAll('img[srcset], source[srcset]')]) {
    const parts = await Promise.all(
      el.getAttribute('srcset').split(',').map(async (part) => {
        const [u, size] = part.trim().split(/\s+/);
        if (!u || isExternal(u)) return part.trim();
        const p = resolve(entry, u);
        const uri = p && (await dataUri(p));
        return uri ? `${uri}${size ? ` ${size}` : ''}` : part.trim();
      })
    );
    el.setAttribute('srcset', parts.join(', '));
  }

  const doctype = /^\s*<!doctype/i.test(html) ? '<!doctype html>\n' : '';
  return doctype + doc.documentElement.outerHTML;
}
