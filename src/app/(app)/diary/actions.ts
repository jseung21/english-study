"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { kstToday } from "@/lib/date";

export type DiaryState = { error?: string; ok?: boolean };

export async function saveDiary(entryId: number | null, _prev: DiaryState, formData: FormData): Promise<DiaryState> {
  await requireUser();
  const content = String(formData.get("content") ?? "").trim();
  if (!content) return { error: "일기 내용을 영어로 써 주세요." };
  const row = {
    entry_date: String(formData.get("entry_date") || kstToday()),
    title: String(formData.get("title") ?? "").trim().slice(0, 200),
    content,
    mood: String(formData.get("mood") ?? "").slice(0, 10),
    note_ko: String(formData.get("note_ko") ?? "").trim(),
    updated_at: new Date().toISOString(),
  };
  const supabase = await createClient();
  if (entryId === null) {
    const { data, error } = await supabase.from("diary_entries").insert(row).select("id").single();
    if (error) return { error: error.message };
    revalidatePath("/diary");
    redirect(`/diary/${data.id}`);
  }
  const { error } = await supabase.from("diary_entries").update(row).eq("id", entryId);
  if (error) return { error: error.message };
  revalidatePath("/diary");
  revalidatePath(`/diary/${entryId}`);
  return { ok: true };
}

export async function deleteDiary(entryId: number) {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("diary_entries").delete().eq("id", entryId);
  revalidatePath("/diary");
  redirect("/diary");
}
