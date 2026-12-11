"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type SettingsState = { ok?: boolean; error?: string };

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 30);
  const dailyGoal = Math.min(200, Math.max(1, Number(formData.get("daily_goal")) || 10));
  if (!displayName) return { error: "이름을 입력하세요." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, display_name: displayName, daily_goal: dailyGoal });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  await requireUser();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "비밀번호는 8자 이상이어야 합니다." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { ok: true };
}
