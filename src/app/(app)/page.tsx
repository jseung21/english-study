import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatKoreanDate, kstToday, streakFrom } from "@/lib/date";
import { TARGET_REPS } from "@/lib/speaking";
import { ProgressBar } from "@/components/ProgressBar";
import type { Book, DaySummary } from "@/lib/types";

export default async function HomePage() {
  const user = await requireUser();
  const supabase = await createClient();
  const today = kstToday();
  const since = kstToday(-41);

  const [summaryRes, dailyRes, readingRes, diaryRes, booksRes] = await Promise.all([
    supabase.rpc("speaking_summary"),
    supabase.from("speaking_daily").select("day, reps").gte("day", since),
    supabase.from("reading_logs").select("log_date, pages_read, minutes").gte("log_date", since),
    supabase.from("diary_entries").select("entry_date").gte("entry_date", since),
    supabase.from("books").select("*").eq("status", "reading").order("created_at", { ascending: false }),
  ]);

  const summary = (summaryRes.data ?? []) as DaySummary[];
  const daily = (dailyRes.data ?? []) as { day: string; reps: number }[];
  const readingLogs = (readingRes.data ?? []) as { log_date: string; pages_read: number; minutes: number }[];
  const diaryDates = ((diaryRes.data ?? []) as { entry_date: string }[]).map((d) => d.entry_date);
  const books = (booksRes.data ?? []) as Book[];

  const totalSentences = summary.reduce((a, d) => a + d.total, 0);
  const doneSentences = summary.reduce((a, d) => a + d.done, 0);
  const nextDay = summary.find((d) => d.total > 0 && d.done < d.total);
  const todayReps = daily.find((d) => d.day === today)?.reps ?? 0;
  const goalReps = user.dailyGoal * TARGET_REPS;

  const todayReading = readingLogs.filter((l) => l.log_date === today);
  const todayPages = todayReading.reduce((a, l) => a + l.pages_read, 0);
  const todayMinutes = todayReading.reduce((a, l) => a + l.minutes, 0);
  const wroteDiaryToday = diaryDates.includes(today);

  const activeDates = new Map<string, number>();
  const bump = (d: string) => activeDates.set(d, (activeDates.get(d) ?? 0) + 1);
  daily.filter((d) => d.reps > 0).forEach((d) => bump(d.day));
  new Set(readingLogs.map((l) => l.log_date)).forEach(bump);
  new Set(diaryDates).forEach(bump);
  const streak = streakFrom(activeDates.keys());
  const last28 = Array.from({ length: 28 }, (_, i) => kstToday(i - 27));

  return (
    <div className="space-y-5">
      <section>
        <p className="text-sm text-stone-500">{formatKoreanDate(today)}</p>
        <h1 className="text-2xl font-bold">{user.displayName}님, 오늘도 영어 한 걸음! 👋</h1>
      </section>

      <section className="card">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-stone-500">연속 학습</p>
            <p className="text-3xl font-bold text-indigo-700">{streak}일 🔥</p>
          </div>
          <p className="text-xs text-stone-400">최근 4주</p>
        </div>
        <div className="mt-4 grid grid-cols-14 gap-1" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
          {last28.map((d) => {
            const n = activeDates.get(d) ?? 0;
            const color = n >= 3 ? "bg-indigo-600" : n === 2 ? "bg-indigo-400" : n === 1 ? "bg-indigo-200" : "bg-stone-100";
            return <div key={d} title={`${d}: ${n}개 활동`} className={`aspect-square rounded ${color} ${d === today ? "ring-2 ring-indigo-300" : ""}`} />;
          })}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <Link href={nextDay ? `/speaking/${nextDay.day}` : "/speaking"} className="card block hover:border-indigo-300">
          <p className="text-sm text-stone-500">🗣️ 오늘 말하기</p>
          <p className="mt-1 text-2xl font-bold">
            {todayReps}<span className="text-base font-normal text-stone-400"> / {goalReps}번</span>
          </p>
          <ProgressBar value={todayReps} max={goalReps} className="mt-2" />
          <p className="mt-3 text-sm text-indigo-700">
            {nextDay ? `${nextDay.day}일차 이어서 하기 →` : totalSentences ? "모든 문장 완료! 🎉" : "문장 데이터를 먼저 넣어 주세요"}
          </p>
        </Link>
        <Link href="/reading" className="card block hover:border-indigo-300">
          <p className="text-sm text-stone-500">📚 오늘 책 읽기</p>
          <p className="mt-1 text-2xl font-bold">
            {todayPages}<span className="text-base font-normal text-stone-400">쪽 · {todayMinutes}분</span>
          </p>
          <p className="mt-3 text-sm text-indigo-700">{books.length ? "기록하러 가기 →" : "읽을 책 추가하기 →"}</p>
        </Link>
        <Link href={wroteDiaryToday ? "/diary" : "/diary/new"} className="card block hover:border-indigo-300">
          <p className="text-sm text-stone-500">✍️ 오늘 일기</p>
          <p className="mt-1 text-2xl font-bold">{wroteDiaryToday ? "작성 완료 ✅" : "아직 안 썼어요"}</p>
          <p className="mt-3 text-sm text-indigo-700">{wroteDiaryToday ? "일기장 보기 →" : "지금 쓰기 →"}</p>
        </Link>
      </section>

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">5000번 소리내어 말하기 전체 진도</h2>
          <span className="text-sm text-stone-500">
            {doneSentences} / {totalSentences} 문장
          </span>
        </div>
        <ProgressBar value={doneSentences} max={totalSentences} className="mt-3" />
        <p className="mt-2 text-xs text-stone-400">문장마다 {TARGET_REPS}번 이상 소리내어 말하면 완료로 셉니다.</p>
      </section>

      {books.length > 0 && (
        <section className="card space-y-4">
          <h2 className="font-semibold">읽고 있는 책</h2>
          {books.map((b) => (
            <Link key={b.id} href={`/reading/${b.id}`} className="block">
              <div className="flex justify-between text-sm">
                <span className="font-medium">{b.title}</span>
                <span className="text-stone-500">
                  {b.current_page}
                  {b.total_pages ? ` / ${b.total_pages}쪽` : "쪽"}
                </span>
              </div>
              {b.total_pages && <ProgressBar value={b.current_page} max={b.total_pages} className="mt-1" />}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
