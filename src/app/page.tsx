"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMe } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { addDays, diffDays, formatKo, streak, todaySeoul } from "@/lib/date";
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
  const currentDay = Math.min(90, Math.max(1, diffDays(today, me.speak_start_date) + 1));

  useEffect(() => {
    const sb = supabase();
    const since = addDays(today, -83);
    (async () => {
      const [sp, rl, de, fam, books] = await Promise.all([
        sb.from("speak_daily").select("log_date,reads").eq("user_id", uid).gte("log_date", since),
        sb.from("reading_logs").select("log_date,minutes").eq("user_id", uid).gte("log_date", since),
        sb.from("diary_entries").select("entry_date,word_count").eq("user_id", uid).gte("entry_date", since),
        sb.rpc("family_summary"),
        sb.from("books").select("title,current_page,total_pages").eq("user_id", uid).eq("status", "reading").order("created_at", { ascending: false }).limit(3),
      ]);
      const act: Record<string, DayActivity> = {};
      const get = (d: string) => (act[d] ??= { speak: 0, reading: 0, diary: false });
      sp.data?.forEach((r) => (get(r.log_date).speak += r.reads));
      rl.data?.forEach((r) => (get(r.log_date).reading += r.minutes));
      de.data?.forEach((r) => {
        if (r.word_count > 0) get(r.entry_date).diary = true;
      });
      setActivity(act);
      setFamily((fam.data as FamilyRow[]) ?? []);
      setReadingNow(books.data ?? []);
    })();
  }, [today, uid]);

  useEffect(() => {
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
            <span className="chip">Day {currentDay} / 90</span>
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

      <section className="card p-5">
        <h2 className="section-title mb-3">최근 12주 학습 기록</h2>
        <Heatmap activity={activity} today={today} />
        <div className="flex gap-4 text-xs text-slate-500 mt-3">
          <span>🟩 말하기</span>
          <span>🟦 책읽기</span>
          <span>🟨 일기</span>
          <span className="ml-auto">진할수록 많이 한 날</span>
        </div>
      </section>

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

function Heatmap({ activity, today }: { activity: Record<string, DayActivity>; today: string }) {
  // 12주 × 7일. 마지막 열이 이번 주.
  const dow = new Date(today + "T00:00:00Z").getUTCDay();
  const end = addDays(today, 6 - dow);
  const start = addDays(end, -83);
  const cols: string[][] = [];
  for (let w = 0; w < 12; w++) {
    const col: string[] = [];
    for (let d = 0; d < 7; d++) col.push(addDays(start, w * 7 + d));
    cols.push(col);
  }
  return (
    <div className="flex gap-1 overflow-x-auto">
      <div className="flex flex-col gap-1 text-[10px] text-slate-400 pr-1">
        {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
          <div key={d} className="h-4 leading-4">
            {d}
          </div>
        ))}
      </div>
      {cols.map((col, i) => (
        <div key={i} className="flex flex-col gap-1">
          {col.map((d) => {
            const a = activity[d];
            const future = d > today;
            const parts = a ? [a.speak > 0, a.reading > 0, a.diary].filter(Boolean).length : 0;
            const title = a ? `${d} · 말하기 ${a.speak}회 · 독서 ${a.reading}분 · 일기 ${a.diary ? "O" : "X"}` : d;
            return (
              <div key={d} title={title} className={`h-4 w-4 rounded-[3px] overflow-hidden flex flex-col ${future ? "opacity-30" : ""} ${d === today ? "ring-1 ring-slate-500" : ""}`}>
                {parts === 0 ? (
                  <div className="flex-1 bg-slate-100" />
                ) : (
                  <>
                    {a!.speak > 0 && <div className={`flex-1 ${a!.speak >= 50 ? "bg-emerald-600" : "bg-emerald-300"}`} />}
                    {a!.reading > 0 && <div className={`flex-1 ${a!.reading >= 20 ? "bg-sky-600" : "bg-sky-300"}`} />}
                    {a!.diary && <div className="flex-1 bg-amber-400" />}
                  </>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
