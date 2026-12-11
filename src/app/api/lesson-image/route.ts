import { createDecipheriv } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import manifest from "@/lib/lessonManifest.json";

// 교재 회차 설명 페이지 이미지 (저작권 보호를 위해 암호화 보관, 로그인한 가족에게만 복호화해 제공)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const day = Number(url.searchParams.get("day"));
  const n = Number(url.searchParams.get("n"));
  const count = (manifest as Record<string, number>)[String(day)] ?? 0;
  if (!Number.isInteger(day) || !Number.isInteger(n) || n < 1 || n > count) {
    return Response.json({ error: "잘못된 요청" }, { status: 400 });
  }

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: "로그인이 만료되었습니다." }, { status: 401 });

  const keyB64 = process.env.LESSON_KEY;
  if (!keyB64) return Response.json({ error: "서버 설정(LESSON_KEY)이 없습니다." }, { status: 500 });

  try {
    const buf = await readFile(path.join(process.cwd(), "private-assets", "lessons", `${day}-${n}.bin`));
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(buf.length - 16);
    const ct = buf.subarray(12, buf.length - 16);
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(keyB64, "base64"), iv);
    decipher.setAAD(Buffer.from(`day${day}-${n}`));
    decipher.setAuthTag(tag);
    const img = Buffer.concat([decipher.update(ct), decipher.final()]);
    return new Response(new Uint8Array(img), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=86400" },
    });
  } catch (e) {
    console.error("lesson-image error", e);
    return Response.json({ error: "이미지를 불러오지 못했습니다." }, { status: 500 });
  }
}
