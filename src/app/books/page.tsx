"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { formatKo, todaySeoul } from "@/lib/date";
import { speak } from "@/lib/speech";
import type { Book, LibraryBook, ReadingLog, Vocab } from "@/lib/types";
import { coverUrls } from "@/lib/library";
import EpubUpload from "@/components/EpubUpload";
import LibraryEdit from "@/components/LibraryEdit";
import { DifficultyStars } from "@/components/Difficulty";

const STATUS: Record<Book["status"], string> = { reading: "읽는 중", done: "다 읽음", wish: "읽고 싶은 책" };

export default function BooksPage() {
  const me = useMe();
  const [tab, setTab] = useState<"books" | "library" | "vocab">("books");
  const [books, setBooks] = useState<Book[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Book["status"]>("reading");
  const [adding, setAdding] = useState(false);
  const [todayMin, setTodayMin] = useState(0);
  const [intro, setIntro] = useState<Record<string, { description: string | null; difficulty: number | null }>>({}); // 도서관 책 소개·난이도

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data }, { data: logs }] = await Promise.all([
      sb.from("books").select("*").eq("user_id", me.userId).order("created_at", { ascending: false }),
      sb.from("reading_logs").select("minutes").eq("user_id", me.userId).eq("log_date", todaySeoul()),
    ]);
    const list = (data as Book[]) ?? [];
    setBooks(list);
    setTodayMin((logs ?? []).reduce((s, l) => s + l.minutes, 0));
    const libIds = [...new Set(list.map((b) => b.library_book_id).filter((x): x is string => !!x))];
    if (libIds.length) {
      const { data: libs } = await sb.from("library_books").select("id,description,difficulty").in("id", libIds);
      setIntro(Object.fromEntries((libs ?? []).map((l) => [l.id, { description: l.description as string | null, difficulty: l.difficulty as number | null }])));
    }
  }, [me.userId]);

  useEffect(() => {
    load();
  }, [load]);

  const book = books.find((b) => b.id === selected) ?? null;
  const shown = books.filter((b) => b.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold">📚 영어책 읽기</h1>
        <span className="chip ml-auto">
          오늘 {todayMin}/{me.daily_reading_minutes}분
        </span>
      </div>

      <div className="flex gap-2">
        <TabBtn on={tab === "books"} onClick={() => setTab("books")}>
          내 책장
        </TabBtn>
        <TabBtn on={tab === "library"} onClick={() => setTab("library")}>
          📖 도서관
        </TabBtn>
        <TabBtn on={tab === "vocab"} onClick={() => setTab("vocab")}>
          단어장
        </TabBtn>
      </div>

      {tab === "library" ? (
        <LibraryPanel books={books} onChange={load} />
      ) : tab === "vocab" ? (
        <VocabPanel books={books} />
      ) : book ? (
        <BookDetail
          book={book}
          intro={book.library_book_id ? (intro[book.library_book_id]?.description ?? undefined) : undefined}
          difficulty={book.library_book_id ? intro[book.library_book_id]?.difficulty : null}
          onBack={() => setSelected(null)}
          onChange={load}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(STATUS) as Book["status"][]).map((s) => (
              <button
                key={s}
                onClick={() => setFilter(s)}
                className={`rounded-full border px-3 py-1 text-sm ${filter === s ? "bg-slate-800 text-white border-slate-800" : "bg-white border-slate-300 text-slate-600"}`}
              >
                {STATUS[s]} ({books.filter((b) => b.status === s).length})
              </button>
            ))}
            <button className="btn-primary ml-auto" onClick={() => setAdding(true)}>
              + 책 추가
            </button>
          </div>
          {adding && (
            <AddBook
              onDone={(id) => {
                setAdding(false);
                load();
                if (id) setSelected(id);
              }}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {shown.map((b) => {
              const pct = b.total_pages ? Math.min(100, Math.round((b.current_page / b.total_pages) * 100)) : 0;
              return (
                <button key={b.id} onClick={() => setSelected(b.id)} className="card p-4 text-left hover:border-sky-300">
                  <div className="font-bold">{b.title}</div>
                  <div className="text-sm text-slate-500">
                    {b.author ?? "저자 미상"} {b.level && <span className="chip ml-1">{b.level}</span>}
                  </div>
                  {b.library_book_id && intro[b.library_book_id]?.difficulty && (
                    <div className="mt-1">
                      <DifficultyStars value={intro[b.library_book_id].difficulty} />
                    </div>
                  )}
                  {b.total_pages ? (
                    <>
                      <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {b.current_page}/{b.total_pages}쪽 · {pct}%
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-2">{b.current_page}쪽까지 읽음</div>
                  )}
                  {b.status === "done" && b.rating && <div className="text-sm mt-1">{"★".repeat(b.rating)}</div>}
                  {b.library_book_id && intro[b.library_book_id]?.description && (
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed line-clamp-3">{intro[b.library_book_id].description}</p>
                  )}
                  {b.library_book_id && <div className="chip mt-2 bg-emerald-50 text-emerald-700">📖 앱에서 읽기</div>}
                </button>
              );
            })}
            {shown.length === 0 && <p className="text-slate-400 col-span-full text-center py-10">아직 책이 없어요. ‘+ 책 추가’로 시작해 보세요.</p>}
          </div>
        </>
      )}
    </div>
  );
}

function TabBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`px-4 py-2 rounded-lg text-sm font-semibold ${on ? "bg-sky-600 text-white" : "bg-white border border-slate-300 text-slate-600"}`}>
      {children}
    </button>
  );
}

function AddBook({ onDone }: { onDone: (id?: string) => void }) {
  const [f, setF] = useState({ title: "", author: "", level: "", total_pages: "", status: "reading" as Book["status"] });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase()
      .from("books")
      .insert({
        title: f.title.trim(),
        author: f.author.trim() || null,
        level: f.level.trim() || null,
        total_pages: f.total_pages ? Number(f.total_pages) : null,
        status: f.status,
        started_on: f.status === "reading" ? todaySeoul() : null,
      })
      .select("id")
      .single();
    setBusy(false);
    if (error) return alert(error.message);
    onDone(data.id);
  }
  return (
    <form onSubmit={save} className="card p-4 grid gap-3 sm:grid-cols-2">
      <label className="sm:col-span-2">
        <span className="label">책 제목 *</span>
        <input className="input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="예: Charlotte's Web" />
      </label>
      <label>
        <span className="label">저자</span>
        <input className="input" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
      </label>
      <label>
        <span className="label">레벨 (AR, Lexile 등)</span>
        <input className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} placeholder="예: AR 4.4" />
      </label>
      <label>
        <span className="label">전체 쪽수</span>
        <input className="input" type="number" min={1} value={f.total_pages} onChange={(e) => setF({ ...f, total_pages: e.target.value })} />
      </label>
      <label>
        <span className="label">상태</span>
        <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Book["status"] })}>
          {(Object.keys(STATUS) as Book["status"][]).map((s) => (
            <option key={s} value={s}>
              {STATUS[s]}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2 flex gap-2 justify-end">
        <button type="button" className="btn" onClick={() => onDone()}>
          취소
        </button>
        <button className="btn-primary" disabled={busy}>
          저장
        </button>
      </div>
    </form>
  );
}

function BookDetail({
  book,
  intro,
  difficulty,
  onBack,
  onChange,
}: {
  book: Book;
  intro?: string;
  difficulty?: number | null;
  onBack: () => void;
  onChange: () => void;
}) {
  const [logs, setLogs] = useState<ReadingLog[]>([]);
  const [words, setWords] = useState<Vocab[]>([]);
  const [log, setLog] = useState({ log_date: todaySeoul(), page_to: "", minutes: "", memo: "" });
  const [w, setW] = useState({ word: "", meaning: "", example: "" });
  const [review, setReview] = useState({ rating: book.rating ?? 0, review: book.review ?? "" });

  const load = useCallback(async () => {
    const sb = supabase();
    const [{ data: l }, { data: v }] = await Promise.all([
      sb.from("reading_logs").select("*").eq("book_id", book.id).order("log_date", { ascending: false }).order("created_at", { ascending: false }),
      sb.from("vocab").select("*").eq("book_id", book.id).order("created_at", { ascending: false }),
    ]);
    setLogs((l as ReadingLog[]) ?? []);
    setWords((v as Vocab[]) ?? []);
  }, [book.id]);

  useEffect(() => {
    load();
  }, [load]);

  const totalMin = useMemo(() => logs.reduce((s, l) => s + l.minutes, 0), [logs]);

  async function addLog(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    const pageTo = log.page_to ? Number(log.page_to) : null;
    const { error } = await sb.from("reading_logs").insert({
      book_id: book.id,
      log_date: log.log_date,
      page_from: book.current_page || null,
      page_to: pageTo,
      minutes: Number(log.minutes || 0),
      memo: log.memo.trim() || null,
    });
    if (error) return alert(error.message);
    if (pageTo !== null && pageTo > book.current_page) {
      const finished = book.total_pages !== null && pageTo >= book.total_pages;
      await sb
        .from("books")
        .update({
          current_page: pageTo,
          status: finished ? "done" : book.status === "wish" ? "reading" : book.status,
          finished_on: finished ? log.log_date : book.finished_on,
          started_on: book.started_on ?? log.log_date,
        })
        .eq("id", book.id);
      if (finished) alert("🎉 완독을 축하해요! 아래에서 별점과 감상을 남겨 보세요.");
    }
    setLog({ log_date: todaySeoul(), page_to: "", minutes: "", memo: "" });
    load();
    onChange();
  }

  async function delLog(id: string) {
    if (!confirm("이 기록을 삭제할까요?")) return;
    await supabase().from("reading_logs").delete().eq("id", id);
    load();
    onChange();
  }

  async function addWord(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase()
      .from("vocab")
      .insert({ word: w.word.trim(), meaning: w.meaning.trim() || null, example: w.example.trim() || null, source: "book", book_id: book.id });
    if (error) return alert(error.message);
    setW({ word: "", meaning: "", example: "" });
    load();
  }

  async function setStatus(status: Book["status"]) {
    await supabase()
      .from("books")
      .update({ status, finished_on: status === "done" ? (book.finished_on ?? todaySeoul()) : null, started_on: book.started_on ?? (status !== "wish" ? todaySeoul() : null) })
      .eq("id", book.id);
    onChange();
  }

  async function saveReview() {
    await supabase().from("books").update({ rating: review.rating || null, review: review.review.trim() || null }).eq("id", book.id);
    onChange();
    alert("저장했어요.");
  }

  async function removeBook() {
    if (!confirm(`'${book.title}'과 모든 독서 기록을 삭제할까요?`)) return;
    await supabase().from("books").delete().eq("id", book.id);
    onBack();
    onChange();
  }

  const pct = book.total_pages ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100)) : null;

  return (
    <div className="space-y-4">
      <button className="text-sm text-slate-500" onClick={onBack}>
        ← 책장으로
      </button>
      <section className="card p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h2 className="text-xl font-bold">{book.title}</h2>
            <p className="text-sm text-slate-500">
              {book.author ?? "저자 미상"} {book.level && `· ${book.level}`}
            </p>
            {difficulty ? (
              <div className="mt-1">
                <DifficultyStars value={difficulty} size="md" />
              </div>
            ) : null}
            {intro && <p className="mt-2 max-w-2xl text-sm text-slate-600 leading-relaxed whitespace-pre-line">{intro}</p>}
            {book.library_book_id && (
              <a href={`/read#${book.id}`} className="btn-primary mt-3">
                📖 {book.current_page > 1 ? `${book.current_page}쪽부터 이어 읽기` : "읽기 시작"}
              </a>
            )}
          </div>
          <select className="input w-auto ml-auto" value={book.status} onChange={(e) => setStatus(e.target.value as Book["status"])}>
            {(Object.keys(STATUS) as Book["status"][]).map((s) => (
              <option key={s} value={s}>
                {STATUS[s]}
              </option>
            ))}
          </select>
        </div>
        {pct !== null && (
          <div className="mt-4">
            <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="text-sm text-slate-600 mt-1">
              {book.current_page}/{book.total_pages}쪽 ({pct}%) · 누적 {totalMin}분 · {logs.length}회 기록
            </div>
          </div>
        )}
      </section>

      <section className="card p-5">
        <h3 className="section-title mb-3">오늘 읽은 기록 남기기</h3>
        <form onSubmit={addLog} className="grid gap-3 sm:grid-cols-4">
          <label>
            <span className="label">날짜</span>
            <input className="input" type="date" value={log.log_date} onChange={(e) => setLog({ ...log, log_date: e.target.value })} required />
          </label>
          <label>
            <span className="label">몇 쪽까지? (현재 {book.current_page})</span>
            <input className="input" type="number" min={0} value={log.page_to} onChange={(e) => setLog({ ...log, page_to: e.target.value })} />
          </label>
          <label>
            <span className="label">읽은 시간(분)</span>
            <input className="input" type="number" min={0} value={log.minutes} onChange={(e) => setLog({ ...log, minutes: e.target.value })} required />
          </label>
          <label className="sm:col-span-4 sm:order-last">
            <span className="label">한 줄 메모 / 영어로 줄거리 요약해 보기</span>
            <textarea className="input" rows={2} value={log.memo} onChange={(e) => setLog({ ...log, memo: e.target.value })} placeholder="Today, Wilbur met Charlotte..." />
          </label>
          <div className="flex items-end">
            <button className="btn-primary w-full">기록</button>
          </div>
        </form>
        <ul className="mt-4 divide-y divide-slate-100">
          {logs.map((l) => (
            <li key={l.id} className="py-2 text-sm flex gap-3">
              <span className="text-slate-500 w-28 shrink-0">{formatKo(l.log_date)}</span>
              <span className="flex-1">
                {l.page_to !== null && (
                  <b>
                    {l.page_from ?? 0}→{l.page_to}쪽{" "}
                  </b>
                )}
                {l.minutes}분{l.memo && <span className="block text-slate-600 whitespace-pre-line">{l.memo}</span>}
              </span>
              <button className="text-slate-300 hover:text-rose-500" onClick={() => delLog(l.id)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5">
        <h3 className="section-title mb-3">이 책에서 모은 단어 ({words.length})</h3>
        <form onSubmit={addWord} className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <input className="input" placeholder="단어/표현" required value={w.word} onChange={(e) => setW({ ...w, word: e.target.value })} />
          <input className="input" placeholder="뜻" value={w.meaning} onChange={(e) => setW({ ...w, meaning: e.target.value })} />
          <input className="input" placeholder="책 속 예문 (선택)" value={w.example} onChange={(e) => setW({ ...w, example: e.target.value })} />
          <button className="btn-primary">추가</button>
        </form>
        <ul className="mt-3 divide-y divide-slate-100">
          {words.map((v) => (
            <li key={v.id} className="py-2 text-sm flex items-center gap-2">
              <button onClick={() => speak(v.word)} title="발음 듣기">
                🔊
              </button>
              <b>{v.word}</b>
              <span className="text-slate-600">{v.meaning}</span>
              {v.example && <span className="text-slate-400 italic truncate">— {v.example}</span>}
            </li>
          ))}
        </ul>
      </section>

      {book.status === "done" && (
        <section className="card p-5 space-y-3">
          <h3 className="section-title">완독 감상</h3>
          <div className="flex gap-1 text-2xl">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => setReview({ ...review, rating: n })} className={n <= review.rating ? "text-amber-400" : "text-slate-200"}>
                ★
              </button>
            ))}
          </div>
          <textarea className="input" rows={3} value={review.review} onChange={(e) => setReview({ ...review, review: e.target.value })} placeholder="What did you like about this book?" />
          <button className="btn-primary" onClick={saveReview}>
            감상 저장
          </button>
        </section>
      )}

      <button className="text-xs text-rose-400" onClick={removeBook}>
        이 책 삭제
      </button>
    </div>
  );
}

function VocabPanel({ books }: { books: Book[] }) {
  const uid = useMe().userId;
  const [words, setWords] = useState<Vocab[]>([]);
  const [mode, setMode] = useState<"list" | "card">("list");
  const [hideMastered, setHideMastered] = useState(true);
  const [idx, setIdx] = useState(0);
  const [flip, setFlip] = useState(false);
  const [w, setW] = useState({ word: "", meaning: "", example: "" });

  const load = useCallback(async () => {
    const { data } = await supabase().from("vocab").select("*").eq("user_id", uid).order("created_at", { ascending: false });
    setWords((data as Vocab[]) ?? []);
  }, [uid]);
  useEffect(() => {
    load();
  }, [load]);

  const list = words.filter((v) => !hideMastered || !v.mastered);
  const bookTitle = (id: string | null) => books.find((b) => b.id === id)?.title;

  async function toggle(v: Vocab) {
    setWords((ws) => ws.map((x) => (x.id === v.id ? { ...x, mastered: !x.mastered } : x)));
    await supabase().from("vocab").update({ mastered: !v.mastered }).eq("id", v.id);
  }
  async function del(v: Vocab) {
    if (!confirm(`'${v.word}' 삭제할까요?`)) return;
    await supabase().from("vocab").delete().eq("id", v.id);
    load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    await supabase().from("vocab").insert({ word: w.word.trim(), meaning: w.meaning.trim() || null, example: w.example.trim() || null, source: "etc" });
    setW({ word: "", meaning: "", example: "" });
    load();
  }

  const card = list[idx % Math.max(1, list.length)];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={`btn ${mode === "list" ? "bg-slate-800 text-white" : ""}`} onClick={() => setMode("list")}>
          목록
        </button>
        <button
          className={`btn ${mode === "card" ? "bg-slate-800 text-white" : ""}`}
          onClick={() => {
            setMode("card");
            setIdx(0);
            setFlip(false);
          }}
        >
          🃏 플래시카드
        </button>
        <label className="ml-auto text-sm flex items-center gap-1 text-slate-600">
          <input type="checkbox" checked={hideMastered} onChange={(e) => setHideMastered(e.target.checked)} /> 외운 단어 숨기기
        </label>
      </div>

      {mode === "card" ? (
        card ? (
          <div className="card p-8 text-center">
            <div className="text-xs text-slate-400 mb-2">
              {(idx % list.length) + 1} / {list.length}
            </div>
            <button className="w-full min-h-40" onClick={() => setFlip((f) => !f)}>
              <div className="text-3xl font-bold">{card.word}</div>
              {flip ? (
                <div className="mt-4">
                  <div className="text-lg text-slate-700">{card.meaning || "(뜻 미입력)"}</div>
                  {card.example && <div className="text-sm text-slate-500 italic mt-2">{card.example}</div>}
                </div>
              ) : (
                <div className="text-sm text-slate-400 mt-4">눌러서 뜻 보기</div>
              )}
            </button>
            <div className="mt-6 flex justify-center gap-2">
              <button className="btn" onClick={() => speak(card.word)}>
                🔊
              </button>
              <button
                className="btn"
                onClick={() => {
                  setFlip(false);
                  setIdx((i) => i + 1);
                }}
              >
                다시 볼래요
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  setFlip(false);
                  await toggle(card);
                }}
              >
                외웠어요 ✓
              </button>
            </div>
          </div>
        ) : (
          <p className="text-center text-slate-400 py-10">복습할 단어가 없어요 🎉</p>
        )
      ) : (
        <>
          <form onSubmit={add} className="card p-3 grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
            <input className="input" placeholder="단어/표현" required value={w.word} onChange={(e) => setW({ ...w, word: e.target.value })} />
            <input className="input" placeholder="뜻" value={w.meaning} onChange={(e) => setW({ ...w, meaning: e.target.value })} />
            <input className="input" placeholder="예문 (선택)" value={w.example} onChange={(e) => setW({ ...w, example: e.target.value })} />
            <button className="btn-primary">추가</button>
          </form>
          <div className="card divide-y divide-slate-100">
            {list.map((v) => (
              <div key={v.id} className="p-3 flex items-center gap-3 text-sm">
                <button onClick={() => speak(v.word)}>🔊</button>
                <div className="flex-1 min-w-0">
                  <b className={v.mastered ? "line-through text-slate-400" : ""}>{v.word}</b> <span className="text-slate-600">{v.meaning}</span>
                  <div className="text-xs text-slate-400 truncate">
                    {v.example}
                    {bookTitle(v.book_id) && <span className="chip ml-1">{bookTitle(v.book_id)}</span>}
                    {v.source === "diary" && <span className="chip ml-1">일기</span>}
                    {v.source === "speak" && <span className="chip ml-1">말하기</span>}
                  </div>
                </div>
                <button className={`btn btn-sm ${v.mastered ? "bg-emerald-50 text-emerald-700" : ""}`} onClick={() => toggle(v)}>
                  {v.mastered ? "외움" : "외우기"}
                </button>
                <button className="text-slate-300 hover:text-rose-500" onClick={() => del(v)}>
                  ✕
                </button>
              </div>
            ))}
            {list.length === 0 && <p className="p-6 text-center text-slate-400">단어가 없어요.</p>}
          </div>
        </>
      )}
    </div>
  );
}

function LibraryPanel({ books, onChange }: { books: Book[]; onChange: () => void }) {
  const router = useRouter();
  const me = useMe();
  const canAdmin = me.is_admin || me.role === "admin";
  const [list, setList] = useState<LibraryBook[] | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<LibraryBook | null>(null);
  const [query, setQuery] = useState("");

  const loadList = useCallback(async () => {
    const sb = supabase();
    const [{ data }, { data: profs }] = await Promise.all([
      sb.from("library_books").select("*").order("created_at", { ascending: false }),
      sb.from("profiles").select("id,display_name"),
    ]);
    const l = (data as LibraryBook[]) ?? [];
    setList(l);
    setNames(Object.fromEntries((profs ?? []).map((p) => [p.id, p.display_name])));
    setCovers(await coverUrls(l));
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  async function open(lib: LibraryBook) {
    const mine = books.find((b) => b.library_book_id === lib.id);
    if (mine) return router.push(`/read#${mine.id}`);
    setBusy(lib.id);
    const { data, error } = await supabase()
      .from("books")
      .insert({
        title: lib.title,
        author: lib.author,
        level: lib.level,
        total_pages: lib.total_pages,
        current_page: 1,
        status: "reading",
        started_on: todaySeoul(),
        library_book_id: lib.id,
      })
      .select("id")
      .single();
    setBusy(null);
    if (error) return alert(error.message);
    onChange();
    router.push(`/read#${data.id}`);
  }

  async function remove(lib: LibraryBook) {
    if (!confirm(`'${lib.title}'을(를) 도서관에서 삭제할까요?\n가족 책장에 담긴 기록은 남지만, 앱에서 더 이상 읽을 수 없게 돼요.`)) return;
    const sb = supabase();
    const paths = [lib.content_path, lib.cover_path].filter((x): x is string => !!x);
    if (paths.length) await sb.storage.from("ebooks").remove(paths);
    const { error } = await sb.from("library_books").delete().eq("id", lib.id);
    if (error) return alert("삭제 실패: " + error.message);
    loadList();
    onChange();
  }

  if (!list) return <p className="text-slate-400">불러오는 중…</p>;
  const q = query.trim().toLowerCase();
  const shown = q ? list.filter((l) => `${l.title} ${l.author ?? ""}`.toLowerCase().includes(q)) : list;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-slate-500 flex-1 min-w-60">
          앱에서 바로 읽는 영어 원서예요. 단어를 누르면 뜻을 볼 수 있고, 읽은 쪽수와 시간이 자동으로 기록돼요.
        </p>
        {list.length > 3 && <input className="input w-44" placeholder="🔍 제목·저자 검색" value={query} onChange={(e) => setQuery(e.target.value)} />}
        {canAdmin && (
          <button className="btn-primary" onClick={() => setUploading(true)}>
            📤 EPUB 올리기
          </button>
        )}
      </div>
      {shown.length === 0 && <div className="card p-8 text-center text-slate-500">{q ? "검색 결과가 없어요." : canAdmin ? "아직 도서관에 책이 없어요. EPUB을 올려 보세요." : "아직 도서관에 책이 없어요. 관리자에게 책 추가를 부탁해 보세요."}</div>}
      <div className="grid gap-4 sm:grid-cols-2">
        {shown.map((lib) => {
          const mine = books.find((b) => b.library_book_id === lib.id);
          const pct = mine ? Math.round((mine.current_page / lib.total_pages) * 100) : 0;
          const canDelete = canAdmin || (lib.uploaded_by && lib.uploaded_by === me.userId);
          return (
            <div key={lib.id} className="card p-4 flex gap-4">
              <button
                type="button"
                className={`shrink-0 self-start rounded-lg ${canAdmin ? "cursor-pointer hover:ring-2 hover:ring-emerald-400 transition" : "cursor-default"}`}
                onClick={() => canAdmin && setEditing(lib)}
                title={canAdmin ? "책 정보 수정" : undefined}
                tabIndex={canAdmin ? 0 : -1}
              >
                {covers[lib.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={covers[lib.id]} alt="" className="w-24 h-32 object-cover rounded-lg shadow" />
                ) : (
                  <div className="w-24 h-32 rounded-lg bg-gradient-to-br from-sky-100 to-indigo-100 flex items-center justify-center p-2 text-center text-xs font-semibold text-indigo-900">
                    {lib.title}
                  </div>
                )}
              </button>
              <div className="flex-1 min-w-0 flex flex-col">
                {canAdmin ? (
                  <button type="button" className="text-left font-bold leading-snug hover:text-emerald-700 hover:underline underline-offset-2" onClick={() => setEditing(lib)} title="책 정보 수정">
                    {lib.title}
                  </button>
                ) : (
                  <div className="font-bold leading-snug">{lib.title}</div>
                )}
                <div className="text-sm text-slate-500">{lib.author}</div>
                {lib.difficulty ? (
                  <div className="mt-1">
                    <DifficultyStars value={lib.difficulty} />
                  </div>
                ) : (
                  canAdmin && (
                    <button type="button" className="mt-1 text-xs text-amber-600 hover:underline" onClick={() => setEditing(lib)}>
                      ☆ 난이도 정하기
                    </button>
                  )
                )}
                <div className="text-xs text-slate-400 mt-1">
                  {lib.total_pages}쪽{lib.word_count ? ` · 약 ${(lib.word_count / 1000).toFixed(lib.word_count < 10000 ? 1 : 0)}천 단어` : ""}
                  {lib.level ? ` · ${lib.level}` : ""}
                </div>
                <div className="text-[11px] text-slate-400">{lib.uploaded_by ? `${names[lib.uploaded_by] ?? "가족"}님이 올림` : "기본 도서"}</div>
                {lib.description && <p className="text-xs text-slate-600 mt-2 line-clamp-3">{lib.description}</p>}
                <div className="mt-auto pt-3">
                  {mine && (
                    <div className="mb-2">
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full bg-sky-500" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {mine.current_page}/{lib.total_pages}쪽 · {pct}%{mine.status === "done" ? " · 완독 🎉" : ""}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button className="btn-primary flex-1" onClick={() => open(lib)} disabled={busy === lib.id}>
                      {mine ? "📖 이어 읽기" : busy === lib.id ? "준비 중…" : "📖 책장에 담고 읽기"}
                    </button>
                    {canAdmin && (
                      <button className="btn" title="책 정보 수정" onClick={() => setEditing(lib)}>
                        ✏️
                      </button>
                    )}
                    {canDelete && (
                      <button className="btn text-rose-500" title="도서관에서 삭제" onClick={() => remove(lib)}>
                        🗑
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {editing && canAdmin && (
        <LibraryEdit
          lib={editing}
          coverUrl={covers[editing.id]}
          uploaderName={editing.uploaded_by ? `${names[editing.uploaded_by] ?? "가족"}` : "기본 도서"}
          userId={me.userId}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            loadList();
            onChange();
          }}
        />
      )}
      {uploading && canAdmin && (
        <EpubUpload
          userId={me.userId}
          onClose={() => setUploading(false)}
          onDone={() => {
            setUploading(false);
            loadList();
          }}
        />
      )}
    </div>
  );
}
