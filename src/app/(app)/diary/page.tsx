import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { countWords, formatKoreanDate } from "@/lib/date";
import type { DiaryEntry } from "@/lib/types";

export default async function DiaryListPage() {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("diary_entries")
    .select("*")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  const entries = (data ?? []) as DiaryEntry[];
  const totalWords = entries.reduce((a, e) => a + countWords(e.content), 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">영어 일기</h1>
        <Link href="/diary/new" className="btn-primary">+ 새 일기</Link>
      </div>
      <div className="card grid grid-cols-2 text-center">
        <div>
          <p className="text-2xl font-bold text-indigo-700">{entries.length}</p>
          <p className="text-xs text-stone-500">쓴 일기</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-indigo-700">{totalWords.toLocaleString()}</p>
          <p className="text-xs text-stone-500">쓴 단어 수</p>
        </div>
      </div>
      {entries.length === 0 ? (
        <p className="card text-stone-600">첫 일기를 써 보세요. 세 문장이면 충분해요! ✍️</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <li key={e.id}>
              <Link href={`/diary/${e.id}`} className="card block py-4 hover:border-indigo-300">
                <div className="flex items-center justify-between text-sm text-stone-500">
                  <span>
                    {formatKoreanDate(e.entry_date)} {e.mood}
                  </span>
                  <span>{countWords(e.content)} words</span>
                </div>
                {e.title && <p className="mt-1 font-semibold">{e.title}</p>}
                <p className="mt-1 line-clamp-2 text-stone-700">{e.content}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
