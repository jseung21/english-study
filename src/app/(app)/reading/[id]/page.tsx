import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { formatKoreanDate } from "@/lib/date";
import { ProgressBar } from "@/components/ProgressBar";
import type { Book, ReadingLog } from "@/lib/types";
import { AddLogForm, EditBookForm } from "../BookForms";
import { deleteBook, deleteReadingLog } from "../actions";

export default async function BookPage({ params }: PageProps<"/reading/[id]">) {
  const { id } = await params;
  const bookId = Number(id);
  if (!Number.isInteger(bookId)) notFound();
  await requireUser();
  const supabase = await createClient();
  const [bookRes, logsRes] = await Promise.all([
    supabase.from("books").select("*").eq("id", bookId).maybeSingle(),
    supabase.from("reading_logs").select("*").eq("book_id", bookId).order("log_date", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const book = bookRes.data as Book | null;
  if (!book) notFound();
  const logs = (logsRes.data ?? []) as ReadingLog[];
  const totalMinutes = logs.reduce((a, l) => a + l.minutes, 0);

  return (
    <div className="space-y-5">
      <Link href="/reading" className="text-sm text-stone-500 hover:underline">← 책 목록</Link>
      <div className="card space-y-2">
        <h1 className="text-2xl font-bold">{book.title}</h1>
        {book.author && <p className="text-stone-500">{book.author}</p>}
        <div className="flex justify-between text-sm text-stone-600">
          <span>
            {book.current_page}
            {book.total_pages ? ` / ${book.total_pages}쪽` : "쪽"}
          </span>
          <span>총 {logs.length}회 · {totalMinutes}분</span>
        </div>
        {book.total_pages && <ProgressBar value={book.current_page} max={book.total_pages} />}
        {book.status === "done" && <p className="text-sm font-semibold text-green-700">🎉 다 읽었어요! {book.finished_on && `(${book.finished_on})`}</p>}
      </div>

      {book.status !== "done" && <AddLogForm book={book} />}

      <section className="space-y-2">
        <h2 className="font-semibold">읽기 기록</h2>
        {logs.length === 0 && <p className="text-sm text-stone-500">아직 기록이 없습니다.</p>}
        {logs.map((l) => (
          <div key={l.id} className="card space-y-1 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">{formatKoreanDate(l.log_date)}</span>
              <form action={deleteReadingLog.bind(null, book.id, l.id)}>
                <button className="text-xs text-stone-400 hover:text-red-600">삭제</button>
              </form>
            </div>
            <p className="text-sm text-stone-600">
              {l.end_page !== null && `${l.end_page}쪽까지 · `}
              {l.pages_read}쪽 · {l.minutes}분
            </p>
            {l.words && <p className="whitespace-pre-line rounded-lg bg-amber-50 p-2 text-sm">📝 {l.words}</p>}
            {l.memo && <p className="whitespace-pre-line text-sm">{l.memo}</p>}
          </div>
        ))}
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">책 정보 고치기</summary>
        <div className="mt-4 space-y-4">
          <EditBookForm book={book} />
          <form action={deleteBook.bind(null, book.id)}>
            <button className="btn-danger">이 책과 기록 모두 삭제</button>
          </form>
        </div>
      </details>
    </div>
  );
}
