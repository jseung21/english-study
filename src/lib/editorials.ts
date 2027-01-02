import { supabase } from "./supabase";
import type { Profile } from "./types";

export type Member = Pick<Profile, "id" | "display_name" | "avatar">;

/** 로그인 토큰을 붙여 서버 API 를 부른다. 서버가 JSON 이 아닌 답을 줘도 화면이 멈추지 않게 한다 */
export async function callApi<T extends object>(path: string, body: object): Promise<{ ok: boolean; status: number; data: Partial<T> & { error?: string } }> {
  const { data: s } = await supabase().auth.getSession();
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.session?.access_token}` },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as (Partial<T> & { error?: string }) | null;
    return { ok: res.ok, status: res.status, data: data ?? ({ error: "서버가 응답하지 않았어요. 잠시 후 다시 시도해 주세요." } as Partial<T> & { error?: string }) };
  } catch {
    return { ok: false, status: 0, data: { error: "인터넷 연결을 확인해 주세요." } as Partial<T> & { error?: string } };
  }
}

/** 의견을 쓰는 가족 (학습자) */
export async function loadMembers(): Promise<Member[]> {
  const { data } = await supabase().from("profiles").select("id,display_name,avatar").eq("role", "member").order("created_at");
  return (data as Member[]) ?? [];
}

/** "2027-01-02" → "2027.1.2" */
export const shortDate = (d: string) => d.slice(0, 10).split("-").map(Number).join(".");
