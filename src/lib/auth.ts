import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string;
  displayName: string;
  dailyGoal: number;
};

/** 로그인한 사용자를 가져옵니다. 없으면 /login 으로 보냅니다. */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, daily_goal")
    .eq("id", data.user.id)
    .maybeSingle();

  return {
    id: data.user.id,
    email: data.user.email ?? "",
    displayName: profile?.display_name || data.user.email?.split("@")[0] || "나",
    dailyGoal: profile?.daily_goal ?? 10,
  };
});
