import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import type { Sentence } from "@/lib/types";
import { DayPractice } from "./DayPractice";

export default async function SpeakingDayPage({ params }: PageProps<"/speaking/[day]">) {
  const { day: dayParam } = await params;
  const day = Number(dayParam);
  if (!Number.isInteger(day) || day < 1) notFound();

  const user = await requireUser();
  const supabase = await createClient();

  const [dayRes, sentencesRes, neighborsRes] = await Promise.all([
    supabase.from("speaking_days").select("day, title, is_review").eq("day", day).maybeSingle(),
    supabase.from("speaking_sentences").select("id, day, num, english, korean, note").eq("day", day).order("num"),
    supabase.from("speaking_days").select("day").in("day", [day - 1, day + 1]),
  ]);
  if (!dayRes.data) notFound();

  const sentences = (sentencesRes.data ?? []) as Sentence[];
  const ids = sentences.map((s) => s.id);
  const progressRes = ids.length
    ? await supabase.from("speaking_progress").select("sentence_id, reps").eq("user_id", user.id).in("sentence_id", ids)
    : { data: [] };
  const reps: Record<number, number> = {};
  for (const p of (progressRes.data ?? []) as { sentence_id: number; reps: number }[]) reps[p.sentence_id] = p.reps;

  const neighbors = new Set(((neighborsRes.data ?? []) as { day: number }[]).map((d) => d.day));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between text-sm">
        <Link href="/speaking" className="text-stone-500 hover:underline">← 전체 일차</Link>
        <div className="flex gap-3">
          {neighbors.has(day - 1) && <Link href={`/speaking/${day - 1}`} className="text-indigo-700">‹ {day - 1}일차</Link>}
          {neighbors.has(day + 1) && <Link href={`/speaking/${day + 1}`} className="text-indigo-700">{day + 1}일차 ›</Link>}
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold text-indigo-600">{String(day).padStart(2, "0")}일차</p>
        <h1 className="text-2xl font-bold">{dayRes.data.title || "제목 없음"}</h1>
      </div>
      {sentences.length === 0 ? (
        <div className="card text-stone-600">
          이 날은 복습일입니다. 이전 일차의 문장들을 다시 소리내어 말해 보세요. 💪
        </div>
      ) : (
        <DayPractice sentences={sentences} initialReps={reps} />
      )}
    </div>
  );
}
