"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { kstToday } from "@/lib/date";

export type FormState = { error?: string; ok?: boolean };

const int = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return v === null || v === "" || !Number.isFinite(n) ? null : Math.max(0, Math.round(n));
};

export async function addBook(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { error: "책 제목을 입력하세요." };
  const status = String(formData.get("status") ?? "reading");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("books")
    .insert({
      title,
      author: String(formData.get("author") ?? "").trim(),
      total_pages: int(formData.get("total_pages")) || null,
      status: ["want", "reading", "done"].includes(status) ? status : "reading",
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/reading");
  redirect(`/reading/${data.id}`);
}

export async function updateBook(bookId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { error: "책 제목을 입력하세요." };
  const status = String(formData.get("status") ?? "reading");
  const supabase = await createClient();
  const { data: before } = await supabase.from("books").select("status, finished_on").eq("id", bookId).single();
  const { error } = await supabase
    .from("books")
    .update({
      title,
      author: String(formData.get("author") ?? "").trim(),
      total_pages: int(formData.get("total_pages")) || null,
      current_page: int(formData.get("current_page")) ?? 0,
      status,
      finished_on: status === "done" ? before?.finished_on ?? kstToday() : null,
    })
    .eq("id", bookId);
  if (error) return { error: error.message };
  revalidatePath(`/reading/${bookId}`);
  revalidatePath("/reading");
  return { ok: true };
}

export async function deleteBook(bookId: number) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("books").delete().eq("id", bookId);
  revalidatePath("/reading");
  redirect("/reading");
}

export async function addReadingLog(bookId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const supabase = await createClient();
  const { data: book, error: bookErr } = await supabase
    .from("books")
    .select("current_page, total_pages, status, finished_on")
    .eq("id", bookId)
    .single();
  if (bookErr || !book) return { error: "책을 찾을 수 없습니다." };

  const endPage = int(formData.get("end_page"));
  let pagesRead = int(formData.get("pages_read")) ?? 0;
  if (endPage !== null && !formData.get("pages_read")) {
    pagesRead = Math.max(0, endPage - book.current_page);
  }
  const minutes = int(formData.get("minutes")) ?? 0;
  const memo = String(formData.get("memo") ?? "").trim();
  const words = String(formData.get("words") ?? "").trim();
  if (!endPage && !pagesRead && !minutes && !memo && !words) {
    return { error: "읽은 쪽수, 시간, 메모 중 하나는 입력하세요." };
  }

  const { error } = await supabase.from("reading_logs").insert({
    book_id: bookId,
    log_date: String(formData.get("log_date") || kstToday()),
    end_page: endPage,
    pages_read: pagesRead,
    minutes,
    memo,
    words,
  });
  if (error) return { error: error.message };

  if (endPage !== null && endPage > book.current_page) {
    const finished = book.total_pages !== null && endPage >= book.total_pages;
    await supabase
      .from("books")
      .update({
        current_page: endPage,
        status: finished ? "done" : book.status === "want" ? "reading" : book.status,
        finished_on: finished ? book.finished_on ?? kstToday() : book.finished_on,
      })
      .eq("id", bookId);
  }
  revalidatePath(`/reading/${bookId}`);
  revalidatePath("/reading");
  return { ok: true };
}

export async function deleteReadingLog(bookId: number, logId: number) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("reading_logs").delete().eq("id", logId);
  revalidatePath(`/reading/${bookId}`);
}
