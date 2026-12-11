import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { kstToday } from "@/lib/date";
import { ProgressBar } from "@/components/ProgressBar";
import type { Book } from "@/lib/types";
import { AddBookForm } from "./BookForms";

const STATUS: Record<Book["status"], string> = { reading: "읽는 중", want: "읽고 싶은 책", done: "다 읽은 책" };

export default async function ReadingPage() {
  await requireUser();
  const supabase = await createClient();
  const monthStart = kstToday().slice(0, 8) + "01";
  const [booksRes, logsRes] = await Promise.all([
    supabase.from("books").select("*").order("created_at", { ascending: false }),
    supabase.from("reading_logs").select("pages_read, minutes").gte("log_date", monthStart),
  ]);
  const books = (booksRes.data ?? []) as Book[];
  const logs = (logsRes.data ?? []) as { pages_read: number; minutes: number }[];
  const monthPages = logs.reduce((a, l) => a + l.pages_read, 0);
  const monthMinutes = logs.reduce((a, l) => a + l.minutes, 0);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">영어책 읽기</h1>
      <div className="card grid grid-cols-3 text-center">
        <div>
          <p className="text-2xl font-bold text-indigo-700">{books.filter((b) => b.status === "done").length}</p>
          <p className="text-xs text-stone-500">다 읽은 책</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-indigo-700">{monthPages}</p>
          <p className="text-xs text-stone-500">이번 달 쪽수</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-indigo-700">{monthMinutes}</p>
          <p className="text-xs text-stone-500">이번 달 분</p>
        </div>
      </div>

      {(["reading", "want", "done"] as const).map((status) => {
        const list = books.filter((b) => b.status === status);
        if (!list.length) return null;
        return (
          <section key={status} className="space-y-2">
            <h2 className="text-sm font-semibold text-stone-500">{STATUS[status]} ({list.length})</h2>
            <ul className="space-y-2">
              {list.map((b) => (
                <li key={b.id}>
                  <Link href={`/reading/${b.id}`} className="card block py-4 hover:border-indigo-300">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">{b.title}</span>
                      <span className="shrink-0 text-sm text-stone-500">
                        {b.current_page}
                        {b.total_pages ? `/${b.total_pages}쪽` : "쪽"}
                      </span>
                    </div>
                    {b.author && <p className="text-sm text-stone-500">{b.author}</p>}
                    {b.total_pages && <ProgressBar value={b.current_page} max={b.total_pages} className="mt-2" />}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <AddBookForm />
    </div>
  );
}
