"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { addDays, formatKo, streak, todaySeoul } from "@/lib/date";
import { loadSpeakNext } from "@/lib/speakNext";
import type { FamilyRow } from "@/lib/types";

type DayActivity = { speak: number; reading: number; diary: boolean };

export default function Dashboard() {
  const me = useMe();
  const today = todaySeoul();
  const [activity, setActivity] = useState<Record<string, DayActivity>>({});
  const [family, setFamily] = useState<FamilyRow[]>([]);
  const [dayInfo, setDayInfo] = useState<{ title: string; total: number; done: number } | null>(null);
  const [readingNow, setReadingNow] = useState<{ title: string; current_page: number; total_pages: number | null }[]>([]);

  const uid = me.userId;
  const [since, setSince] = useState(() => addDays(today, -83));
  const needSince = useCallback((d: string) => setSince((cur) => (d < cur ? d : cur)), []);
  // 다음에 할 회차: 날짜 수가 아니라 지난번 학습한 회차 기준
  const [currentDay, setCurrentDay] = useState<number | null>(null);
  useEffect(() => {
    loadSpeakNext(uid)
      .then((n) => setCurrentDay(n.day))
      .catch(() => setCurrentDay(1));
  }, [uid]);

  useEffect(() => {
    const sb = supabase();
    (async () => {
      const [fam, books] = await Promise.all([
        sb.rpc("family_summary"),
        sb.from("books").select("title,current_page,total_pages").eq("user_id", uid).eq("status", "reading").order("created_at", { ascending: false }).limit(3),
      ]);
      setFamily((fam.data as FamilyRow[]) ?? []);
      setReadingNow(books.data ?? []);
    })();
  }, [uid]);

  useEffect(() => {
    const sb = supabase();
    (async () => {
      const [sp, rl, de] = await Promise.all([
        sb.from("speak_daily").select("log_date,reads").eq("user_id", uid).gte("log_date", since),
        sb.from("reading_logs").select("log_date,minutes").eq("user_id", uid).gte("log_date", since),
        sb.from("diary_entries").select("entry_date,word_count").eq("user_id", uid).gte("entry_date", since),
      ]);
      const act: Record<string, DayActivity> = {};
      const get = (d: string) => (act[d] ??= { speak: 0, reading: 0, diary: false });
      sp.data?.forEach((r) => (get(r.log_date).speak += r.reads));
      rl.data?.forEach((r) => (get(r.log_date).reading += r.minutes));
      de.data?.forEach((r) => {
        if (r.word_count > 0) get(r.entry_date).diary = true;
      });
      setActivity(act);
    })();
  }, [since, uid]);

  useEffect(() => {
    if (currentDay === null) return;
    const sb = supabase();
    (async () => {
      const [{ data: day }, { data: sents }] = await Promise.all([
        sb.from("speak_days").select("title").eq("day", currentDay).maybeSingle(),
        sb.from("speak_sentences").select("id").eq("day", currentDay),
      ]);
      const ids = (sents ?? []).map((s) => s.id);
      let done = 0;
      if (ids.length) {
        const { data: prog } = await sb.from("speak_progress").select("read_count").eq("user_id", uid).in("sentence_id", ids);
        done = (prog ?? []).filter((p) => p.read_count >= me.speak_repeat_target).length;
      }
      setDayInfo(day ? { title: day.title, total: ids.length, done } : null);
    })();
  }, [currentDay, me.speak_repeat_target, uid]);

  const t = activity[today] ?? { speak: 0, reading: 0, diary: false };
  const activeSet = useMemo(
    () => new Set(Object.entries(activity).filter(([, a]) => a.speak > 0 || a.reading > 0 || a.diary).map(([d]) => d)),
    [activity],
  );
  const st = streak(activeSet);

  return (
    <div className="space-y-6">
      <section>
        <p className="text-sm text-slate-500">{formatKo(today)}</p>
        <h1 className="text-2xl font-bold mt-1">
          {me.avatar} {me.display_name}님, 오늘도 소리내어 볼까요?
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {st > 0 ? `🔥 ${st}일 연속 학습 중!` : "오늘 첫 기록을 남겨 연속 학습을 시작해 보세요."}
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Link href="/speak" className="card p-5 hover:border-emerald-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-2xl">🗣️</span>
            <span className="chip">{currentDay === null ? "…" : `Day ${currentDay} / 90`}</span>
          </div>
          <h2 className="font-bold mt-3">5000번 소리내어 말하기</h2>
          <p className="text-sm text-slate-500 mt-1 line-clamp-1">{dayInfo?.title ?? "오늘의 일차 문장"}</p>
          <Progress value={dayInfo && dayInfo.total ? dayInfo.done / dayInfo.total : 0} />
          <p className="text-xs text-slate-500 mt-2">
            오늘 {t.speak}회 말함 · 이 일차 {dayInfo?.done ?? 0}/{dayInfo?.total ?? 0}문장 완료({me.speak_repeat_target}회 기준)
          </p>
        </Link>

        <Link href="/books" className="card p-5 hover:border-sky-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-2xl">📚</span>
            <span className="chip">목표 {me.daily_reading_minutes}분</span>
          </div>
          <h2 className="font-bold mt-3">영어책 읽기</h2>
          <p className="text-sm text-slate-500 mt-1 line-clamp-1">
            {readingNow[0] ? `읽는 중: ${readingNow[0].title}` : "읽을 책을 등록해 보세요"}
          </p>
          <Progress value={me.daily_reading_minutes ? t.reading / me.daily_reading_minutes : 0} color="bg-sky-500" />
          <p className="text-xs text-slate-500 mt-2">오늘 {t.reading}분 읽음</p>
        </Link>

        <Link href="/diary" className="card p-5 hover:border-amber-300 transition">
          <div className="flex items-center justify-between">
            <span className="text-2xl">✍️</span>
            <span className={`chip ${t.diary ? "bg-amber-100 text-amber-700" : ""}`}>{t.diary ? "오늘 작성 완료" : "아직 안 씀"}</span>
          </div>
          <h2 className="font-bold mt-3">영어 일기</h2>
          <p className="text-sm text-slate-500 mt-1">짧아도 좋아요. 한 줄부터 시작!</p>
          <Progress value={t.diary ? 1 : 0} color="bg-amber-500" />
          <p className="text-xs text-slate-500 mt-2">AI 첨삭으로 표현을 다듬어 보세요</p>
        </Link>
      </section>

      <MonthCalendar activity={activity} today={today} onNeedSince={needSince} />

      {family.length > 0 && (
        <section className="card p-5">
          <h2 className="section-title mb-3">우리 가족 현황</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {family.map((f) => (
              <div key={f.user_id} className={`rounded-xl p-4 ${f.user_id === me.userId ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-slate-50"}`}>
                <div className="flex items-center gap-2 font-semibold">
                  <span className="text-2xl">{f.avatar}</span>
                  {f.display_name}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
                  <dt className="text-slate-500">오늘 말하기</dt>
                  <dd className="text-right font-medium">{f.today_reads}회</dd>
                  <dt className="text-slate-500">누적 말하기</dt>
                  <dd className="text-right font-medium">{f.total_reads.toLocaleString()}회</dd>
                  <dt className="text-slate-500">완료 문장</dt>
                  <dd className="text-right font-medium">{f.sentences_done}</dd>
                  <dt className="text-slate-500">7일 독서</dt>
                  <dd className="text-right font-medium">{f.reading_minutes_7d}분</dd>
                  <dt className="text-slate-500">다 읽은 책</dt>
                  <dd className="text-right font-medium">{f.books_done}권</dd>
                  <dt className="text-slate-500">일기</dt>
                  <dd className="text-right font-medium">{f.diary_count}편</dd>
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Progress({ value, color = "bg-emerald-500" }: { value: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden">
      <div className={`h-full ${color} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

function MonthCalendar({ activity, today, onNeedSince }: { activity: Record<string, DayActivity>; today: string; onNeedSince: (d: string) => void }) {
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth); // "YYYY-MM"
  const [sel, setSel] = useState<string>(today);

  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = new Date(first + "T00:00:00Z").getUTCDay();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);

  useEffect(() => {
    onNeedSince(first);
  }, [first, onNeedSince]);

  const shift = (k: number) => {
    const d = new Date(Date.UTC(y, m - 1 + k, 1));
    const next = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    if (next > thisMonth) return;
    setMonth(next);
    setSel(next === thisMonth ? today : `${next}-01`);
  };

  // 이번 달 합계
  let days = 0,
    speak = 0,
    reading = 0,
    diary = 0;
  for (const d of cells) {
    const a = d ? activity[d] : undefined;
    if (!a) continue;
    if (a.speak > 0 || a.reading > 0 || a.diary) days++;
    speak += a.speak;
    reading += a.reading;
    if (a.diary) diary++;
  }
  const passed = month === thisMonth ? Number(today.slice(8, 10)) : daysInMonth;
  const s = activity[sel];

  return (
    <section className="card p-5">
      <div className="flex items-center gap-2 mb-3">
        <h2 className="section-title">학습 달력</h2>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn btn-sm px-2" onClick={() => shift(-1)} aria-label="이전 달">
            ◀
          </button>
          <span className="w-24 text-center font-semibold">
            {y}년 {m}월
          </span>
          <button className="btn btn-sm px-2 disabled:opacity-30" onClick={() => shift(1)} disabled={month >= thisMonth} aria-label="다음 달">
            ▶
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 mb-4 text-center">
        <Stat label="학습한 날" value={`${days}/${passed}일`} tone="text-slate-800" />
        <Stat label="말하기" value={`${speak.toLocaleString()}회`} tone="text-emerald-700" />
        <Stat label="책읽기" value={`${reading.toLocaleString()}분`} tone="text-sky-700" />
        <Stat label="일기" value={`${diary}편`} tone="text-amber-700" />
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-400 mb-1">
        {WEEK.map((w, i) => (
          <div key={w} className={i === 0 ? "text-rose-400" : i === 6 ? "text-sky-400" : ""}>
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} />;
          const a = activity[d];
          const future = d > today;
          const any = !!a && (a.speak > 0 || a.reading > 0 || a.diary);
          const all = !!a && a.speak > 0 && a.reading > 0 && a.diary;
          return (
            <button
              key={d}
              disabled={future}
              onClick={() => setSel(d)}
              className={`relative aspect-square sm:aspect-auto sm:h-16 rounded-lg p-1 flex flex-col items-center justify-between text-xs transition ${
                future ? "opacity-30" : any ? (all ? "bg-emerald-100" : "bg-emerald-50") : "bg-slate-50 hover:bg-slate-100"
              } ${d === sel ? "ring-2 ring-emerald-500" : d === today ? "ring-1 ring-slate-400" : ""}`}
            >
              <span className={`font-medium ${d === today ? "text-emerald-700" : i % 7 === 0 ? "text-rose-500" : "text-slate-700"}`}>{Number(d.slice(8))}</span>
              {any ? (
                <span className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-center gap-0.5 w-full items-center">
                  {a!.speak > 0 && <Mark color="bg-emerald-500" strong={a!.speak >= 50} text={`${a!.speak}`} />}
                  {a!.reading > 0 && <Mark color="bg-sky-500" strong={a!.reading >= 20} text={`${a!.reading}분`} />}
                  {a!.diary && <Mark color="bg-amber-400" strong text="일기" />}
                </span>
              ) : (
                <span className="h-2" />
              )}
              {all && <span className="absolute top-0.5 right-1 text-[10px]">⭐</span>}
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
        <b className="text-slate-700">{formatKo(sel)}</b>
        {s && (s.speak > 0 || s.reading > 0 || s.diary) ? (
          <>
            <span className="text-emerald-700">🗣️ 말하기 {s.speak}회</span>
            <span className="text-sky-700">📖 책읽기 {s.reading}분</span>
            <span className="text-amber-700">✍️ 일기 {s.diary ? "썼어요" : "안 씀"}</span>
          </>
        ) : (
          <span className="text-slate-400">{sel === today ? "아직 오늘 기록이 없어요." : "학습 기록이 없는 날이에요."}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 mt-3">
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-3 rounded-full bg-emerald-500" /> 말하기(회)
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-3 rounded-full bg-sky-500" /> 책읽기(분)
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-3 rounded-full bg-amber-400" /> 일기
        </span>
        <span className="ml-auto">⭐ 세 가지 모두 한 날</span>
      </div>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-lg bg-slate-50 py-2">
      <div className={`font-bold text-sm sm:text-base ${tone}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{label}</div>
    </div>
  );
}

/** 모바일: 색 막대 / 넓은 화면: 숫자 배지 */
function Mark({ color, strong, text }: { color: string; strong: boolean; text: string }) {
  return (
    <>
      <i className={`sm:hidden block h-1.5 w-4/5 rounded-full ${color} ${strong ? "" : "opacity-50"}`} />
      <i className={`hidden sm:inline-block not-italic rounded px-1 text-[10px] leading-4 text-white ${color} ${strong ? "" : "opacity-70"}`}>{text}</i>
    </>
  );
}
