/* 파일 경로: app/DropMain.js — 홈 하단 '누리집 펴내기(베타)' 영역
   위쪽 단축 주소 카드와 같은 스타일(page.module.css)을 그대로 쓴다 */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { toUnicode } from "punycode";

import styles from "./page.module.css";
import PrefixedInput from "../components/PrefixedInput";
import StyledSelect from "../components/StyledSelect";
import SubmitButton from "../components/SubmitButton";
import { openZip, inlineZip } from "../lib/zipToHtml";

const MAX_BYTES = 3 * 1024 * 1024; // 3MB — 서버(lib/drop.js)와 동일
const MAX_ZIP_BYTES = 20 * 1024 * 1024; // ZIP 은 합친 뒤 3MB 이하면 된다
const byteLength = (text) => new TextEncoder().encode(text).length;

const expiryOptions = [
  { value: "30d", label: "1개월" },
  { value: "180d", label: "6개월" },
  { value: "365d", label: "1년" },
  { value: "forever", label: "무제한 (영구)" },
];

/**
 * @param {{ embedded?: boolean }} props
 *   embedded: 「말로 짓는 누리집」 카드의 탭 안에 들어갈 때 true.
 *             카드 껍데기(wrapper/section/제목)를 빼고 본문만 그린다.
 */
export default function DropMain({ embedded = false } = {}) {
  const supabase = createClientComponentClient();

  const [user, setUser] = useState(null);
  const [drops, setDrops] = useState([]);
  const [limit, setLimit] = useState(1);

  const [code, setCode] = useState("");
  const [replaceCode, setReplaceCode] = useState(""); // 교체할 기존 페이지 주소
  const [expiry, setExpiry] = useState("365d");
  const [html, setHtml] = useState("");
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);
  const [zipPick, setZipPick] = useState(null); // 여러 쪽이 든 ZIP: 첫 화면을 고르게 한다
  const [reading, setReading] = useState(false);
  const [gallery, setGallery] = useState(false); // 누리집 갤러리에 올리기
  const [galleryOn, setGalleryOn] = useState(false); // 방금 펴낸 페이지가 갤러리에 올라갔는지

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState("");
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef(null);

  const getToken = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token;
  }, [supabase]);

  const loadDrops = useCallback(async () => {
    try {
      const token = await getToken();
      const res = await fetch("/api/drop", { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      setDrops(data.drops || []);
      if (data.limit !== undefined) setLimit(data.limit);
      return data.drops || [];
    } catch {
      /* 조회 실패는 무시하고 새로 펴낼 수 있게 둔다 */
      return [];
    }
  }, [getToken]);

  // 로그인 상태 + 내가 펴낸 누리집 확인
  useEffect(() => {
    let alive = true;

    (async () => {
      const { data: { user: found } } = await supabase.auth.getUser();
      if (!alive) return;
      setUser(found ?? null);
      const list = found ? await loadDrops() : [];
      if (!alive) return;

      // 대시보드 「다른 파일로 교체」에서 ?replace=<주소> 로 들어오면 그 페이지를 교체 대상으로 미리 고른다
      const wanted = new URLSearchParams(window.location.search).get("replace");
      if (found && wanted) {
        setReplaceCode(wanted);
        setCode(wanted);
        setGallery(!!list.find((d) => d.code === wanted)?.in_gallery);
        document.getElementById("vibe")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    })();

    return () => { alive = false; };
  }, [supabase, loadDrops]);

  // ── 주소 표기 ───────────────────────────────────────────
  const hostName = () => {
    if (typeof window === "undefined") return "외솔.한국";
    const host = window.location.hostname;
    try {
      return host.startsWith("xn--") ? toUnicode(host) : host;
    } catch {
      return host;
    }
  };

  const displayUrl = (targetCode) => `${hostName()}/${targetCode}`;
  const openUrl = (targetCode) =>
    typeof window === "undefined" ? "" : `${window.location.origin}/${encodeURIComponent(targetCode)}`;

  const atLimit = limit !== null && drops.length >= limit;

  // ── 파일 읽기 ───────────────────────────────────────────
  // 읽은 HTML 을 펴낼 내용으로 두고, 주소가 비어 있으면 파일 이름으로 채운다
  const takeHtml = (text, name) => {
    const bytes = byteLength(text);
    if (bytes > MAX_BYTES) {
      setError(`누리집이 너무 큽니다. (${(bytes / 1024 / 1024).toFixed(1)}MB · 최대 3MB) 그림 크기를 줄여 보세요.`);
      return;
    }
    setHtml(text);
    setFileName(name);
    setError("");
    if (!code) {
      const base = name.replace(/\.(html?|htm|zip)$/i, "").replace(/[^\p{L}\p{N}_-]/gu, "-");
      setCode(base.slice(0, 30));
    }
  };

  const readFile = async (file) => {
    if (!file) return;
    // 같은 이름의 파일을 다시 골라도 onChange 가 울리도록 입력값을 비운다
    // (교체할 때 고친 파일을 같은 이름으로 다시 올리는 경우가 많다)
    if (fileInputRef.current) fileInputRef.current.value = "";
    setZipPick(null);

    // ZIP: HTML·CSS·JS·그림을 한 장으로 합친다. 첫 화면은 알아서 고르고, 애매할 때만 묻는다.
    if (/\.zip$/i.test(file.name)) {
      if (file.size > MAX_ZIP_BYTES) {
        setError("ZIP 파일이 너무 큽니다. (최대 20MB)");
        return;
      }
      setReading(true);
      setError("");
      try {
        const opened = await openZip(file);
        if (opened.entry) takeHtml(await inlineZip(opened, opened.entry), file.name);
        else setZipPick({ opened, pages: opened.pages, name: file.name });
      } catch (e) {
        setError(e.message || "ZIP 파일을 읽지 못했습니다.");
      } finally {
        setReading(false);
      }
      return;
    }

    if (!/\.(html?|htm)$/i.test(file.name)) {
      setError("HTML 파일이나 ZIP 파일을 올려 주세요.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("파일이 너무 큽니다. (최대 3MB)");
      return;
    }
    takeHtml(await file.text(), file.name);
  };

  const pickZipPage = async (page) => {
    if (!zipPick) return;
    setReading(true);
    try {
      takeHtml(await inlineZip(zipPick.opened, page), zipPick.name);
      setZipPick(null);
    } catch (e) {
      setError(e.message || "ZIP 파일을 읽지 못했습니다.");
    } finally {
      setReading(false);
    }
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    readFile(e.dataTransfer.files?.[0]);
  };

  // ── 교체 대상 선택 ──────────────────────────────────────
  const startReplace = (targetCode) => {
    setReplaceCode(targetCode);
    setCode(targetCode);
    setGallery(!!drops.find((d) => d.code === targetCode)?.in_gallery);
    setError("");
    setPublished("");
  };

  const cancelReplace = () => {
    setReplaceCode("");
    setCode("");
  };

  // ── 펴내기 ────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setPublished("");

    if (!user) {
      setError("누리집 펴내기는 로그인 후 이용할 수 있습니다.");
      return;
    }
    if (!html.trim()) {
      setError("HTML 파일을 올리거나 코드를 붙여넣어 주세요.");
      return;
    }
    if (!code.trim()) {
      setError("펴낼 주소를 입력해주세요.");
      return;
    }

    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch("/api/drop", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code: code.trim(), html, expiry, replaceCode: replaceCode || undefined, gallery }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "펴내기에 실패했습니다.");
        return;
      }

      setPublished(data.code);
      setGalleryOn(!!data.inGallery);
      setHtml("");
      setFileName("");
      setReplaceCode("");
      await loadDrops();
    } catch {
      setError("네트워크 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayUrl(published));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* 클립보드 접근 실패는 조용히 무시 */
    }
  };

  const body = (
    <>
        <p className={styles.dropIntro}>
          <strong>HTML 파일</strong>(여러 파일이면 ZIP 으로 묶어서)을 아래에 끌어다 놓으면,
          <strong> 외솔.한국 주소로 바로 펴내</strong> 드립니다.
          따로 서버를 빌리거나 프로그램을 설치할 필요 없이,
          학급 안내장·학습 자료·설문 페이지를 주소 하나로 나눠 보세요.
        </p>

        {/* 지금 펴낸 누리집들 */}
        {drops.length > 0 && (
          <div className={styles.dropCurrentList}>
            {drops.map((d) => (
              <div key={d.code} className={styles.dropCurrent}>
                <span className={styles.dropCurrentLabel}>펴낸 누리집</span>
                <a href={openUrl(d.code)} target="_blank" rel="noreferrer" className={styles.dropCurrentUrl}>
                  {displayUrl(d.code)}
                </a>
                <button
                  type="button"
                  onClick={() => (replaceCode === d.code ? cancelReplace() : startReplace(d.code))}
                  className={`${styles.dropReplaceBtn} ${replaceCode === d.code ? styles.dropReplaceBtnActive : ""}`}
                >
                  {replaceCode === d.code ? "교체 대상 (누르면 해제)" : "이 페이지 교체"}
                </button>
              </div>
            ))}

            <p className={styles.dropCurrentHint}>
              {limit === null ? "개수 제한 없이 펴낼 수 있습니다." : `${drops.length} / ${limit}개 사용 중`}
              {atLimit && !replaceCode && " · 새로 펴내려면 기존 페이지를 교체하거나 대시보드에서 내려주세요."}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form}>
          {/* 1. 파일 놓는 곳 */}
          <div
            className={`${styles.dropZone} ${dragging ? styles.dropZoneActive : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleFileDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Enter") fileInputRef.current?.click(); }}
          >
            <span className={styles.dropZoneIcon} aria-hidden="true">📄</span>
            <span className={styles.dropZoneText}>
              {reading ? "파일을 읽는 중…" : fileName || "여기에 HTML 파일을 끌어다 놓으세요"}
            </span>
            <span className={styles.dropZoneHint}>클릭해서 파일 선택 · HTML 또는 ZIP · 최대 3MB</span>
            <span className={styles.dropMobileNote}>
              휴대폰에서는 파일 올리기가 어려울 수 있어요. 컴퓨터에서 펴내 주세요.
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.zip,text/html,application/zip"
              onChange={(e) => readFile(e.target.files?.[0])}
              style={{ display: "none" }}
            />
          </div>

          {zipPick && (
            <div className={styles.zipPick}>
              <p>이 묶음에는 쪽이 여러 개 있어요. <strong>첫 화면</strong>으로 쓸 쪽을 골라 주세요.</p>
              <div className={styles.zipPickList}>
                {zipPick.pages.map((page) => (
                  <button key={page} type="button" onClick={() => pickZipPage(page)} disabled={reading}>
                    {page}
                  </button>
                ))}
              </div>
            </div>
          )}

          <details className={styles.dropPaste}>
            <summary className={styles.dropPasteSummary}>파일 대신 코드를 붙여넣기</summary>
            <textarea
              value={html}
              onChange={(e) => { setHtml(e.target.value); setFileName(""); }}
              placeholder="<!doctype html> ..."
              rows={8}
              className={styles.dropTextarea}
            />
          </details>

          <div className={styles.arrowStatic}>
            <Image src="/icons/arrow-down.svg" alt="아래 화살표" width={24} height={24} />
          </div>

          {/* 2. 주소 + 유지 기간 */}
          <div className={`${styles.selectWrapper} ${styles.selectWrapperTight}`}>
            <div className={styles.customCodeInput}>
              <PrefixedInput
                label={replaceCode ? `펴낼 주소 (${replaceCode} 교체 중)` : "펴낼 주소"}
                placeholder="우리반"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
              <StyledSelect
                label="유지 기간"
                value={expiry}
                onChange={(newValue) => setExpiry(newValue)}
                options={expiryOptions}
              />
              {!user && (
                <Link href="/login" className={styles.loginHintLink}>
                  <span className={styles.loginHintIcon}>🔒</span>
                  로그인하면 펴낼 수 있어요
                </Link>
              )}
            </div>
          </div>

          <label className={styles.galleryCheck}>
            <input type="checkbox" checked={gallery} onChange={(e) => setGallery(e.target.checked)} />
            <span>
              <strong>누리집 갤러리에 올리기</strong>
              <small>
                다른 선생님들이 <Link href="/갤러리" target="_blank" rel="noreferrer">외솔.한국/갤러리</Link>에서
                보고 참고할 수 있어요. 대시보드에서 언제든 내릴 수 있습니다.
              </small>
            </span>
          </label>

          <SubmitButton
            disabled={loading || reading}
            label={replaceCode ? "교체하기" : "펴내기"}
            loadingLabel="펴내는 중..."
            showCharacter={false}
          />
        </form>

        {error && <div style={{ color: "red", textAlign: "center", marginTop: "15px" }}>{error}</div>}

        {published && !loading && (
          <div className={styles.resultCard}>
            <p style={{ marginBottom: "10px", fontSize: "18px", fontWeight: "600" }}>🎉 펴내기 완료!</p>
            <p style={{ marginBottom: "8px", wordBreak: "break-all", fontSize: "16px", color: "#0984e3" }}>
              <strong>{displayUrl(published)}</strong>
            </p>
            <p style={{ marginBottom: "4px", fontSize: "13px", color: "#636e72" }}>
              {galleryOn ? (
                <>누리집 갤러리에도 올렸습니다. <Link href="/갤러리" target="_blank" rel="noreferrer">갤러리에서 보기</Link></>
              ) : (
                "주소를 아는 사람만 볼 수 있고, 검색에는 나오지 않습니다."
              )}
            </p>

            <div className={styles.actionRow}>
              <a
                href={openUrl(published)}
                target="_blank"
                rel="noreferrer"
                className={styles.copyButton}
                style={{ textDecoration: "none" }}
              >
                <span>열어보기</span>
              </a>
              <button type="button" onClick={handleCopy} className={styles.copyButton}>
                <span>{copied ? "복사됨!" : "주소 복사"}</span>
              </button>
            </div>
          </div>
        )}

        <p className={styles.dropFootnote}>
          베타 기능입니다. 올린 페이지는{" "}
          <Link href="/dashboard" className={styles.dropFootnoteLink}>대시보드</Link>에서 바꾸거나 내릴 수 있습니다.
        </p>
    </>
  );

  if (embedded) return body;

  return (
    <div className={styles.wrapper}>
      {/* 사이드바 자리까지 포함해 한 줄 전체를 쓰는 넓은 카드 */}
      <section className={`${styles.mainContent} ${styles.mainContentWide}`}>
        <h2 className={styles.title}>
          누리집 펴내기 <span className={styles.betaBadge}>베타</span>
          <Link
            href="/drop/guide"
            target="_blank"
            rel="noreferrer"
            className={styles.guideBtn}
            aria-label="누리집 펴내기 사용 안내 (새 창)"
          >
            📖 사용안내
          </Link>
        </h2>
        {body}
      </section>
    </div>
  );
}
