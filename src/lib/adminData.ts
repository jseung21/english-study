"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { fetchAll } from "./fetchAll";
import { addDays, diffDays, streak, todaySeoul } from "./date";
import type { Book, Profile } from "./types";

export const MEMBER_COLORS = ["#10b981", "#0ea5e9", "#f59e0b", "#8b5cf6"];

type ProgressRow = { user_id: string; sentence_id: number; read_count: number; starred: boolean; last_read_at: string | null };
type DailyRow = { user_id: string; log_date: string; reads: number };
type LogRow = { user_id: string; book_id: string; log_date: string; minutes: number; page_from: number | null; page_to: number | null; memo: string | null };
type DiaryRow = { id: string; user_id: string; entry_date: string; title: string | null; word_count: number; score: unknown };
type VocabRow = { user_id: string; mastered: boolean };
export type TestRow = { id: string; user_id: string; day: number; total: number; passed: number; threshold: number; created_at: string };

export type DayAct = { speak: number; reading: number; diary: boolean };

export type MemberStats = {
  profile: Profile;
  color: string;
  recommendedDay: number;
  reachedDay: number; // 기록이 있는 가장 높은 일차
  daysCompleted: number; // 모든 문장을 목표 횟수만큼 말한 일차 수
  dayRatio: Record<number, number>; // 일차별 진행률 0~1
  sentencesDone: number;
  totalReads: number;
  todayReads: number;
  streak: number;
  activeDays7: number;
  lastActive: string | null;
  activity: Record<string, DayAct>;
  readingMinutesTotal: number;
  readingMinutes7: number;
  todayReading: number;
  booksDone: number;
  booksReading: number;
  diaryCount: number;
  diaryAvgWords: number;
  diaryAvgScore: number | null;
  todayDiary: boolean;
  vocabTotal: number;
  vocabMastered: number;
  testCount: number;
  testedDays: number;
  testAvgPct: number | null; // 일차별 최근 테스트 통과율 평균
};

export type AdminData = {
  members: MemberStats[];
  totalSentences: number;
  dayTitles: Record<number, string>;
  dayIds: Record<number, number[]>;
  progress: ProgressRow[];
  books: (Book & { user_id: string })[];
  logs: LogRow[];
  diaries: DiaryRow[];
  tests: TestRow[];
};

export function useAdminData() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = supabase();
    const since = addDays(todaySeoul(), -120);
    (async () => {
      try {
        const [prof, days, ids, progress, daily, logs, books, diaries, vocab, tests] = await Promise.all([
          sb.from("profiles").select("*").eq("role", "member").order("created_at"),
          sb.from("speak_days").select("day,title").order("day"),
          fetchAll<{ id: number; day: number }>((a, b) => sb.from("speak_sentences").select("id,day").order("id").range(a, b)),
          fetchAll<ProgressRow>((a, b) =>
            sb.from("speak_progress").select("user_id,sentence_id,read_count,starred,last_read_at").order("user_id").order("sentence_id").range(a, b),
          ),
          fetchAll<DailyRow>((a, b) => sb.from("speak_daily").select("user_id,log_date,reads").order("log_date").range(a, b)),
          fetchAll<LogRow>((a, b) =>
            sb.from("reading_logs").select("user_id,book_id,log_date,minutes,page_from,page_to,memo").gte("log_date", since).order("log_date").range(a, b),
          ),
          sb.from("books").select("*").order("created_at", { ascending: false }),
          fetchAll<DiaryRow>((a, b) =>
            sb.from("diary_entries").select("id,user_id,entry_date,title,word_count,score:feedback->score").order("entry_date", { ascending: false }).range(a, b),
          ),
          fetchAll<VocabRow>((a, b) => sb.from("vocab").select("user_id,mastered").range(a, b)),
          fetchAll<TestRow>((a, b) =>
            sb.from("speak_tests").select("id,user_id,day,total,passed,threshold,created_at").order("created_at", { ascending: false }).range(a, b),
          ),
        ]);
        if (prof.error) throw prof.error;

        const today = todaySeoul();
        const dayIds: Record<number, number[]> = {};
        const sentDay: Record<number, number> = {};
        ids.forEach((r) => {
          (dayIds[r.day] ??= []).push(r.id);
          sentDay[r.id] = r.day;
        });
        const dayTitles: Record<number, string> = {};
        (days.data ?? []).forEach((d) => (dayTitles[d.day] = d.title));
        const allBooks = (books.data ?? []) as (Book & { user_id: string })[];

        const members: MemberStats[] = ((prof.data ?? []) as Profile[]).map((p, i) => {
          const target = p.speak_repeat_target;
          const myProg = progress.filter((r) => r.user_id === p.id);
          const pm: Record<number, number> = {};
          myProg.forEach((r) => (pm[r.sentence_id] = r.read_count));

          const dayRatio: Record<number, number> = {};
          let daysCompleted = 0;
          let reachedDay = 0;
          Object.entries(dayIds).forEach(([d, list]) => {
            const reads = list.reduce((s, id) => s + Math.min(pm[id] ?? 0, target), 0);
            const ratio = list.length ? reads / (list.length * target) : 0;
            dayRatio[Number(d)] = ratio;
            if (list.length && ratio >= 1) daysCompleted++;
            if (reads > 0) reachedDay = Math.max(reachedDay, Number(d));
          });

          const activity: Record<string, DayAct> = {};
          const get = (d: string) => (activity[d] ??= { speak: 0, reading: 0, diary: false });
          daily.filter((r) => r.user_id === p.id).forEach((r) => (get(r.log_date).speak += r.reads));
          const myLogs = logs.filter((r) => r.user_id === p.id);
          myLogs.forEach((r) => (get(r.log_date).reading += r.minutes));
          const myDiary = diaries.filter((r) => r.user_id === p.id && r.word_count > 0);
          myDiary.forEach((r) => (get(r.entry_date).diary = true));

          const activeDates = Object.entries(activity)
            .filter(([, a]) => a.speak > 0 || a.reading > 0 || a.diary)
            .map(([d]) => d)
            .sort();
          const activeSet = new Set(activeDates);
          let activeDays7 = 0;
          for (let k = 0; k < 7; k++) if (activeSet.has(addDays(today, -k))) activeDays7++;

          const scores = myDiary.map((r) => (typeof r.score === "number" ? r.score : null)).filter((x): x is number => x !== null);
          const myBooks = allBooks.filter((b) => b.user_id === p.id);
          const myVocab = vocab.filter((v) => v.user_id === p.id);
          const myTests = tests.filter((t) => t.user_id === p.id);
          const latestByDay = new Map<number, TestRow>();
          myTests.forEach((t) => {
            if (!latestByDay.has(t.day)) latestByDay.set(t.day, t);
          });
          const latest = [...latestByDay.values()];

          return {
            profile: p,
            color: MEMBER_COLORS[i % MEMBER_COLORS.length],
            recommendedDay: Math.min(90, Math.max(1, diffDays(today, p.speak_start_date) + 1)),
            reachedDay,
            daysCompleted,
            dayRatio,
            sentencesDone: myProg.filter((r) => r.read_count >= target).length,
            totalReads: daily.filter((r) => r.user_id === p.id).reduce((s, r) => s + r.reads, 0),
            todayReads: activity[today]?.speak ?? 0,
            streak: streak(activeSet),
            activeDays7,
            lastActive: activeDates.length ? activeDates[activeDates.length - 1] : null,
            activity,
            readingMinutesTotal: myLogs.reduce((s, r) => s + r.minutes, 0),
            readingMinutes7: myLogs.filter((r) => r.log_date > addDays(today, -7)).reduce((s, r) => s + r.minutes, 0),
            todayReading: activity[today]?.reading ?? 0,
            booksDone: myBooks.filter((b) => b.status === "done").length,
            booksReading: myBooks.filter((b) => b.status === "reading").length,
            diaryCount: myDiary.length,
            diaryAvgWords: myDiary.length ? Math.round(myDiary.reduce((s, r) => s + r.word_count, 0) / myDiary.length) : 0,
            diaryAvgScore: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null,
            todayDiary: activity[today]?.diary ?? false,
            vocabTotal: myVocab.length,
            vocabMastered: myVocab.filter((v) => v.mastered).length,
            testCount: myTests.length,
            testedDays: latest.length,
            testAvgPct: latest.length ? Math.round((latest.reduce((s, t) => s + t.passed / t.total, 0) / latest.length) * 100) : null,
          };
        });

        setData({ members, totalSentences: ids.length, dayTitles, dayIds, progress, books: allBooks, logs, diaries, tests });
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, []);

  return { data, error };
}
