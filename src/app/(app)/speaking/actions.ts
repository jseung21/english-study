"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function addReps(sentenceId: number, delta: number): Promise<{ reps?: number; error?: string }> {
  await requireUser();
  if (!Number.isInteger(sentenceId) || !Number.isInteger(delta) || Math.abs(delta) > 50) {
    return { error: "잘못된 요청입니다." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_speaking_reps", {
    p_sentence_id: sentenceId,
    p_delta: delta,
  });
  if (error) return { error: error.message };
  return { reps: data as number };
}

export async function updateSentence(
  sentenceId: number,
  english: string,
  korean: string,
): Promise<{ error?: string }> {
  await requireUser();
  const en = english.trim();
  if (!en) return { error: "영어 문장은 비울 수 없습니다." };
  const supabase = await createClient();
  const { error, data } = await supabase
    .from("speaking_sentences")
    .update({ english: en, korean: korean.trim() })
    .eq("id", sentenceId)
    .select("day")
    .single();
  if (error) return { error: error.message };
  revalidatePath(`/speaking/${data.day}`);
  return {};
}
