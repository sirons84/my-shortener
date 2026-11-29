/* 파일 경로: app/gallery/page.js — 누리집 갤러리 (보이는 주소: 외솔.한국/갤러리)
   펴낼 때 「갤러리에 올리기」를 고른 누리집을 카드로 모아 보여 준다.
   미리보기는 드롭 오리진(/d/<code>)을 작게 줄인 iframe — 본 사이트 세션과 섞이지 않는다. */
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getDropOrigin } from "../../lib/drop";
import css from "./gallery.module.css";

const SORTS = [
  { value: "new", label: "새로 올라온 순" },
  { value: "views", label: "많이 본 순" },
];

function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
}

export default function GalleryPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState("new");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  const dropOrigin = getDropOrigin();

  const load = useCallback(async (nextPage, reset) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(nextPage), sort });
      if (query) params.set("q", query);
      const res = await fetch(`/api/gallery?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "불러오지 못했습니다.");
      setItems((prev) => (reset ? data.items : [...prev, ...data.items]));
      setTotal(data.total);
      setPage(nextPage);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [sort, query]);

  useEffect(() => { load(0, true); }, [load]);

  const host = "외솔.한국";
  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(`${host}/${code}`);
      setCopied(code);
      setTimeout(() => setCopied(""), 1500);
    } catch { /* 복사 실패는 조용히 */ }
  };

  const search = (e) => {
    e.preventDefault();
    setQuery(q.trim());
  };

  return (
    <div className={css.page}>
      <header className={css.head}>
        <div>
          <h1 className={css.title}>누리집 갤러리</h1>
          <p className={css.sub}>
            선생님들이 외솔.한국에 펴낸 누리집입니다. 눌러서 써 보고, 내 교실에 맞게 다시 지어 보세요.
          </p>
        </div>
        <div className={css.headLinks}>
          <Link href="/공방" className={css.primary}>🛠️ 공방에서 짓기</Link>
          <Link href="/#vibe" className={css.secondary}>내 누리집 올리기</Link>
        </div>
      </header>

      <div className={css.tools}>
        <div className={css.sorts} role="tablist" aria-label="정렬">
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              role="tab"
              aria-selected={sort === s.value}
              className={sort === s.value ? css.sortOn : css.sort}
              onClick={() => setSort(s.value)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <form onSubmit={search} className={css.search}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목이나 주소로 찾기" aria-label="찾기" maxLength={40} />
          <button type="submit">찾기</button>
        </form>
      </div>

      {error && <p className={css.error} role="alert">{error}</p>}

      {!loading && items.length === 0 && !error && (
        <div className={css.empty}>
          <p>{query ? `「${query}」에 맞는 누리집이 없습니다.` : "아직 갤러리에 올라온 누리집이 없습니다."}</p>
          <p className={css.muted}>누리집을 펴낼 때 「누리집 갤러리에 올리기」를 고르면 여기에 나옵니다.</p>
        </div>
      )}

      <ul className={css.grid}>
        {items.map((it) => {
          const v = it.updated_at ? `?v=${new Date(it.updated_at).getTime()}` : "";
          return (
            <li key={it.code} className={css.card}>
              <a href={`/${encodeURIComponent(it.code)}`} target="_blank" rel="noreferrer" className={css.thumb} aria-label={`${it.title || it.code} 열기`}>
                {dropOrigin ? (
                  <iframe
                    src={`${dropOrigin}/d/${encodeURIComponent(it.code)}${v}`}
                    title={it.title || it.code}
                    loading="lazy"
                    tabIndex={-1}
                    sandbox="allow-scripts allow-same-origin"
                  />
                ) : (
                  <span className={css.noThumb}>미리보기 없음</span>
                )}
              </a>
              <div className={css.meta}>
                <a href={`/${encodeURIComponent(it.code)}`} target="_blank" rel="noreferrer" className={css.name}>
                  {it.title || it.code}
                </a>
                <div className={css.row}>
                  <span className={css.addr}>{host}/{it.code}</span>
                  <button type="button" className={css.copy} onClick={() => copy(it.code)}>
                    {copied === it.code ? "복사됨" : "주소 복사"}
                  </button>
                </div>
                <div className={css.small}>
                  <span>조회 {it.view_count ?? 0}</span>
                  <span>{fmtDate(it.gallery_at)} 올림</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {loading && <p className={css.muted} style={{ textAlign: "center" }}>불러오는 중…</p>}

      {!loading && items.length < total && (
        <div className={css.more}>
          <button type="button" onClick={() => load(page + 1, false)}>더 보기 ({items.length} / {total})</button>
        </div>
      )}
    </div>
  );
}
