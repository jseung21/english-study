"use client";

import { useEffect, useMemo, useState } from "react";
import { useAdminData, type AdminData, type MemberStats } from "@/lib/adminData";
import { supabase } from "@/lib/supabase";
import { addDays, formatKo, todaySeoul } from "@/lib/date";
import { Bar, DayGrid, GroupedBars } from "@/components/AdminCharts";
import type { DiaryEntry, SpeakSentence, Vocab } from "@/lib/types";
import type { TestDetail } from "@/components/SpeakTest";
import { normalizeFeedback } from "@/lib/normalizeFeedback";

type Tab = "speak" | "books" | "diary" | "vocab";

export default function AdminUsers() {
  const { data, error } = useAdminData();
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("speak");

  useEffect(() => {
    if (!data || sel) return;
    const fromHash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    const ok = data.members.find((m) => m.profile.id === fromHash);
    setSel(ok ? fromHash : (data.members[0]?.profile.id ?? null));
  }, [data, sel]);

  if (error) return <p className="text-rose-600">데이터를 불러오지 못했습니다: {error}</p>;
  if (!data) return <p className="text-slate-400">불러오는 중…</p>;
  if (data.members.length === 0) return <div className="card p-8 text-center text-slate-500">아직 가입한 학습자가 없습니다.</div>;

  const m = data.members.find((x) => x.profile.id === sel) ?? data.members[0];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">👥 사용자별 보기</h1>
      <div className="flex flex-wrap gap-2">
        {data.members.map((x) => (
          <button
            key={x.profile.id}
            onClick={() => {
              setSel(x.profile.id);
              history.replaceState(null, "", `#${x.profile.id}`);
            }}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm ${x.profile.id === m.profile.id ? "bg-white shadow font-semibold" : "bg-slate-100 border-transparent text-slate-600"}`}
            style={x.profile.id === m.profile.id ? { borderColor: x.color } : undefined}
          >
            <span className="text-xl">{x.profile.avatar}</span>
            {x.profile.display_name}
          </button>
        ))}
      </div>

      <Summary m={m} total={data.totalSentences} />

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {(
          [
            ["speak", "🗣️ 말하기"],
            ["books", "📚 책읽기"],
            ["diary", "✍️ 일기"],
            ["vocab", "🔤 단어장"],
          ] as [Tab, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-3 sm:px-4 py-2 text-sm -mb-px border-b-2 whitespace-nowrap ${tab === k ? "border-emerald-600 text-emerald-700 font-semibold" : "border-transparent text-slate-500"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "speak" && <SpeakTab m={m} data={data} />}
      {tab === "books" && <BooksTab m={m} data={data} />}
      {tab === "diary" && <DiaryTab key={m.profile.id} m={m} data={data} />}
      {tab === "vocab" && <VocabTab key={m.profile.id} m={m} />}
    </div>
  );
}

function Summary({ m, total }: { m: MemberStats; total: number }) {
  const items = [
    ["시작일", m.profile.speak_start_date],
    ["추천 / 진도", `Day ${m.recommendedDay} / ${m.reachedDay ? "Day " + m.reachedDay : "-"}`],
    ["완료 일차", `${m.daysCompleted} / 90`],
    ["완료 문장", `${m.sentencesDone} / ${total}`],
    ["누적 말하기", `${m.totalReads.toLocaleString()}회`],
    ["연속 학습", `${m.streak}일`],
    ["독서 누적", `${m.readingMinutesTotal}분`],
    ["일기", `${m.diaryCount}편${m.diaryAvgScore !== null ? ` · 평균 ${m.diaryAvgScore}점` : ""}`],
  ];
  return (
    <section className="card p-5" style={{ borderLeft: `4px solid ${m.color}` }}>
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k}>
            <div className="text-xs text-slate-500">{k}</div>
            <div className="font-semibold">{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-4">
        <Bar value={m.totalReads / 5000} color={m.color} label={`5000번 목표 대비 ${Math.round((m.totalReads / 5000) * 100)}% · 마지막 학습 ${m.lastActive ?? "-"}`} />
      </div>
    </section>
  );
}

function SpeakTab({ m, data }: { m: MemberStats; data: AdminData }) {
  const today = todaySeoul();
  const days30 = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const [texts, setTexts] = useState<Record<number, SpeakSentence>>({});

  const mine = useMemo(() => data.progress.filter((p) => p.user_id === m.profile.id), [data.progress, m.profile.id]);
  const recent = useMemo(
    () =>
      mine
        .filter((p) => p.last_read_at)
        .sort((a, b) => (b.last_read_at! > a.last_read_at! ? 1 : -1))
        .slice(0, 15),
    [mine],
  );
  const starred = useMemo(() => mine.filter((p) => p.starred), [mine]);

  useEffect(() => {
    const ids = [...new Set([...recent, ...starred].map((p) => p.sentence_id))];
    if (!ids.length) return;
    supabase()
      .from("speak_sentences")
      .select("*")
      .in("id", ids)
      .then(({ data: rows }) => {
        const map: Record<number, SpeakSentence> = {};
        (rows as SpeakSentence[] | null)?.forEach((r) => (map[r.id] = r));
        setTexts(map);
      });
  }, [recent, starred]);

  const target = m.profile.speak_repeat_target;
  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold">90일 진행 현황</h3>
          <span className="hidden sm:inline text-xs text-slate-500">진할수록 많이 완료 · 노란 테두리 = 오늘 추천 일차</span>
        </div>
        <DayGrid ratio={m.dayRatio} recommended={m.recommendedDay} titles={data.dayTitles} color={m.color} />
      </section>
      <section className="card p-5">
        <h3 className="font-semibold mb-2">최근 30일 말하기 횟수</h3>
        <GroupedBars
          labels={days30.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`)}
          series={[{ name: m.profile.display_name, color: m.color, values: days30.map((d) => m.activity[d]?.speak ?? 0) }]}
          unit="회"
          height={150}
        />
      </section>
      <TestHistory m={m} data={data} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h3 className="font-semibold mb-2">최근에 말한 문장</h3>
          <SentenceList rows={recent} texts={texts} target={target} empty="아직 기록이 없어요." />
        </section>
        <section className="card p-5">
          <h3 className="font-semibold mb-2">⭐ 별표(어려워하는) 문장 {starred.length}개</h3>
          <SentenceList rows={starred} texts={texts} target={target} empty="별표한 문장이 없어요." />
        </section>
      </div>
    </div>
  );
}

function SentenceList({
  rows,
  texts,
  target,
  empty,
}: {
  rows: { sentence_id: number; read_count: number; last_read_at: string | null }[];
  texts: Record<number, SpeakSentence>;
  target: number;
  empty: string;
}) {
  if (!rows.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {rows.map((r) => {
        const s = texts[r.sentence_id];
        return (
          <li key={r.sentence_id} className="py-2 flex gap-2">
            <span className="text-xs text-slate-400 w-14 shrink-0">{s ? `D${s.day}·${s.no}` : ""}</span>
            <span className="flex-1 min-w-0 truncate">{s ? s.en.split("\n")[0] : "…"}</span>
            <span className={`text-xs shrink-0 ${r.read_count >= target ? "text-emerald-600 font-semibold" : "text-slate-500"}`}>
              {r.read_count}/{target}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function BooksTab({ m, data }: { m: MemberStats; data: AdminData }) {
  const books = data.books.filter((b) => b.user_id === m.profile.id);
  const logs = data.logs.filter((l) => l.user_id === m.profile.id).slice().reverse().slice(0, 30);
  const title = (id: string) => books.find((b) => b.id === id)?.title ?? "";
  const status: Record<string, string> = { reading: "읽는 중", done: "다 읽음", wish: "읽고 싶은 책" };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card p-5">
        <h3 className="font-semibold mb-3">책장 ({books.length}권)</h3>
        {books.length === 0 && <p className="text-sm text-slate-400">등록된 책이 없어요.</p>}
        <ul className="space-y-3">
          {books.map((b) => (
            <li key={b.id}>
              <div className="flex items-center gap-2 text-sm">
                <b className="truncate">{b.title}</b>
                <span className="chip">{status[b.status]}</span>
                {b.rating && <span className="text-amber-400 text-xs">{"★".repeat(b.rating)}</span>}
                <span className="ml-auto text-xs text-slate-500">
                  {b.current_page}
                  {b.total_pages ? `/${b.total_pages}쪽` : "쪽"}
                </span>
              </div>
              {b.total_pages && <Bar value={b.current_page / b.total_pages} color={m.color} />}
              {b.review && <p className="text-xs text-slate-500 mt-1 italic">“{b.review}”</p>}
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-5">
        <h3 className="font-semibold mb-3">최근 독서 기록</h3>
        {logs.length === 0 && <p className="text-sm text-slate-400">기록이 없어요.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {logs.map((l, i) => (
            <li key={i} className="py-2">
              <div className="flex gap-2">
                <span className="text-slate-500 w-24 shrink-0">{formatKo(l.log_date)}</span>
                <span className="flex-1 truncate">{title(l.book_id)}</span>
                <span className="text-slate-500 shrink-0">
                  {l.page_to !== null ? `~${l.page_to}쪽 · ` : ""}
                  {l.minutes}분
                </span>
              </div>
              {l.memo && <p className="text-xs text-slate-600 mt-1 whitespace-pre-line pl-[6.5rem]">{l.memo}</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function DiaryTab({ m, data }: { m: MemberStats; data: AdminData }) {
  const list = data.diaries.filter((d) => d.user_id === m.profile.id && d.word_count > 0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [entry, setEntry] = useState<DiaryEntry | null>(null);

  useEffect(() => {
    if (!openId) return;
    supabase()
      .from("diary_entries")
      .select("*")
      .eq("id", openId)
      .maybeSingle()
      .then(({ data: e }) => {
        const d = e as DiaryEntry | null;
        setEntry(d && d.feedback ? { ...d, feedback: normalizeFeedback(d.feedback, d.content ?? "") } : d);
      });
  }, [openId]);

  if (!list.length) return <div className="card p-6 text-sm text-slate-400">작성한 일기가 없어요.</div>;
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <section className="card divide-y divide-slate-100 h-fit">
        {list.map((d) => (
          <button
            key={d.id}
            onClick={() => {
              setEntry(null);
              setOpenId(d.id);
            }}
            className={`w-full text-left px-4 py-3 text-sm ${openId === d.id ? "bg-amber-50" : "hover:bg-slate-50"}`}
          >
            <div className="flex gap-2">
              <span className="font-medium">{formatKo(d.entry_date)}</span>
              <span className="ml-auto text-xs text-slate-500">
                {d.word_count}단어{typeof d.score === "number" ? ` · ${d.score}점` : ""}
              </span>
            </div>
            {d.title && <div className="text-slate-500 truncate">{d.title}</div>}
          </button>
        ))}
      </section>
      <section className="card p-5">
        {!openId ? (
          <p className="text-sm text-slate-400">왼쪽에서 일기를 선택하세요.</p>
        ) : !entry ? (
          <p className="text-sm text-slate-400">불러오는 중…</p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold">
                {entry.mood} {entry.title || formatKo(entry.entry_date)}
              </h3>
              <span className="ml-auto text-xs text-slate-500">{entry.word_count} words</span>
            </div>
            <p className="whitespace-pre-wrap leading-relaxed text-slate-800">{entry.content}</p>
            {entry.feedback ? (
              <div className="rounded-xl bg-amber-50 p-4 space-y-2 text-sm">
                <div className="flex items-center">
                  <b>AI 첨삭</b>
                  <span className="ml-auto font-bold text-emerald-700">{entry.feedback.score}점</span>
                </div>
                <p className="text-slate-700">{entry.feedback.overall}</p>
                <p className="whitespace-pre-wrap text-slate-800 bg-white rounded-lg p-3">{entry.feedback.corrected}</p>
                {entry.feedback.corrections.length > 0 && (
                  <ul className="space-y-1">
                    {entry.feedback.corrections.map((c, i) => (
                      <li key={i}>
                        <span className="line-through text-rose-500">{c.original}</span> → <b className="text-emerald-700">{c.corrected}</b>{" "}
                        <span className="text-slate-500">— {c.reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">AI 첨삭을 받지 않은 일기예요.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function VocabTab({ m }: { m: MemberStats }) {
  const [words, setWords] = useState<Vocab[] | null>(null);
  useEffect(() => {
    supabase()
      .from("vocab")
      .select("*")
      .eq("user_id", m.profile.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setWords((data as Vocab[]) ?? []));
  }, [m.profile.id]);
  if (!words) return <p className="text-slate-400">불러오는 중…</p>;
  if (!words.length) return <div className="card p-6 text-sm text-slate-400">단어장이 비어 있어요.</div>;
  const src: Record<string, string> = { book: "책", diary: "일기", speak: "말하기", etc: "기타" };
  return (
    <section className="card divide-y divide-slate-100">
      {words.map((v) => (
        <div key={v.id} className="px-4 py-2 text-sm flex items-center gap-3">
          <b className={v.mastered ? "text-slate-400 line-through" : ""}>{v.word}</b>
          <span className="text-slate-600">{v.meaning}</span>
          <span className="text-xs text-slate-400 truncate flex-1">{v.example}</span>
          <span className="chip">{src[v.source]}</span>
          {v.mastered && <span className="chip bg-emerald-50 text-emerald-700">외움</span>}
        </div>
      ))}
    </section>
  );
}

function TestHistory({ m, data }: { m: MemberStats; data: AdminData }) {
  const list = data.tests.filter((t) => t.user_id === m.profile.id).slice(0, 30);
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<TestDetail[] | null>(null);

  useEffect(() => {
    if (!open) return;
    supabase()
      .from("speak_tests")
      .select("details")
      .eq("id", open)
      .maybeSingle()
      .then(({ data: r }) => setDetails(((r?.details as TestDetail[]) ?? []).slice()));
  }, [open]);

  return (
    <section className="card p-5">
      <h3 className="font-semibold mb-3">📝 테스트 기록 ({m.testCount}회{m.testedDays ? ` · ${m.testedDays}개 일차 · 평균 ${m.testAvgPct}%` : ""})</h3>
      {list.length === 0 ? (
        <p className="text-sm text-slate-400">아직 테스트를 본 적이 없어요.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {list.map((t) => {
            const pct = Math.round((t.passed / t.total) * 100);
            const isOpen = open === t.id;
            return (
              <li key={t.id}>
                <button
                  className="w-full flex items-center gap-3 py-2 text-left"
                  onClick={() => {
                    setDetails(null);
                    setOpen(isOpen ? null : t.id);
                  }}
                >
                  <span className="text-slate-500 w-36 shrink-0">
                    {new Date(t.created_at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <span className="flex-1 truncate">
                    {t.day}일차 {data.dayTitles[t.day] ?? ""}
                  </span>
                  <span className={`font-semibold tabular-nums ${pct >= 80 ? "text-emerald-600" : pct >= 50 ? "text-amber-600" : "text-rose-600"}`}>
                    {t.passed}/{t.total} ({pct}%)
                  </span>
                  <span className="text-slate-300">{isOpen ? "▴" : "▾"}</span>
                </button>
                {isOpen && (
                  <div className="pb-3 pl-2">
                    {!details ? (
                      <p className="text-xs text-slate-400">불러오는 중…</p>
                    ) : (
                      <ul className="space-y-1">
                        {details.map((d, i) => (
                          <li key={i} className="flex gap-2 text-xs">
                            <span>{d.passed ? "⭕" : "❌"}</span>
                            <span className="text-slate-500 w-1/3 shrink-0 truncate">{d.ko}</span>
                            <span className="flex-1 min-w-0">
                              {d.en}
                              {!d.passed && d.heard && <span className="text-rose-500"> — “{d.heard}” ({d.score}%)</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
