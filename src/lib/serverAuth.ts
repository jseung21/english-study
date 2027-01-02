import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** 요청한 사람의 토큰으로 DB 에 접속한다 → RLS 가 그대로 적용된다. 로그인이 아니면 Response 를 돌려준다 */
export async function signedIn(req: Request): Promise<{ sb: SupabaseClient; userId: string } | Response> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: "로그인이 만료되었습니다. 다시 로그인해 주세요." }, { status: 401 });
  return { sb, userId: data.user.id };
}

export async function signedInAdmin(req: Request): Promise<{ sb: SupabaseClient; userId: string } | Response> {
  const auth = await signedIn(req);
  if (auth instanceof Response) return auth;
  const { data } = await auth.sb.rpc("is_admin");
  return data === true ? auth : Response.json({ error: "관리자만 할 수 있어요." }, { status: 403 });
}

/** AI 오류를 화면에 보여 줄 말로 바꾼다 */
export function aiErrorMessage(e: unknown, timedOut: boolean): string {
  if (timedOut) return "AI 응답이 너무 늦어요. 잠시 후 다시 시도해 주세요.";
  const msg = ((e as Error)?.message ?? "") + String((e as { cause?: unknown })?.cause ?? "");
  return /customer_verification_required|credit card|free tier|top-up|RestrictedModels/i.test(msg)
    ? "AI 사용 설정이 아직 안 되어 있어요 (관리자 확인 필요)."
    : "AI 답을 받는 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.";
}
