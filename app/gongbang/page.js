/* 파일 경로: app/gongbang/page.js — 누리집 공방 (보이는 주소 /공방)
   한 화면에서: 우리말로 부탁 → AI 가 HTML 짓기 → 미리보기 → 펴내기
   → (기록이 필요하면) 곳간 연결 → 곳간을 붙여 다시 짓기 → 다시 펴내기.
   다 지은 뒤에는 대화하듯 「고치기」를 이어 간다: 지금 판 HTML + 지금까지 한 요청 + 이번 요청을 보내
   말한 부분만 고친 새 판을 받는다(멀티턴). 서버는 대화를 저장하지 않고 이 화면이 들고 있다가 매번 보낸다.
   펴내기는 /api/drop, 곳간은 /api/db 를 그대로 쓴다. AI 는 /api/gongbang. */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import { toUnicode } from "punycode";

import css from "./gongbang.module.css";
import TierBadge from "../../components/TierBadge";

const SAVE_KEY = "gongbang:v1";
// 작업 기록: 지난 작업을 모아 둔다 (하던 작업은 SAVE_KEY, 지난 작업들은 여기).
// 계정(/api/gongbang/works)에도 저장해 다른 컴퓨터에서 이어서 할 수 있다.
// 계정 저장이 안 되는 동안에는 이 브라우저에만 남는다.
const WORKS_KEY = "gongbang:works:v1";
const WORKS_API = "/api/gongbang/works";
const MAX_WORKS = 30;
// 체험이 끝나는 때: 「12월 15일 오후 3시」
const fmtUntil = (iso) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric" });
const PUSH_DELAY = 1500; // 바뀐 뒤 이만큼 잠잠하면 계정에 올린다
const WORK_VERSIONS = 4; // 기록에는 최근 판만 남긴다 (저장 공간 아끼기)
const PROMPT_MAX = 2000;
const MAX_VERSIONS = 12;
const HISTORY_SEND = 12; // 고치기 때 함께 보내는 지난 요청 수

// 곳간을 붙일 때 고치기로 보내는 요청 (그동안 고친 내용은 그대로 둔다)
const CONNECT_ASK = "이 누리집이 위 [기록 곳간 연동]의 표에 기록을 저장하고 읽도록 바꿔 줘. 화면과 기능은 그대로 두고 저장하는 부분만 바꿔. '기록 곳간이 연결되지 않았어요' 안내는 지워 줘. 첫 줄은 「곳간: 필요」로 써.";

const EDIT_EXAMPLES = ["글자를 더 크게", "색을 더 밝고 귀엽게", "휴대폰에서도 보기 좋게", "버튼 누를 때 효과음"];

const EXAMPLES = [
  { label: "모둠 점수판", needsDb: true, text: "우리 반 6모둠 점수판을 만들어 줘. 모둠 버튼을 누르고 +1, +2, -1 중 하나와 이유(발표, 협동, 정리)를 고르면 기록되고, 아래에 모둠별 합계 막대그래프가 보이게 해 줘. 교실 TV 에서도 잘 보이게 크게." },
  { label: "투표함", needsDb: true, text: "학급 투표함을 만들어 줘. 질문은 '이번 주 금요일 체육 시간에 할 활동은?'이고 선택지는 피구, 발야구, 줄넘기, 자유놀이야. 학생은 번호(1~28)와 선택지를 고르고 제출해. 같은 번호가 다시 내면 마지막 표만 세. 결과 화면은 10초마다 새로 읽어서 막대그래프로 보여 주고, 선생님이 '결과 가리기'를 누르면 막대를 가려 줘." },
  { label: "낱말 구름", needsDb: true, text: "낱말 구름(워드클라우드) 누리집을 만들어 줘. 질문은 '우정 하면 떠오르는 낱말은?'이야. 학생은 낱말을 3개까지 적어 보내. 결과 화면은 10초마다 새로 읽어서, 많이 나온 낱말일수록 크고 진하게 가운데 모아 보여 줘. 낱말 끝의 조사(은, 는, 이, 가, 을, 를, 에, 의, 도, 와, 과)는 떼고 같은 낱말로 세. 외부 라이브러리 없이 만들어 줘." },
  { label: "생각 담벼락", needsDb: true, text: "생각 담벼락 누리집을 만들어 줘. 맨 위에 질문 '오늘 배운 것 가운데 가장 기억에 남는 것은?'이 크게 있고, 학생은 이름(또는 번호)과 한두 문장을 적고 색깔(노랑, 분홍, 하늘, 연두)을 골라 붙여. 붙인 글은 포스트잇 모양 카드로 담벼락에 쌓이고, 10초마다 새로 읽어 새 카드가 나타나. 교실 TV 에 띄우기 좋게." },
  { label: "칭찬 포인트", needsDb: true, text: "우리 반(25명) 칭찬 포인트 앱을 만들어 줘. 번호 버튼(1~25)과 칭찬 이유(발표, 도움, 정리, 배려, 기타)를 고르고 '칭찬하기'를 누르면 기록돼. 아래에 번호별 합계 순위표가 보이게." },
  { label: "가정통신문", needsDb: false, text: "다음 주 현장체험학습 가정통신문 누리집을 만들어 줘. 날짜는 12월 5일(금), 장소는 울산과학관, 준비물은 도시락·물·필기도구, 출발 9시 학교 운동장. 학부모가 휴대폰으로 보기 좋게, 준비물은 체크리스트로." },
  { label: "발표 순서 뽑기", needsDb: false, text: "발표 순서 뽑기를 만들어 줘. 1번부터 24번까지 중 빠진 번호를 끌 수 있고, '뽑기'를 누르면 두근두근 효과 뒤에 순서가 차례로 나와. 교실 TV 에 띄우기 좋게 크게." },
  { label: "단원 퀴즈", needsDb: false, text: "4학년 과학 '물의 상태 변화' 단원 복습 퀴즈를 10문제 만들어 줘. 한 문제씩 보여 주고, 고르면 바로 맞았는지와 짧은 풀이가 나와. 끝나면 점수와 틀린 문제 다시 보기." },
];

const EXPIRY = [
  { value: "30d", label: "1개월" },
  { value: "180d", label: "6개월" },
  { value: "365d", label: "1년" },
  { value: "forever", label: "무제한" },
];

// ── AI 답 해석 ─────────────────────────────────────────────
function parseAnswer(text) {
  const err = text.match(/\[\[공방오류:([^\]]*)\]\]/);
  const needs = text.match(/^\s*곳간\s*[:：]\s*(필요|없음)/m);
  const note = text.match(/^\s*한\s*줄\s*[:：]\s*(.+)$/m);
  let html = "";
  const block = text.match(/```html\s*([\s\S]*?)```/i);
  if (block) html = block[1].trim();
  else {
    const raw = text.match(/<!doctype html[\s\S]*<\/html>/i) || text.match(/<html[\s\S]*<\/html>/i);
    if (raw) html = raw[0].trim();
  }
  return {
    error: err ? err[1] : "",
    needsDb: needs ? needs[1] === "필요" : null,
    note: note ? note[1].replace(/[」』]+$/, "").trim().slice(0, 120) : "",
    html,
    complete: /<\/html>\s*$/i.test(html),
  };
}

function titleOf(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].replace(/\s+/g, " ").trim() : "";
}

// 펴낼 주소 추천: 제목에서 한글·영문·숫자만 남긴다
function suggestCode(html, prompt) {
  const base = (titleOf(html) || prompt).replace(/[^\p{L}\p{N}]/gu, "");
  return base.slice(0, 12);
}

// 미리보기 칸은 다른 출처(null)로 열리므로 localStorage 를 쓰면 오류가 난다.
// 미리보기에서만 쓰는 임시 저장소를 맨 앞에 끼워 넣는다. (펴낸 누리집에는 들어가지 않는다)
const STORAGE_SHIM = `<script>(function(){function M(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("x")}catch(e){try{Object.defineProperty(window,n,{configurable:true,value:M()})}catch(_){}}})})();</script>`;

function previewDoc(html) {
  if (!html) return "";
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + STORAGE_SHIM);
  return STORAGE_SHIM + html;
}

// ── 작업 기록 (이 브라우저의 localStorage) ───────────────────
function readWorks() {
  try {
    const list = JSON.parse(localStorage.getItem(WORKS_KEY) || "[]");
    return Array.isArray(list)
      ? list.filter((w) => w && w.id && w.data?.html).map((w) => ({ ...w, meta: w.meta || metaOf(w.data) }))
      : [];
  } catch {
    return [];
  }
}

// 본문이 있는 작업만 이 브라우저에 적는다 (본문이 계정에만 있는 작업은 목록을 받을 때 다시 온다).
// 저장 공간이 모자라면 가장 오래된 작업부터 덜어 내며 다시 적는다.
function writeWorks(list) {
  let rest = list.filter((w) => w.data).slice(0, MAX_WORKS);
  for (;;) {
    try {
      localStorage.setItem(WORKS_KEY, JSON.stringify(rest));
      return;
    } catch {
      if (rest.length <= 1) return;
      rest = rest.slice(0, -1);
    }
  }
}

// 목록에 보일 것만 추린다 (계정에도 이 모양으로 간다)
function metaOf(data) {
  return { no: data?.versions?.[0]?.no || 1, published: data?.published || "", table: !!data?.table };
}

function newWorkId() {
  return `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function workTitle(data) {
  return titleOf(data.html || "") || (data.prompt || "").replace(/\s+/g, " ").trim().slice(0, 30) || "이름 없는 작업";
}

function whenText(at) {
  try {
    return new Date(at).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function hostName() {
  if (typeof window === "undefined") return "외솔.한국";
  const host = window.location.hostname;
  try {
    return host.startsWith("xn--") ? toUnicode(host) : host;
  } catch {
    return host;
  }
}

export default function GongbangPage() {
  const supabase = createClientComponentClient();

  const [user, setUser] = useState(undefined); // undefined = 아직 모름
  const [status, setStatus] = useState(null); // /api/gongbang GET
  const [consented, setConsented] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [html, setHtml] = useState("");
  const [needsDb, setNeedsDb] = useState(null);
  const [versions, setVersions] = useState([]); // [{ html, needsDb, withDb, at, no }]
  const [messages, setMessages] = useState([]); // [{ role: 'me'|'ai', text, at, no? }] 고치기 대화
  const [ask, setAsk] = useState(""); // 고치기 입력
  const [table, setTable] = useState(null); // { id, url, name }

  const [code, setCode] = useState("");
  const [expiry, setExpiry] = useState("365d");
  const [published, setPublished] = useState(""); // 펴낸 주소
  const [publishedHtml, setPublishedHtml] = useState(""); // 펴낸 때의 HTML (바뀌었는지 보려고)

  const [building, setBuilding] = useState(false);
  const [streamInfo, setStreamInfo] = useState({ chars: 0, tail: "" });
  const [publishing, setPublishing] = useState(false);
  const [gallery, setGallery] = useState(false); // 누리집 갤러리에 올리기
  const [publishedGallery, setPublishedGallery] = useState(false); // 마지막으로 펴낼 때 갤러리 상태
  const [connecting, setConnecting] = useState(false);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");
  const [copied, setCopied] = useState(false);
  const [restored, setRestored] = useState(false);
  const [workId, setWorkId] = useState(""); // 지금 작업의 기록 번호
  // 작업 기록 [{ id, title, at, meta, data?, owner, synced }] — data 가 없으면 본문이 계정에만 있는 작업
  const [works, setWorks] = useState([]);
  const [cloud, setCloud] = useState(null); // 계정 저장: null 아직 모름 · true 됨 · false 안 됨
  const [opening, setOpening] = useState(""); // 본문을 받아 오는 중인 작업 번호
  const [showWorks, setShowWorks] = useState(false);

  const [redeemInput, setRedeemInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState("");
  const [trialStarting, setTrialStarting] = useState(false);
  const [trialMsg, setTrialMsg] = useState("");

  const abortRef = useRef(null);
  const worksRef = useRef([]);
  const workIdRef = useRef("");
  const pushTimer = useRef(null);
  const chatEndRef = useRef(null);

  const say = (msg) => {
    setFlash(msg);
    setTimeout(() => setFlash(""), 4000);
  };

  const token = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || "";
  }, [supabase]);

  // ── 로그인·권한 ───────────────────────────────────────────
  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    supabase.auth.getSession().then(({ data: { session } }) => setUser(session?.user ?? null));
    return () => listener?.subscription.unsubscribe();
  }, [supabase]);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/gongbang", { headers: { Authorization: `Bearer ${await token()}` } });
      if (res.ok) setStatus(await res.json());
    } catch {
      /* 다음에 다시 */
    }
  }, [token]);

  useEffect(() => {
    if (!user) return;
    loadStatus();
    (async () => {
      try {
        const res = await fetch("/api/db", { headers: { Authorization: `Bearer ${await token()}` } });
        if (res.ok) setConsented(!!(await res.json()).consented);
      } catch {
        /* 곳간이 잠시 안 되면 연결할 때 다시 묻는다 */
      }
    })();
  }, [user, loadStatus, token]);

  // ── 수강 코드 넣기 → 등급을 받으면 세션을 새로 받아 화면을 연다 ──
  const redeem = async () => {
    setRedeeming(true);
    setRedeemMsg("");
    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        body: JSON.stringify({ code: redeemInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "코드를 확인하지 못했습니다.");
      // 로그인 정보(app_metadata)에 새 등급이 담기도록 세션을 새로 받는다
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.user) setUser(refreshed.session.user);
      await loadStatus();
      setRedeemInput("");
      const until = data.until ? new Date(data.until).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "";
      say(`${data.label} 등급이 되었습니다${until ? ` (${until}까지)` : ""}. 공방을 써 보세요!`);
    } catch (e) {
      setRedeemMsg(e.message);
    } finally {
      setRedeeming(false);
    }
  };

  // ── 체험하기 → 3일 동안 공방을 연다 (한 계정에 한 번) ──
  const startTrial = async () => {
    setTrialStarting(true);
    setTrialMsg("");
    try {
      const res = await fetch("/api/gongbang/trial", {
        method: "POST",
        headers: { Authorization: `Bearer ${await token()}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "체험을 시작하지 못했습니다.");
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.user) setUser(refreshed.session.user);
      await loadStatus();
      say(`체험을 시작했습니다 (${fmtUntil(data.until)}까지). 공방을 써 보세요!`);
    } catch (e) {
      setTrialMsg(e.message);
    } finally {
      setTrialStarting(false);
    }
  };

  // ── 하던 작업 이어 하기 (이 브라우저에만) ─────────────────
  const applyWork = (saved) => {
    setPrompt(saved.prompt || "");
    setHtml(saved.html || "");
    setNeedsDb(saved.needsDb ?? null);
    setVersions(Array.isArray(saved.versions) ? saved.versions : []);
    setMessages(Array.isArray(saved.messages) ? saved.messages : []);
    setTable(saved.table || null);
    setCode(saved.code || "");
    setExpiry(saved.expiry || "365d");
    setPublished(saved.published || "");
    setPublishedHtml(saved.publishedHtml || "");
    setGallery(!!saved.gallery);
    setPublishedGallery(!!saved.publishedGallery);
  };

  useEffect(() => {
    try {
      const savedWorks = readWorks();
      worksRef.current = savedWorks;
      setWorks(savedWorks);
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (saved) {
        applyWork(saved);
        // 기록 기능이 생기기 전에 하던 작업에도 번호를 붙여 기록에 넣는다
        setWorkId(saved.workId || (saved.html ? newWorkId() : ""));
      }
    } catch {
      /* 저장소를 못 쓰면 새로 시작 */
    }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({ workId, prompt, html, needsDb, versions, messages, table, code, expiry, published, publishedHtml, gallery, publishedGallery })
      );
    } catch {
      /* 저장 공간이 꽉 차면 이번 판은 건너뛴다 */
    }
  }, [restored, workId, prompt, html, needsDb, versions, messages, table, code, expiry, published, publishedHtml, gallery, publishedGallery]);

  // ── 작업 기록 ─────────────────────────────────────────────
  worksRef.current = works;
  workIdRef.current = workId;
  const uid = user?.id || "";

  useEffect(() => {
    if (restored) writeWorks(works);
  }, [restored, works]);

  // 계정에 한 작업을 올린다. 못 올리면 이 브라우저에는 그대로 남고 다음에 다시 올린다.
  const pushWork = useCallback(async (id) => {
    const w = worksRef.current.find((x) => x.id === id);
    if (!w?.data || w.synced) return;
    try {
      const res = await fetch(WORKS_API, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        body: JSON.stringify({ id: w.id, title: w.title, meta: w.meta, data: w.data }),
      });
      if (!res.ok) {
        if (res.status === 503) setCloud(false);
        return;
      }
      const { at } = await res.json();
      setCloud(true);
      // 올리는 사이에 또 바뀌었으면(data 가 다른 것이면) 그대로 두어 다시 올리게 한다
      setWorks((list) => list.map((x) => (x.id === id && x.data === w.data ? { ...x, at: at || x.at, synced: true } : x)));
    } catch {
      /* 네트워크가 끊겼으면 다음에 */
    }
  }, [token]);

  const fetchWork = useCallback(async (id) => {
    const res = await fetch(`${WORKS_API}?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${await token()}` } });
    if (!res.ok) throw new Error("작업을 불러오지 못했습니다. 잠시 뒤 다시 해 주세요.");
    return res.json();
  }, [token]);

  // 지금 작업을 기록에 적어 둔다 (지은 것이 있을 때만). 잠잠해지면 계정에도 올린다.
  useEffect(() => {
    if (!restored || !workId || !html) return;
    // 기록에는 최근 판 몇 개와 지금 보고 있는 판만 남긴다
    const keep = versions.filter((v, i) => i < WORK_VERSIONS || v.html === html);
    const data = { workId, prompt, html, needsDb, versions: keep, messages, table, code, expiry, published, publishedHtml, gallery, publishedGallery };
    const json = JSON.stringify(data);
    const old = worksRef.current.find((w) => w.id === workId);
    if (old?.data && JSON.stringify(old.data) === json) return; // 바뀐 것이 없으면 그대로 (시각도 그대로)
    const entry = { id: workId, title: workTitle(data), at: Date.now(), meta: metaOf(data), data, owner: uid || old?.owner || "", synced: false };
    setWorks((list) => [entry, ...list.filter((w) => w.id !== workId)]);
    clearTimeout(pushTimer.current);
    if (uid) pushTimer.current = setTimeout(() => pushWork(workId), PUSH_DELAY);
    // prompt 는 일부러 뺐다: 글자를 칠 때마다 기록 전체를 다시 적지 않게
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, uid, workId, html, needsDb, versions, messages, table, code, expiry, published, publishedHtml, gallery, publishedGallery]);

  // 로그인하면 계정의 목록과 맞춘다:
  // 계정 쪽이 더 새것이면 그것을 따르고, 이 브라우저에만 있는 작업은 계정에 올린다.
  useEffect(() => {
    if (!restored || !uid) return;
    let gone = false;
    (async () => {
      let remote;
      try {
        const res = await fetch(WORKS_API, { headers: { Authorization: `Bearer ${await token()}` } });
        if (!res.ok) {
          if (!gone) setCloud(false);
          return;
        }
        remote = (await res.json()).works || [];
      } catch {
        if (!gone) setCloud(false);
        return;
      }
      if (gone) return;
      setCloud(true);

      const local = worksRef.current;
      const cur = workIdRef.current;
      const remoteIds = new Set(remote.map((r) => r.id));
      const next = remote.map((r) => {
        const l = local.find((x) => x.id === r.id);
        if (l?.data && l.at >= r.at) return { ...l, owner: uid };
        return { id: r.id, title: r.title, at: r.at, meta: r.meta || {}, owner: uid, synced: true };
      });
      for (const l of local) {
        if (remoteIds.has(l.id)) continue;
        if (l.owner && l.owner !== uid) next.push(l); // 이 브라우저를 쓴 다른 사람의 작업 (보이지 않게 두기만 한다)
        else if (l.synced && l.id !== cur) continue; // 다른 컴퓨터에서 지운 작업
        else next.push({ ...l, owner: uid, synced: false });
      }
      next.sort((a, b) => b.at - a.at);
      worksRef.current = next;
      setWorks(next);

      for (const w of next) {
        if (gone) return;
        if (w.owner === uid && w.data && !w.synced) await pushWork(w.id);
      }

      // 지금 열어 둔 작업을 다른 컴퓨터에서 더 고쳤으면 그 내용으로 바꾼다
      const stale = next.find((w) => w.id === cur && !w.data);
      if (stale && !gone) {
        try {
          const got = await fetchWork(stale.id);
          if (gone || workIdRef.current !== stale.id) return;
          setWorks((list) => list.map((x) => (x.id === stale.id ? { ...x, data: got.data, at: got.at, synced: true } : x)));
          applyWork(got.data);
          say("다른 컴퓨터에서 고친 내용을 불러왔습니다.");
        } catch {
          /* 못 받으면 지금 화면 그대로 */
        }
      }
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, uid]);

  // 기록에서 골라 이어서 하기 (본문이 계정에만 있으면 받아 온다)
  const openWork = async (w) => {
    if (building || opening) return;
    let data = w.data;
    if (!data) {
      setOpening(w.id);
      try {
        const got = await fetchWork(w.id);
        data = got.data;
        setWorks((list) => list.map((x) => (x.id === w.id ? { ...x, data, at: got.at, synced: true } : x)));
      } catch (e) {
        setError(e.message);
        return;
      } finally {
        setOpening("");
      }
    }
    applyWork(data);
    setWorkId(w.id);
    setAsk("");
    setError("");
    setShowWorks(false);
    say(`「${w.title}」 작업을 이어서 합니다.`);
  };

  const removeWork = async (w) => {
    if (!window.confirm(`「${w.title}」 기록을 지울까요?\n\n이미 펴낸 누리집과 곳간 표는 그대로 남습니다.`)) return;
    if (w.id === workId) clearTimeout(pushTimer.current);
    setWorks((list) => list.filter((x) => x.id !== w.id));
    if (w.id === workId) {
      // 지금 하던 작업을 지웠으면 화면도 비운다
      setWorkId("");
      applyWork({});
      setAsk("");
    }
    if (!uid || cloud === false) return;
    try {
      const res = await fetch(`${WORKS_API}?id=${encodeURIComponent(w.id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
      if (!res.ok) throw new Error();
    } catch {
      setError("계정에 저장된 기록은 지우지 못했습니다. 다시 열면 목록에 또 보일 수 있습니다.");
    }
  };

  const myWorks = works.filter((w) => !w.owner || w.owner === uid);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, building]);

  const curVer = versions.find((v) => v.html === html) || null;
  const nextNo = (versions[0]?.no || versions.length) + 1;

  // ── 짓기 · 고치기 ─────────────────────────────────────────
  // editAsk 가 있으면 지금 판을 이어서 고친다. 없으면 처음 요청(prompt)으로 새로 짓는다.
  const build = async ({ withTable = null, editAsk = "", label = "" } = {}) => {
    const isEdit = !!editAsk && !!html;
    const text = (isEdit ? editAsk : prompt).trim();
    if (!text) {
      setError(isEdit ? "어떻게 고칠지 적어 주세요." : "만들고 싶은 것을 적어 주세요.");
      return;
    }
    // 곳간을 쓰는 판을 고치면 계속 곳간에 저장하게 한다
    const useTable = withTable || (isEdit && curVer?.withDb ? table : null);
    const baseNo = curVer?.no;
    setError("");
    setBuilding(true);
    setStreamInfo({ chars: 0, tail: "" });
    const myMsg = { role: "me", text: label || text, at: Date.now() };
    if (isEdit) setMessages((m) => [...m, myMsg]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const history = isEdit
        ? messages.filter((m) => m.role === "me" && !m.system).map((m) => m.text).slice(-HISTORY_SEND)
        : [];
      const res = await fetch("/api/gongbang", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        body: JSON.stringify({
          prompt: text,
          table: useTable ? { url: useTable.url, name: useTable.name } : undefined,
          edit: isEdit ? { html, history } : undefined,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "짓기에 실패했습니다.");
      }

      const remaining = res.headers.get("X-Gongbang-Remaining");
      const used = Number(res.headers.get("X-Gongbang-Used"));
      if (remaining) {
        setStatus((s) => s && { ...s, used: Number.isFinite(used) ? used : s.used, remaining: remaining === "unlimited" ? null : Number(remaining) });
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let all = "";
      let last = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        all += dec.decode(value, { stream: true });
        const now = Date.now();
        if (now - last > 250) {
          last = now;
          setStreamInfo({ chars: all.length, tail: all.slice(-600) });
        }
      }
      all += dec.decode();

      const out = parseAnswer(all);
      if (out.error) throw new Error(out.error);
      if (!out.html || !out.complete) throw new Error("AI 가 완성된 HTML 을 주지 않았습니다. 다시 해 주세요.");

      const nextNeeds = useTable ? true : out.needsDb;
      const no = isEdit ? nextNo : 1;
      const ver = { html: out.html, needsDb: nextNeeds, withDb: !!useTable, at: Date.now(), no };
      setHtml(out.html);
      setNeedsDb(nextNeeds);
      const fromOld = isEdit && baseNo && baseNo !== versions[0]?.no ? ` (${baseNo}판에서 고침)` : "";
      const aiMsg = { role: "ai", text: (out.note || (isEdit ? "고쳤습니다." : "지었습니다.")) + fromOld, at: Date.now(), no };
      if (isEdit) {
        setVersions((v) => [ver, ...v].slice(0, MAX_VERSIONS));
        setMessages((m) => [...m, aiMsg]);
        setAsk("");
      } else {
        // 새로 짓기는 새 작업: 대화·펴낸 주소·곳간 표를 모두 처음부터
        // (앞 작업의 주소로 다시 펴내 덮어쓰거나, 앞 작업의 표에 섞여 저장되지 않게)
        setWorkId(newWorkId()); // 앞 작업은 작업 기록에 그대로 남는다
        setVersions([ver]);
        setMessages([{ role: "me", text, at: myMsg.at }, aiMsg]);
        setPublished("");
        setPublishedHtml("");
        setTable(null);
        setCode(suggestCode(out.html, text));
      }
      say(withTable ? "곳간을 붙였습니다. 미리보기에서 저장해 보세요." : isEdit ? `${no}판으로 고쳤습니다.` : "다 지었습니다. 오른쪽에서 써 보고, 고칠 점을 말해 주세요.");
    } catch (e) {
      if (e.name === "AbortError") {
        if (isEdit) setMessages((m) => [...m, { role: "ai", text: "멈췄습니다. 지금 판은 그대로예요.", at: Date.now(), failed: true }]);
      } else {
        const msg = e.message === "Failed to fetch" ? "네트워크 오류가 났습니다. 다시 해 주세요." : e.message;
        setError(msg);
        if (isEdit) setMessages((m) => [...m, { role: "ai", text: `못 고쳤어요: ${msg}`, at: Date.now(), failed: true }]);
      }
    } finally {
      setBuilding(false);
      abortRef.current = null;
    }
  };

  const sendAsk = () => {
    if (!building && ask.trim()) build({ editAsk: ask });
  };

  const stop = () => abortRef.current?.abort();

  // ── 펴내기 ──────────────────────────────────────────────
  const publish = async () => {
    if (!html) return;
    const c = code.trim();
    if (!c) {
      setError("펴낼 주소를 적어 주세요.");
      return;
    }
    setError("");
    setPublishing(true);
    try {
      const res = await fetch("/api/drop", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        // 같은 주소를 이미 내가 쓰고 있으면 /api/drop 이 알아서 교체한다
        body: JSON.stringify({ code: c, html, expiry, gallery, replaceCode: published && published !== c ? published : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "펴내기에 실패했습니다.");
        return;
      }
      setPublished(data.code);
      setCode(data.code);
      setPublishedHtml(html);
      setPublishedGallery(!!data.inGallery);
      const where = data.inGallery ? " 누리집 갤러리에도 올렸습니다." : "";
      say((data.replaced ? "다시 펴냈습니다. 같은 주소에 새 판이 올라갔습니다." : "펴냈습니다! 주소를 학생들에게 나눠 주세요.") + where);
    } catch {
      setError("네트워크 오류가 났습니다.");
    } finally {
      setPublishing(false);
    }
  };

  // ── 곳간 연결 ────────────────────────────────────────────
  const connectDb = async () => {
    if (!consented && !agree) {
      setError("개인정보를 넣지 않겠다는 항목에 동의해 주세요. (처음 한 번만)");
      return;
    }
    setError("");
    setConnecting(true);
    try {
      const headers = { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` };
      if (!consented) {
        const r = await fetch("/api/db/consent", { method: "POST", headers, body: "{}" });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "동의를 저장하지 못했습니다.");
        setConsented(true);
      }
      // 이 작업에 이미 만든 표가 있으면 그대로 쓴다 (예전 판으로 돌아가 다시 붙일 때 표가 늘지 않게)
      let t = table;
      if (!t) {
        const name = (titleOf(html) || prompt.trim().slice(0, 20) || "공방 기록").slice(0, 40);
        const res = await fetch("/api/db", { method: "POST", headers, body: JSON.stringify({ name }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "곳간 표를 만들지 못했습니다.");
        t = { id: data.table.id, url: data.table.url, name: data.table.name };
        setTable(t);
      }
      setConnecting(false);
      // 처음부터 다시 짓지 않고, 지금 판에 곳간만 붙여 고친다
      await build({ withTable: t, editAsk: CONNECT_ASK, label: `🗄️ 곳간 「${t.name}」 연결` });
    } catch (e) {
      setError(e.message);
    } finally {
      setConnecting(false);
    }
  };

  // ── 새로 시작 ────────────────────────────────────────────
  const reset = () => {
    // 지금 작업은 「작업 기록」에 남으므로 묻지 않고 비운다
    setWorkId("");
    setPrompt("");
    setHtml("");
    setNeedsDb(null);
    setVersions([]);
    setMessages([]);
    setAsk("");
    setTable(null);
    setCode("");
    setPublished("");
    setPublishedHtml("");
    setError("");
    if (html) say("지금 작업은 「작업 기록」에 남겼습니다.");
  };

  const openUrl = published ? `${typeof window === "undefined" ? "" : window.location.origin}/${encodeURIComponent(published)}` : "";
  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(`${hostName()}/${published}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* 복사가 막힌 브라우저 */
    }
  };

  const srcDoc = useMemo(() => previewDoc(html), [html]);
  const dirty = !!published && html !== publishedHtml;
  const remainingText = status ? (status.remaining === null ? "무제한" : `${status.remaining}번`) : "…";
  const outOfTries = status && status.remaining !== null && status.remaining <= 0;

  // ── 화면: 로그인·권한 ─────────────────────────────────────
  if (user === undefined) {
    return <div className={css.page}><p className={css.loading}>불러오는 중…</p></div>;
  }

  if (!user) {
    return (
      <div className={css.page}>
        <div className={css.gate}>
          <div className={css.gateIcon} aria-hidden="true">🛠️</div>
          <h1>누리집 공방</h1>
          <p>우리말로 부탁하면 누리집을 짓고, 외솔.한국 주소로 바로 펴냅니다.</p>
          <p className={css.muted}>연수 수강 코드를 받으셨다면 가입·로그인한 뒤 이 화면에서 넣어 주세요.</p>
          <Link href="/login" className={css.primary}>선생님 로그인</Link>
        </div>
      </div>
    );
  }

  if (status && !status.allowed) {
    return (
      <div className={css.page}>
        <div className={css.gate}>
          <div className={css.gateIcon} aria-hidden="true">🔒</div>
          <h1>누리집 공방은 외솔·쌤동네 등급에서 열립니다</h1>
          <p>
            지금 등급: <TierBadge user={user} size="md" />
          </p>
          {status.trial?.available && (
            <div className={css.trial}>
              <strong>먼저 써 보고 싶다면</strong>
              <p>{status.trial.days}일 동안 하루 {status.trial.perDay}번까지 지어 볼 수 있습니다. 한 계정에 한 번입니다.</p>
              <button type="button" className={css.primary} onClick={startTrial} disabled={trialStarting}>
                {trialStarting ? "여는 중…" : `${status.trial.days}일 체험하기`}
              </button>
              {trialMsg && <p className={css.error} role="alert">{trialMsg}</p>}
            </div>
          )}
          {status.trial?.ended && (
            <p className={css.trialEnded}>체험 기간이 끝났습니다. 체험하며 펴낸 누리집은 그대로 열립니다.</p>
          )}
          <form
            className={css.redeem}
            onSubmit={(e) => { e.preventDefault(); redeem(); }}
          >
            <label htmlFor="redeem-code">연수 수강 코드가 있나요?</label>
            <div>
              <input
                id="redeem-code"
                value={redeemInput}
                onChange={(e) => setRedeemInput(e.target.value)}
                placeholder="강사에게 받은 코드"
                autoComplete="off"
                maxLength={40}
              />
              <button type="submit" className={css.primary} disabled={redeeming || !redeemInput.trim()}>
                {redeeming ? "확인 중…" : "코드 넣기"}
              </button>
            </div>
            {redeemMsg && <p className={css.error} role="alert">{redeemMsg}</p>}
          </form>
          <p className={css.muted}>
            공방이 열리기 전에도 「말로 짓는 누리집」에서 AI 로 만든 HTML 을 펴내고 곳간에 연결할 수 있습니다.
          </p>
          <Link href="/#vibe" className={css.secondary}>말로 짓는 누리집으로</Link>
        </div>
      </div>
    );
  }

  // ── 화면: 공방 ──────────────────────────────────────────
  return (
    <div className={css.page}>
      <header className={css.head}>
        <div>
          <h1 className={css.title}>
            🛠️ 누리집 공방 <TierBadge user={user} size="md" />
          </h1>
          <p className={css.sub}>말하면 뚝딱. 짓고, 써 보고, 바로 펴냅니다.</p>
        </div>
        <div className={css.headSide}>
          {status?.trial?.until && (
            <span className={css.trialBadge} title="체험이 끝나도 펴낸 누리집은 그대로 열립니다">
              체험 중 · {fmtUntil(status.trial.until)}까지
            </span>
          )}
          <span className={css.quota} title="짓기·고치기·곳간 붙이기를 합친 오늘 남은 횟수">
            오늘 남은 횟수 <strong>{remainingText}</strong>
          </span>
          <button
            type="button"
            className={css.ghost}
            onClick={() => setShowWorks((v) => !v)}
            disabled={building}
            aria-expanded={showWorks}
            aria-controls="gongbang-works"
          >
            작업 기록{myWorks.length > 0 && <strong className={css.worksCount}>{myWorks.length}</strong>}
          </button>
          <button type="button" className={css.ghost} onClick={reset} disabled={building}>새로 시작</button>
        </div>
      </header>

      {showWorks && (
        <section id="gongbang-works" className={css.works} aria-label="작업 기록">
          <div className={css.worksHead}>
            <h2>작업 기록</h2>
            <button type="button" className={css.ghost} onClick={() => setShowWorks(false)}>닫기</button>
          </div>
          {myWorks.length === 0 ? (
            <p className={css.worksEmpty}>아직 기록이 없습니다. 누리집을 지으면 여기에 쌓입니다.</p>
          ) : (
            <ul className={css.worksList}>
              {myWorks.map((w) => (
                <li key={w.id} className={w.id === workId ? css.workOn : ""}>
                  <div className={css.workInfo}>
                    <strong>{w.title}</strong>
                    <span>
                      {whenText(w.at)} · {w.meta?.no || 1}판
                      {w.meta?.published ? ` · 펴냄: ${hostName()}/${w.meta.published}` : ""}
                      {w.meta?.table ? " · 곳간" : ""}
                    </span>
                  </div>
                  {w.id === workId ? (
                    <em className={css.workNow}>지금 작업</em>
                  ) : (
                    <button type="button" className={css.workOpen} onClick={() => openWork(w)} disabled={!!opening}>
                      {opening === w.id ? "불러오는 중…" : "이어서 하기"}
                    </button>
                  )}
                  <button type="button" className={css.workDel} onClick={() => removeWork(w)} aria-label={`${w.title} 기록 지우기`}>지우기</button>
                </li>
              ))}
            </ul>
          )}
          <p className={css.worksNote}>
            {cloud
              ? `기록은 계정에 저장되어, 다른 컴퓨터에서 로그인해도 이어서 할 수 있습니다(최근 ${MAX_WORKS}개, 작업마다 최근 판 ${WORK_VERSIONS}개).`
              : `지금은 기록이 이 브라우저에만 남습니다(최근 ${MAX_WORKS}개, 작업마다 최근 판 ${WORK_VERSIONS}개). 다른 컴퓨터에서는 보이지 않습니다.`}
          </p>
        </section>
      )}

      {status && !status.ready && (
        <p className={css.notice}>AI 연결을 준비하고 있습니다. 조금만 기다려 주세요. (관리자: OPENAI_API_KEY 설정 필요)</p>
      )}

      <div className={css.layout}>
        {/* 왼쪽: 부탁하기 · 펴내기 · 곳간 */}
        <section className={css.panel} aria-label="짓기">
          {!html ? (
            <>
              <h2 className={css.step}><span>1</span> 무엇을 지을까요?</h2>
              <div className={css.examples}>
                {EXAMPLES.map((ex) => (
                  <button key={ex.label} type="button" className={css.chip} onClick={() => setPrompt(ex.text)} disabled={building}>
                    {ex.label}{ex.needsDb && <em>곳간</em>}
                  </button>
                ))}
              </div>
              <textarea
                className={css.prompt}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, PROMPT_MAX))}
                placeholder={"예) 우리 반 6모둠 점수판을 만들어 줘. 모둠 버튼을 누르면 1점씩 올라가고, 교실 TV 에서 잘 보이게 크게."}
                rows={7}
                disabled={building}
              />
              <div className={css.row}>
                <span className={css.count}>{prompt.length} / {PROMPT_MAX}</span>
                {building ? (
                  <button type="button" className={css.secondary} onClick={stop}>멈추기</button>
                ) : (
                  <button
                    type="button"
                    className={css.primary}
                    onClick={() => build()}
                    disabled={!prompt.trim() || outOfTries || (status && !status.ready)}
                  >
                    짓기
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 className={css.step}><span>1</span> 말로 고치기</h2>
              <div className={css.chat} aria-live="polite">
                {messages.map((m, i) => (
                  <div key={m.at + ":" + i} className={`${css.msg} ${m.role === "me" ? css.msgMe : css.msgAi} ${m.failed ? css.msgFail : ""}`}>
                    {m.role === "ai" && m.no && (
                      <button
                        type="button"
                        className={`${css.msgVer} ${versions.find((v) => v.no === m.no)?.html === html ? css.verOn : ""}`}
                        onClick={() => {
                          const v = versions.find((x) => x.no === m.no);
                          if (v) { setHtml(v.html); setNeedsDb(v.needsDb); }
                        }}
                        disabled={building || !versions.some((v) => v.no === m.no)}
                        title="이 판 보기"
                      >
                        {m.no}판
                      </button>
                    )}
                    {m.text}
                  </div>
                ))}
                {building && <div className={`${css.msg} ${css.msgAi}`}>✍️ {streamInfo.chars > 0 ? `고치는 중… ${streamInfo.chars.toLocaleString()}자` : "생각하는 중…"}</div>}
                <div ref={chatEndRef} />
              </div>
              <div className={css.examples}>
                {EDIT_EXAMPLES.map((t) => (
                  <button key={t} type="button" className={css.chip} onClick={() => setAsk((a) => (a ? a + ", " : "") + t)} disabled={building}>
                    {t}
                  </button>
                ))}
              </div>
              <textarea
                className={css.prompt}
                value={ask}
                onChange={(e) => setAsk(e.target.value.slice(0, PROMPT_MAX))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendAsk(); }
                }}
                placeholder={"예) 제목을 더 크게 하고, 6모둠을 8모둠으로 늘려 줘."}
                rows={3}
                disabled={building}
              />
              <div className={css.row}>
                <span className={css.count}>
                  {curVer?.no ? `${curVer.no}판을 고칩니다` : ""} · Ctrl+Enter
                </span>
                {building ? (
                  <button type="button" className={css.secondary} onClick={stop}>멈추기</button>
                ) : (
                  <button
                    type="button"
                    className={css.primary}
                    onClick={sendAsk}
                    disabled={!ask.trim() || outOfTries || (status && !status.ready)}
                  >
                    고치기
                  </button>
                )}
              </div>
              <details className={css.restart}>
                <summary>처음 요청을 바꿔 새로 짓기</summary>
                <textarea
                  className={css.prompt}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value.slice(0, PROMPT_MAX))}
                  rows={5}
                  disabled={building}
                />
                <div className={css.row}>
                  <span className={css.count}>새 작업으로 1판부터 시작합니다. 이미 펴낸 누리집과 곳간 표는 그대로 남고, 주소는 새로 정합니다.</span>
                  <button
                    type="button"
                    className={css.secondary}
                    onClick={() => build()}
                    disabled={building || !prompt.trim() || outOfTries || (status && !status.ready)}
                  >
                    새로 짓기
                  </button>
                </div>
              </details>
            </>
          )}

          {building && !html && (
            <div className={css.progress} aria-live="polite">
              <div className={css.spinner} aria-hidden="true" />
              <div>
                <strong>짓는 중…</strong> {streamInfo.chars > 0 ? `${streamInfo.chars.toLocaleString()}자` : "AI 가 생각하고 있어요"}
                <pre className={css.tail}>{streamInfo.tail}</pre>
              </div>
            </div>
          )}

          {error && <p className={css.error} role="alert">{error}</p>}
          {flash && <p className={css.flash} role="status">{flash}</p>}

          {html && !building && (
            <>
              <h2 className={css.step}><span>2</span> 펴내기</h2>
              <div className={css.publish}>
                <label className={css.addr}>
                  <span>{hostName()}/</span>
                  <input value={code} onChange={(e) => setCode(e.target.value.trim())} placeholder="우리반점수" maxLength={30} />
                </label>
                <select value={expiry} onChange={(e) => setExpiry(e.target.value)} aria-label="유지 기간" className={css.select}>
                  {EXPIRY.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <label className={css.galleryCheck}>
                <input type="checkbox" checked={gallery} onChange={(e) => setGallery(e.target.checked)} />
                <span>
                  <strong>누리집 갤러리에 올리기</strong>
                  <small>다른 선생님들이 <Link href="/갤러리" target="_blank">외솔.한국/갤러리</Link>에서 보고 참고할 수 있어요.</small>
                </span>
              </label>
              <button type="button" className={css.primary} onClick={publish} disabled={publishing || (!!published && !dirty && published === code && gallery === publishedGallery)}>
                {publishing ? "펴내는 중…" : published ? (dirty || published !== code || gallery !== publishedGallery ? "다시 펴내기" : "펴냄 ✓") : "펴내기"}
              </button>
              {published && (
                <div className={css.done}>
                  <a href={openUrl} target="_blank" rel="noreferrer">{hostName()}/{published}</a>
                  <button type="button" className={css.ghost} onClick={copyUrl}>{copied ? "복사됨" : "주소 복사"}</button>
                  {dirty && <span className={css.dirty}>새 판이 아직 안 올라갔어요</span>}
                </div>
              )}

              {(needsDb || table) && (
                <>
                  <h2 className={css.step}><span>3</span> 기록 곳간</h2>
                  {table && curVer?.withDb ? (
                    <div className={css.dbOn}>
                      <strong>✅ 곳간 연결됨</strong> 「{table.name}」
                      <p className={css.muted}>
                        학생들이 남긴 기록은 <Link href="/#db">기록 곳간</Link> 탭에서 보고, 지우고, CSV 로 내려받을 수 있어요.
                        {published && dirty && " 곳간을 붙인 판을 「다시 펴내기」로 올려 주세요."}
                      </p>
                    </div>
                  ) : (
                    <div className={css.dbAsk}>
                      <p>
                        이 누리집은 <strong>기록을 모아 두어야</strong> 제대로 쓸 수 있어요. 곳간을 연결하면 표를 만들고, 지금 판이 그 표에 저장하도록 고칩니다.
                        {!(status?.remaining === null) && " (1번 씀)"}
                      </p>
                      {!consented && (
                        <label className={css.agree}>
                          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                          학생 이름·전화번호 같은 개인정보는 기록하지 않겠습니다.
                        </label>
                      )}
                      <button type="button" className={css.db} onClick={connectDb} disabled={connecting || building || outOfTries}>
                        {connecting ? "곳간 만드는 중…" : "곳간 연결"}
                      </button>
                    </div>
                  )}
                </>
              )}

            </>
          )}
        </section>

        {/* 오른쪽: 미리보기 */}
        <section className={css.previewWrap} aria-label="미리보기">
          <div className={css.previewBar}>
            <span className={css.dots} aria-hidden="true"><i /><i /><i /></span>
            <span className={css.previewTitle}>{html ? titleOf(html) || "미리보기" : "미리보기"}</span>
            {table && curVer?.withDb && <span className={css.liveTag}>실제 곳간에 저장됨</span>}
          </div>
          {html ? (
            <iframe
              key={(curVer?.at || 0) + ":" + html.length}
              className={css.preview}
              title="지은 누리집 미리보기"
              srcDoc={srcDoc}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
            />
          ) : (
            <div className={css.empty}>
              {building ? "다 지으면 여기에 나타나요." : "왼쪽에 만들고 싶은 것을 적고 「짓기」를 누르세요."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
