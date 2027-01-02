import { canonicalUrl, extractArticle, MIN_BODY, type Article } from "@/lib/articleExtract";
import { ArticleError, fetchPage } from "@/lib/fetchArticle";
import { signedInAdmin } from "@/lib/serverAuth";

export const maxDuration = 30;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * 사설 등록 (관리자 전용).
 * - { url }: 페이지를 가져와 제목·신문사·날짜·본문을 저장
 * - { url?, title, source?, body }: 본문을 직접 붙여넣은 경우 그대로 저장
 */
export async function POST(req: Request) {
  const auth = await signedInAdmin(req);
  if (auth instanceof Response) return auth;
  const { sb } = auth;

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return Response.json({ error: "잘못된 요청" }, { status: 400 });
  }

  let url: URL | null = null;
  const rawUrl = str(input?.url, 2000);
  if (rawUrl) {
    try {
      url = canonicalUrl(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    } catch {
      return Response.json({ error: "주소 형식이 올바르지 않아요." }, { status: 400 });
    }
    if (!/^https?:$/.test(url.protocol)) return Response.json({ error: "주소 형식이 올바르지 않아요." }, { status: 400 });
  }

  const duplicate = async (u: URL) => {
    const { data } = await sb.from("editorials").select("id").eq("url", u.href).maybeSingle();
    return data ? Response.json({ error: "이미 등록한 사설이에요.", id: data.id }, { status: 409 }) : null;
  };
  if (url) {
    const dup = await duplicate(url);
    if (dup) return dup;
  }

  let article: Article;
  const pasted = str(input?.body, 30_000);
  if (pasted) {
    const title = str(input?.title, 300);
    if (!title) return Response.json({ error: "제목을 입력해 주세요." }, { status: 400 });
    article = { title, source: str(input?.source, 60) || null, publishedOn: null, body: pasted };
  } else {
    if (!url) return Response.json({ error: "사설 주소를 입력해 주세요." }, { status: 400 });
    try {
      const page = await fetchPage(url);
      // 짧은 주소(naver.me 등)는 실제 기사 주소로 바꿔 저장한다
      const final = canonicalUrl(page.url.href);
      if (final.href !== url.href) {
        const dup = await duplicate(final);
        if (dup) return dup;
        url = final;
      }
      article = extractArticle(page.html, url);
    } catch (e) {
      if (!(e instanceof ArticleError)) console.error("editorials fetch error", e);
      const error = e instanceof ArticleError ? e.message : "기사를 가져오는 중 오류가 발생했어요.";
      return Response.json({ error, canPaste: true }, { status: 502 });
    }
    if (!article.title || article.body.length < MIN_BODY) {
      console.warn("editorials: body not found", url.hostname, article.title.slice(0, 60));
      return Response.json({ error: "이 페이지에서 사설 본문을 찾지 못했어요.", canPaste: true, title: article.title, source: article.source }, { status: 422 });
    }
  }

  const { data, error } = await sb
    .from("editorials")
    .insert({ url: url?.href ?? null, title: article.title.slice(0, 300), source: article.source, published_on: article.publishedOn, body: article.body })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505" && url) return (await duplicate(url)) ?? Response.json({ error: "이미 등록한 사설이에요." }, { status: 409 });
    return Response.json({ error: "저장 실패: " + error.message }, { status: 500 });
  }
  return Response.json({ id: data.id });
}
