"use client";

import { supabase } from "./supabase";
import { fetchAll } from "./fetchAll";
import { todaySeoul } from "./date";

/** 학습 흔적 하나: 어느 회차를, 언제 했는지 (at 은 ISO 시각, 모르면 null) */
export type SpeakActivity = { day: number; at: string | null };

export type SpeakNext = {
  day: number;
  /** start: 아직 학습 기록 없음 · continue: 오늘 하던 회차 이어서 · next: 지난번 회차의 다음 회차 */
  mode: "start" | "continue" | "next";
  /** 지난번에 학습한 회차 (기록이 없으면 0) */
  lastDay: number;
};

const seoulDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

/**
 * 다음에 할 회차 (날짜 수가 아니라 실제 학습 기록 기준)
 * - 지금까지 학습한 회차 중 가장 높은 회차(문장 말하기·테스트·학습완료 중 하나라도 있는 회차)를 찾는다
 * - 그 회차를 오늘 학습했다면 → 그 회차를 이어서
 * - 오늘 이전에 학습했다면 → 그다음 회차
 * - 기록이 전혀 없으면 → 첫 회차
 */
export function computeSpeakNext(studyDays: number[], acts: SpeakActivity[], today = todaySeoul()): SpeakNext {
  const first = studyDays[0] ?? 1;
  if (acts.length === 0) return { day: first, mode: "start", lastDay: 0 };
  const lastDay = Math.max(...acts.map((a) => a.day));
  const studiedToday = acts.some((a) => a.day === lastDay && a.at && seoulDate(a.at) === today);
  if (studiedToday) return { day: lastDay, mode: "continue", lastDay };
  const next = studyDays.find((d) => d > lastDay);
  return next ? { day: next, mode: "next", lastDay } : { day: lastDay, mode: "continue", lastDay };
}

/** 홈 화면 등에서 쓰는 로더: 필요한 기록을 직접 불러와 다음 회차를 계산 */
export async function loadSpeakNext(uid: string): Promise<SpeakNext> {
  const sb = supabase();
  const [ids, prog, tests, done] = await Promise.all([
    fetchAll<{ id: number; day: number }>((a, b) => sb.from("speak_sentences").select("id,day").order("id").range(a, b)),
    fetchAll<{ sentence_id: number; read_count: number; last_read_at: string | null }>((a, b) =>
      sb.from("speak_progress").select("sentence_id,read_count,last_read_at").eq("user_id", uid).gt("read_count", 0).order("sentence_id").range(a, b),
    ),
    sb.from("speak_tests").select("day,created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(500),
    sb.from("speak_day_done").select("day,completed_at").eq("user_id", uid),
  ]);
  const dayOf: Record<number, number> = {};
  ids.forEach((r) => (dayOf[r.id] = r.day));
  const studyDays = [...new Set(ids.map((r) => r.day))].sort((a, b) => a - b);
  const acts: SpeakActivity[] = [
    ...prog.filter((p) => dayOf[p.sentence_id] != null).map((p) => ({ day: dayOf[p.sentence_id], at: p.last_read_at })),
    ...(tests.data ?? []).map((t) => ({ day: t.day as number, at: t.created_at as string })),
    ...(done.data ?? []).map((d) => ({ day: d.day as number, at: d.completed_at as string })),
  ];
  return computeSpeakNext(studyDays, acts);
}
