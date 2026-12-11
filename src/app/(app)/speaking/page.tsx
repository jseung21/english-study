import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { TARGET_REPS } from "@/lib/speaking";
import { ProgressBar } from "@/components/ProgressBar";
import type { DaySummary } from "@/lib/types";

export default async function SpeakingIndexPage() {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.rpc("speaking_summary");
  const days = (data ?? []) as DaySummary[];
  const total = days.reduce((a, d) => a + d.total, 0);
  const done = days.reduce((a, d) => a + d.done, 0);
  const reps = days.reduce((a, d) => a + d.reps, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">5000번 소리내어 말했다</h1>
        <p className="mt-1 text-sm text-stone-500">
          90일 영어 발화 훈련 · 문장마다 {TARGET_REPS}번씩 소리내어 따라 하세요.
        </p>
      </div>

      <div className="card">
        <div className="flex justify-between text-sm">
          <span>완료한 문장 {done} / {total}</span>
          <span className="font-semibold text-indigo-700">총 {reps.toLocaleString()}번 말함</span>
        </div>
        <ProgressBar value={reps} max={total * TARGET_REPS} className="mt-2" />
      </div>

      {days.length === 0 ? (
        <div className="card text-sm text-stone-600">
          아직 문장 데이터가 없습니다. README 의 &quot;문장 데이터 넣기&quot; 단계를 따라 Supabase 에 문장을 넣어 주세요.
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {days.map((d) => {
            const complete = d.total > 0 && d.done >= d.total;
            return (
              <li key={d.day}>
                <Link
                  href={`/speaking/${d.day}`}
                  className={`card block py-4 hover:border-indigo-300 ${complete ? "border-green-200 bg-green-50/50" : ""}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-indigo-600">
                      {String(d.day).padStart(2, "0")}일차 {d.is_review && "· 복습"}
                    </span>
                    <span className="text-xs text-stone-500">
                      {d.total > 0 ? `${d.done}/${d.total}` : "복습일"} {complete && "✅"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 font-medium">{d.title || "제목 없음"}</p>
                  {d.total > 0 && <ProgressBar value={d.done} max={d.total} className="mt-2" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
