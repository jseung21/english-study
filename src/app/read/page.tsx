"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { todaySeoul } from "@/lib/date";
import { speak, stopSpeaking } from "@/lib/speech";
import { loadEbook } from "@/lib/library";
import { loadDict, lookupWord, type DictResult } from "@/lib/dict";
import type { Book, EbookContent, LibraryBook } from "@/lib/types";

type Def = { lemma: string; pos: string; meaning: string; sentence_ko: string };
type Sel = { word: string; sentence: string };

const IDLE_LIMIT = 180; // 3분 이상 조작이 없으면 독서 시간에서 제외
const RATES = [
  { v: 0.6, label: "아주 느리게" },
  { v: 0.75, label: "느리게" },
  { v: 0.9, label: "조금 느리게" },
  { v: 1, label: "보통" },
  { v: 1.15, label: "조금 빠르게" },
  { v: 1.3, label: "빠르게" },
];

/** 긴 문단은 브라우저에 따라 중간에 끊기므로 문장 단위로 나눠 읽는다 */
function sentencesOf(text: string): string[] {
  const parts = text.replace(/\s+/g, " ").match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*\s*|$)/g) ?? [text];
  const out: string[] = [];
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    // 너무 짧은 조각은 앞 문장에 붙임
    if (out.length && (p.length < 12 || out[out.length - 1].length < 12)) out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out;
}

export default function ReaderPage() {
  const me = useMe();
  const router = useRouter();
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<EbookContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [font, setFont] = useState(19);
  const [sepia, setSepia] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [sel, setSel] = useState<Sel | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [reading, setReading] = useState<number | null>(null); // TTS 중인 문단
  const [readMode, setReadMode] = useState<"page" | "para" | null>(null);
  const [rate, setRate] = useState(0.9);
  const [showRate, setShowRate] = useState(false);
  const rateRef = useRef(0.9);
  const [seconds, setSeconds] = useState(0);

  // 기록용 ref
  const startPage = useRef(1);
  const logId = useRef<string | null>(null);
  const lastActivity = useRef(0);
  const secondsRef = useRef(0);
  const pageRef = useRef(1);
  const ttsToken = useRef(0);
  const touchX = useRef<number | null>(null);

  // 초기 로드
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) {
      setError("읽을 책이 지정되지 않았어요.");
      return;
    }
    try {
      const pref = JSON.parse(localStorage.getItem("reader-ui") ?? "{}");
      if (typeof pref.font === "number") setFont(pref.font);
      if (typeof pref.sepia === "boolean") setSepia(pref.sepia);
      if (typeof pref.rate === "number" && pref.rate >= 0.5 && pref.rate <= 1.5) {
        setRate(pref.rate);
        rateRef.current = pref.rate;
      }
    } catch {}
    (async () => {
      const sb = supabase();
      const { data: b, error: be } = await sb.from("books").select("*").eq("id", id).eq("user_id", me.userId).maybeSingle();
      if (be || !b) return setError("책을 찾을 수 없어요.");
      if (!b.library_book_id) return setError("이 책은 앱에서 읽을 수 있는 전자책이 아니에요.");
      const { data: lib } = await sb.from("library_books").select("*").eq("id", b.library_book_id).maybeSingle();
      if (!lib) return setError("전자책 정보를 찾을 수 없어요.");
      let json: EbookContent;
      try {
        json = await loadEbook(lib as LibraryBook);
      } catch (e) {
        return setError((e as Error).message);
      }
      const start = Math.min(Math.max(1, b.current_page || 1), json.totalPages);
      startPage.current = start;
      pageRef.current = start;
      setPage(start);
      setBook(b as Book);
      setContent(json);
      const { data: v } = await sb.from("vocab").select("word").eq("user_id", me.userId).eq("book_id", id);
      setSaved(new Set((v ?? []).map((x) => x.word.toLowerCase())));
    })();
  }, [me.userId]);

  // 사전은 첫 단어를 누르기 전에 미리 받아 둔다
  useEffect(() => {
    const t = setTimeout(() => loadDict().catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("reader-ui", JSON.stringify({ font, sepia, rate }));
    } catch {}
  }, [font, sepia, rate]);

  function changeRate(v: number) {
    setRate(v); // 읽는 중이면 다음 문장부터 바로 적용
    rateRef.current = v;
    setShowRate(false);
  }

  // 독서 시간 측정 (화면이 보이고, 최근 3분 내 조작이 있을 때만)
  useEffect(() => {
    const bump = () => (lastActivity.current = Date.now());
    bump();
    const evs = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      if (document.visibilityState === "visible" && (Date.now() - lastActivity.current) / 1000 < IDLE_LIMIT) {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }
    }, 1000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(t);
    };
  }, []);

  /** 책갈피(현재 쪽)와 오늘 독서 기록 저장 */
  const save = useCallback(async () => {
    if (!book || !content) return;
    const sb = supabase();
    const p = pageRef.current;
    const finished = p >= content.totalPages;
    await sb
      .from("books")
      .update({
        current_page: p,
        total_pages: content.totalPages,
        ...(finished && book.status !== "done" ? { status: "done", finished_on: todaySeoul() } : {}),
        ...(book.status === "wish" && !finished ? { status: "reading" } : {}),
        ...(!book.started_on ? { started_on: todaySeoul() } : {}),
      })
      .eq("id", book.id);
    const minutes = Math.floor(secondsRef.current / 60);
    if (minutes < 1) return;
    if (!logId.current) {
      const { data } = await sb
        .from("reading_logs")
        .insert({ book_id: book.id, log_date: todaySeoul(), page_from: startPage.current, page_to: p, minutes, memo: "📖 앱에서 읽음" })
        .select("id")
        .single();
      if (data) logId.current = data.id;
    } else {
      await sb.from("reading_logs").update({ minutes, page_to: p }).eq("id", logId.current);
    }
  }, [book, content]);

  // 쪽이 바뀌면 잠시 후 저장, 1분마다 저장, 페이지를 떠날 때 저장
  useEffect(() => {
    pageRef.current = page;
    if (!book) return;
    const t = setTimeout(save, 1500);
    return () => clearTimeout(t);
  }, [page, book, save]);
  useEffect(() => {
    const t = setInterval(save, 60000);
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
    };
  }, [save]);

  const stopTts = useCallback(() => {
    ttsToken.current++;
    stopSpeaking();
    setReading(null);
    setReadMode(null);
  }, []);

  const go = useCallback(
    (p: number) => {
      if (!content) return;
      stopTts();
      setSel(null);
      setPage(Math.min(content.totalPages, Math.max(1, p)));
      window.scrollTo({ top: 0 });
    },
    [content, stopTts],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(pageRef.current + 1);
      else if (e.key === "ArrowLeft") go(pageRef.current - 1);
      else if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  async function exit() {
    stopTts();
    await save();
    router.push("/books");
  }

  /** 문단 하나를 문장 단위로 읽는다. 중간에 멈추면 false */
  async function speakPara(text: string, token: number): Promise<boolean> {
    for (const s of sentencesOf(text)) {
      if (ttsToken.current !== token) return false;
      await speak(s, rateRef.current);
    }
    return ttsToken.current === token;
  }

  /** 이 쪽 전체 읽기 */
  async function readAloud() {
    if (!content) return;
    if (readMode === "page") return stopTts();
    stopSpeaking();
    const token = ++ttsToken.current;
    setReadMode("page");
    const paras = content.pages[page - 1].p;
    for (let i = 0; i < paras.length; i++) {
      if (ttsToken.current !== token) return;
      setReading(i);
      if (!(await speakPara(paras[i], token))) return;
    }
    if (ttsToken.current === token) {
      setReading(null);
      setReadMode(null);
    }
  }

  /** 문단 하나만 읽기 (같은 문단을 다시 누르면 멈춤) */
  async function readParagraph(i: number) {
    if (!content) return;
    if (readMode === "para" && reading === i) return stopTts();
    stopSpeaking();
    const token = ++ttsToken.current;
    setReadMode("para");
    setReading(i);
    await speakPara(content.pages[page - 1].p[i], token);
    if (ttsToken.current === token) {
      setReading(null);
      setReadMode(null);
    }
  }

  const pg = content?.pages[page - 1];
  const chapterIdx = pg?.c ?? 0;
  const chapter = content?.toc[chapterIdx];
  const isChapterStart = !!content && !!chapter && chapter.page === page;

  if (error)
    return (
      <div className="card p-8 text-center space-y-4">
        <p className="text-slate-600">{error}</p>
        <button className="btn" onClick={() => router.push("/books")}>
          책장으로
        </button>
      </div>
    );
  if (!content || !book || !pg) return <div className="fixed inset-0 z-40 bg-white flex items-center justify-center text-slate-400">책을 펼치는 중…</div>;

  const pct = Math.round((page / content.totalPages) * 100);
  const bg = sepia ? "bg-[#f6efe1] text-[#3b2f20]" : "bg-white text-slate-800";

  return (
    <div className={`fixed inset-0 z-40 flex flex-col ${bg}`}>
      {/* 상단 바 */}
      <div className={`flex items-center gap-2 px-3 h-12 border-b ${sepia ? "border-[#e6dcc6]" : "border-slate-200"} shrink-0`}>
        <button className="px-2 py-1 text-sm rounded hover:bg-black/5" onClick={exit}>
          ← 책장
        </button>
        <div className="flex-1 min-w-0 text-center text-xs leading-tight">
          <div className="font-semibold truncate">{content.title}</div>
          <div className="opacity-60 truncate">{chapter?.title}</div>
        </div>
        <button className="px-2 py-1 text-sm rounded hover:bg-black/5" onClick={() => setShowToc(true)} title="목차">
          ☰
        </button>
        <button className="px-2 py-1 text-sm rounded hover:bg-black/5" onClick={() => setFont((f) => Math.max(14, f - 2))} title="글자 작게">
          A−
        </button>
        <button className="px-2 py-1 text-sm rounded hover:bg-black/5" onClick={() => setFont((f) => Math.min(30, f + 2))} title="글자 크게">
          A+
        </button>
        <button className="px-2 py-1 text-sm rounded hover:bg-black/5" onClick={() => setSepia((s) => !s)} title="종이 색">
          {sepia ? "☀️" : "📜"}
        </button>
        <div className="relative">
          <button className="px-2 py-1 text-xs rounded hover:bg-black/5 tabular-nums font-semibold" onClick={() => setShowRate((v) => !v)} title="읽기 속도">
            {rate.toFixed(2).replace(/0$/, "")}×
          </button>
          {showRate && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setShowRate(false)} />
              <div className="absolute right-0 top-9 z-30 w-44 rounded-xl bg-white text-slate-800 shadow-lg ring-1 ring-black/10 p-1">
                <div className="px-3 py-1.5 text-xs text-slate-500">읽기 속도</div>
                {RATES.map((r) => (
                  <button
                    key={r.v}
                    onClick={() => changeRate(r.v)}
                    className={`w-full flex items-center rounded-lg px-3 py-2 text-sm ${rate === r.v ? "bg-emerald-50 text-emerald-700 font-semibold" : "hover:bg-slate-50"}`}
                  >
                    <span className="flex-1 text-left">{r.label}</span>
                    <span className="tabular-nums text-xs">{r.v}×</span>
                  </button>
                ))}
                <button className="w-full mt-1 rounded-lg px-3 py-2 text-xs text-slate-500 hover:bg-slate-50" onClick={() => speak("This is how fast I will read.", rate)}>
                  🔈 미리 듣기
                </button>
              </div>
            </>
          )}
        </div>
        <button
          className={`px-2 py-1 text-sm rounded ${readMode === "page" ? "bg-emerald-600 text-white" : "hover:bg-black/5"}`}
          onClick={readAloud}
          title="이 쪽 전체 소리로 읽기"
        >
          {readMode === "page" ? "■" : "🔊"}
        </button>
      </div>

      {/* 본문 */}
      <div
        className="flex-1 overflow-y-auto"
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 70) go(page + (dx < 0 ? 1 : -1));
        }}
      >
        <article className="mx-auto max-w-2xl pl-8 pr-5 sm:px-10 py-8" style={{ fontSize: font, lineHeight: 1.75, fontFamily: "Georgia, 'Times New Roman', serif" }}>
          {isChapterStart && (
            <h2 className="text-center mb-8" style={{ fontSize: font * 1.25 }}>
              {chapter!.title.split(" · ").map((t, i) => (
                <div key={i} className={i === 0 ? "text-sm tracking-widest uppercase opacity-60 mb-1" : "font-bold"}>
                  {t}
                </div>
              ))}
            </h2>
          )}
          {pg.p.map((para, i) => {
            const active = reading === i;
            const paraPlaying = active && readMode === "para";
            return (
              <div key={i} className="group relative">
                <button
                  onClick={() => readParagraph(i)}
                  title={paraPlaying ? "멈추기" : "이 단락만 듣기"}
                  aria-label={paraPlaying ? "멈추기" : "이 단락만 듣기"}
                  className={`absolute -left-7 sm:-left-9 top-1 h-6 w-6 rounded-full flex items-center justify-center text-[11px] transition ${
                    paraPlaying
                      ? "bg-emerald-600 text-white opacity-100"
                      : "bg-black/5 text-emerald-700 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-emerald-100"
                  }`}
                  style={{ fontFamily: "system-ui, sans-serif" }}
                >
                  {paraPlaying ? "■" : "▶"}
                </button>
                <p className={`mb-5 whitespace-pre-line rounded transition-colors ${active ? "bg-emerald-100/70" : ""}`} style={{ textIndent: para.includes("\n") ? 0 : "1.5em" }}>
                  <Tokens text={para} saved={saved} onWord={(w) => setSel({ word: w, sentence: sentenceOf(para, w) })} />
                </p>
              </div>
            );
          })}
          <p className="text-center text-xs opacity-40 mt-10">
            단어를 누르면 뜻 · 단락 옆 ▶ 를 누르면 그 단락만 듣기 · ← → 키나 좌우로 밀어서 쪽 넘김
          </p>
        </article>
      </div>

      {/* 하단 바 */}
      <div className={`shrink-0 border-t ${sepia ? "border-[#e6dcc6]" : "border-slate-200"} px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]`}>
        <input
          type="range"
          min={1}
          max={content.totalPages}
          value={page}
          onChange={(e) => go(Number(e.target.value))}
          className="w-full accent-emerald-600"
          aria-label="쪽 이동"
        />
        <div className="flex items-center gap-2">
          <button className="rounded-lg px-4 py-2 text-sm bg-black/5 disabled:opacity-30" onClick={() => go(page - 1)} disabled={page <= 1}>
            ◀ 이전
          </button>
          <div className="flex-1 text-center text-xs opacity-70 tabular-nums">
            {page} / {content.totalPages}쪽 · {pct}% · 이번에 {Math.floor(seconds / 60)}분 읽음
          </div>
          <button className="rounded-lg px-4 py-2 text-sm bg-emerald-600 text-white disabled:opacity-30" onClick={() => go(page + 1)} disabled={page >= content.totalPages}>
            다음 ▶
          </button>
        </div>
      </div>

      {showToc && (
        <div className="absolute inset-0 z-10 bg-black/40" onClick={() => setShowToc(false)}>
          <div className="absolute right-0 top-0 bottom-0 w-80 max-w-[85%] bg-white text-slate-800 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b font-semibold flex items-center">
              목차
              <button className="ml-auto text-xl" onClick={() => setShowToc(false)}>
                ✕
              </button>
            </div>
            <ul>
              {content.toc.map((t, i) => (
                <li key={i}>
                  <button
                    className={`w-full text-left px-4 py-3 text-sm border-b border-slate-100 ${i === chapterIdx ? "bg-emerald-50 font-semibold" : "hover:bg-slate-50"}`}
                    onClick={() => {
                      setShowToc(false);
                      go(t.page);
                    }}
                  >
                    <div className="flex gap-2">
                      <span className="flex-1">{t.title.replace(" · ", " — ")}</span>
                      <span className="text-xs text-slate-400">{t.page}쪽</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {sel && (
        <WordSheet
          sel={sel}
          bookId={book.id}
          isSaved={saved.has(sel.word.toLowerCase())}
          onClose={() => setSel(null)}
          onSaved={(w) => setSaved((s) => new Set(s).add(w.toLowerCase()))}
        />
      )}
    </div>
  );
}

/** 문단을 단어 단위로 눌러볼 수 있게 */
function Tokens({ text, saved, onWord }: { text: string; saved: Set<string>; onWord: (w: string) => void }) {
  const parts = useMemo(() => text.split(/([A-Za-z]+(?:['’][A-Za-z]+)*)/), [text]);
  return (
    <>
      {parts.map((t, i) =>
        i % 2 === 1 ? (
          <span
            key={i}
            onClick={() => onWord(t)}
            className={`cursor-pointer rounded hover:bg-amber-200/60 ${saved.has(t.toLowerCase()) ? "underline decoration-amber-500 decoration-2 underline-offset-4" : ""}`}
          >
            {t}
          </span>
        ) : (
          <Fragment key={i}>{t}</Fragment>
        ),
      )}
    </>
  );
}

function sentenceOf(para: string, word: string): string {
  const sentences = para.replace(/\n/g, " ").match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) ?? [para];
  const re = new RegExp(`\\b${word.replace(/[’']/g, "['’]")}\\b`);
  return (sentences.find((s) => re.test(s)) ?? para).trim();
}

const defCache = new Map<string, Def>();

function WordSheet({
  sel,
  bookId,
  isSaved,
  onClose,
  onSaved,
}: {
  sel: Sel;
  bookId: string;
  isSaved: boolean;
  onClose: () => void;
  onSaved: (w: string) => void;
}) {
  const key = `${sel.word.toLowerCase()}|${sel.sentence}`;
  const [def, setDef] = useState<Def | null>(defCache.get(key) ?? null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [meaning, setMeaning] = useState(def?.meaning ?? "");
  const [done, setDone] = useState(isSaved);
  const [dict, setDict] = useState<DictResult | null | undefined>(undefined); // undefined = 찾는 중
  const meaningTouched = useRef(!!def);

  useEffect(() => {
    speak(sel.word, 0.85);
  }, [sel.word]);

  // 사전 뜻은 바로 표시 (AI 없이)
  useEffect(() => {
    let alive = true;
    lookupWord(sel.word)
      .then((r) => {
        if (!alive) return;
        setDict(r);
        if (r && !meaningTouched.current) setMeaning(r.senses.slice(0, 2).map((x) => x.ko).join("; "));
      })
      .catch(() => alive && setDict(null));
    return () => {
      alive = false;
    };
  }, [sel.word]);

  async function lookup() {
    setLoading(true);
    setErr(null);
    try {
      const { data: s } = await supabase().auth.getSession();
      const res = await fetch("/api/define", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token}` },
        body: JSON.stringify({ word: sel.word, sentence: sel.sentence }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "실패");
      defCache.set(key, j);
      setDef(j);
      meaningTouched.current = true;
      setMeaning(j.meaning);
    } catch (e) {
      setErr((e as Error).message);
    }
    setLoading(false);
  }

  async function save() {
    const word = (def?.lemma || dict?.lemma || sel.word).trim();
    const { error } = await supabase()
      .from("vocab")
      .insert({ word, meaning: meaning.trim() || null, example: sel.sentence, source: "book", book_id: bookId });
    if (error) return alert(error.message);
    onSaved(sel.word);
    if (word.toLowerCase() !== sel.word.toLowerCase()) onSaved(word);
    setDone(true);
  }

  return (
    <div className="absolute inset-0 z-20 bg-black/30 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="w-full sm:max-w-md bg-white text-slate-800 rounded-t-2xl sm:rounded-2xl p-5 space-y-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <span className="text-2xl font-bold">{sel.word}</span>
          {(() => {
            const lemma = def?.lemma || dict?.lemma;
            return lemma && lemma.toLowerCase() !== sel.word.toLowerCase() ? <span className="text-sm text-slate-500">← 원형 {lemma}</span> : null;
          })()}
          <button className="btn btn-sm ml-auto" onClick={() => speak(def?.lemma || dict?.lemma || sel.word, 0.85)}>
            🔊
          </button>
          <button className="text-xl px-1" onClick={onClose}>
            ✕
          </button>
        </div>
        {/* 사전 뜻 */}
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-center text-[11px] text-slate-400 mb-1">
            📖 사전
            <a className="ml-auto underline-offset-2 hover:underline" href="https://en.wiktionary.org/" target="_blank" rel="noreferrer">
              Wiktionary · CC BY-SA
            </a>
          </div>
          {dict === undefined ? (
            <div className="text-sm text-slate-400">찾는 중…</div>
          ) : dict ? (
            <ol className="space-y-1">
              {dict.senses.map((x, i) => (
                <li key={i} className="flex gap-2 text-[15px] leading-snug">
                  {x.pos && <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-500 ring-1 ring-slate-200">{x.pos}</span>}
                  <span>{x.ko}</span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="text-sm text-slate-500">사전에 없는 단어예요. 아래 버튼으로 문장 속 뜻을 확인해 보세요.</div>
          )}
        </div>
        <p className="text-sm text-slate-500 italic">“{sel.sentence}”</p>
        {def ? (
          <div className="rounded-xl bg-amber-50 p-3 space-y-1">
            <div className="text-[11px] text-amber-700">🤖 이 문장에서의 뜻{def.pos ? ` · ${def.pos}` : ""}</div>
            <div className="font-semibold">{def.meaning}</div>
            <div className="text-sm text-slate-600">{def.sentence_ko}</div>
          </div>
        ) : (
          <button className="btn w-full" onClick={lookup} disabled={loading}>
            {loading ? "뜻 찾는 중…" : "🤖 이 문장에서의 뜻 보기"}
          </button>
        )}
        {err && <p className="text-xs text-rose-600">{err}</p>}
        {done ? (
          <p className="text-sm text-emerald-700 text-center">✓ 단어장에 담겨 있어요</p>
        ) : (
          <div className="flex gap-2">
            <input
              className="input"
              placeholder="뜻 (직접 입력 가능)"
              value={meaning}
              onChange={(e) => {
                meaningTouched.current = true;
                setMeaning(e.target.value);
              }}
            />
            <button className="btn-primary shrink-0" onClick={save}>
              + 단어장
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
