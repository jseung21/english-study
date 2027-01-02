import * as cheerio from "cheerio";
import type { Element } from "domhandler";

export type Article = { title: string; source: string | null; publishedOn: string | null; body: string };

/** 이보다 짧으면 본문을 제대로 못 찾은 것으로 본다 */
export const MIN_BODY = 200;
const MAX_BODY = 30_000;

/** 네이버 뉴스 주소의 언론사 번호 → 이름 (페이지에서 이름을 못 찾을 때만 사용) */
const NAVER_PRESS: Record<string, string> = {
  "005": "국민일보",
  "008": "머니투데이",
  "009": "매일경제",
  "011": "서울경제",
  "014": "파이낸셜뉴스",
  "015": "한국경제",
  "016": "헤럴드경제",
  "018": "이데일리",
  "020": "동아일보",
  "021": "문화일보",
  "022": "세계일보",
  "023": "조선일보",
  "025": "중앙일보",
  "028": "한겨레",
  "032": "경향신문",
  "081": "서울신문",
  "092": "지디넷코리아",
  "277": "아시아경제",
  "469": "한국일보",
};

/** 본문이 들어 있는 자리. 네이버 뉴스가 먼저이고, 나머지는 신문사 사이트에서 흔히 쓰는 이름 */
const BODY_SELECTORS = [
  "#dic_area",
  "#articeBody", // 네이버 연예·스포츠 (실제 철자가 이렇다)
  "[itemprop='articleBody']",
  "#article-view-content-div",
  "#articleBody",
  "#article_body",
  "#articleBodyContents",
  ".article-body",
  ".article_body",
  ".article-text",
  ".news_view",
  ".news_body",
  ".art_body",
  "article",
];

/** 본문이 아닌 것: 사진 설명, 동영상, 광고, 관련 기사 등 */
const JUNK =
  "script,style,noscript,template,iframe,figure,figcaption,button,form,nav,aside,svg,video,audio,.end_photo_org,.img_desc,.vod_player_wrap,.ad,.ads,.advertisement,[class*='related'],[class*='copyright'],[class*='reporter'],[class*='subscribe']";
const BLOCKS = "p,div,li,h1,h2,h3,h4,h5,blockquote,section,table,tr,.media_end_summary";

const clean = (s: string | undefined | null) => (s ?? "").replace(/[\s\u00a0\u200b]+/g, " ").trim();

/** 네이버 뉴스 기사 주소면 언론사·기사 번호를 꺼낸다 (mnews, hotissue, article, 옛 read 주소 모두) */
export function naverArticle(u: URL): { oid: string; aid: string } | null {
  if (!/(^|\.)news\.naver\.com$/.test(u.hostname)) return null;
  const m = u.pathname.match(/\/article\/(?:comment\/)?(\d{3})\/(\d{10})/);
  if (m) return { oid: m[1], aid: m[2] };
  const oid = u.searchParams.get("oid") ?? "";
  const aid = u.searchParams.get("aid") ?? "";
  return /^\d{3}$/.test(oid) && /^\d{10}$/.test(aid) ? { oid, aid } : null;
}

/** 같은 기사가 다른 주소로 두 번 등록되지 않도록 주소를 한 모양으로 맞춘다 */
export function canonicalUrl(raw: string): URL {
  const u = new URL(raw);
  const n = naverArticle(u);
  if (n) return new URL(`https://n.news.naver.com/mnews/article/${n.oid}/${n.aid}`);
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
  return u;
}

/** '저작권·기자 이메일' 같은 꼬리말 줄 */
function isFooterLine(line: string): boolean {
  if (line.length > 120) return false;
  return /무단\s*(전재|복제|배포)|재배포\s*금지|^(ⓒ|©|copyright)|(ⓒ|©)\s*\S+|^▶|구독하기|^\S*@\S+\.\S+$|기자\s+\S+@\S+\.\S+$/i.test(line);
}

function linesToBody(text: string): string {
  const lines = text
    .split("\n")
    .map(clean)
    .filter((l) => l && !isFooterLine(l));
  return lines.join("\n\n").slice(0, MAX_BODY);
}

function elementText($: cheerio.CheerioAPI, node: cheerio.Cheerio<Element>): string {
  const el = node.clone();
  el.find(JUNK).remove();
  // HTML 소스의 줄바꿈은 공백일 뿐이므로 먼저 없애고, 태그가 만드는 줄바꿈만 남긴다
  el.find("*")
    .addBack()
    .contents()
    .each((_, n) => {
      if (n.type === "text") n.data = n.data.replace(/\s+/g, " ");
    });
  el.find("br").replaceWith("\n");
  el.find(BLOCKS).each((_, b) => {
    $(b).prepend("\n").append("\n");
  });
  return linesToBody(el.text());
}

type Ld = Record<string, unknown>;

/** 검색엔진용 기사 정보(JSON-LD) */
function readJsonLd($: cheerio.CheerioAPI): Ld | null {
  const found: Ld[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const o = v as Ld;
    if (/Article|BlogPosting/.test(String(o["@type"] ?? ""))) found.push(o);
    if (o["@graph"]) walk(o["@graph"]);
  };
  $("script[type='application/ld+json']").each((_, s) => {
    try {
      walk(JSON.parse($(s).text()));
    } catch {
      // 형식이 깨진 것은 건너뛴다
    }
  });
  return found.find((o) => typeof o.articleBody === "string") ?? found[0] ?? null;
}

/** 날짜를 한국 시간 기준 YYYY-MM-DD 로 */
export function toSeoulDate(raw: string | undefined | null): string | null {
  const s = (raw ?? "").trim();
  const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  // 시간대 표시가 있을 때만 변환한다. 없으면 이미 한국 시간으로 본다
  if (/T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
  }
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
}

/** 기사 HTML 에서 제목·신문사·날짜·본문을 꺼낸다. 본문을 못 찾으면 body 가 빈 문자열 */
export function extractArticle(html: string, url: URL): Article {
  const $ = cheerio.load(html);
  const meta = (k: string) => clean($(`meta[property='${k}'],meta[name='${k}']`).first().attr("content"));
  const ld = readJsonLd($);
  const naver = naverArticle(url);

  let body = "";
  for (const sel of BODY_SELECTORS) {
    // 같은 선택자가 여러 번 나오면 가장 긴 것을 쓴다
    $(sel).each((_, e) => {
      const t = elementText($, $(e as Element));
      if (t.length > body.length) body = t;
    });
    if (body.length >= MIN_BODY) break;
    body = "";
  }
  if (!body && typeof ld?.articleBody === "string") body = linesToBody(ld.articleBody);
  if (!body) {
    // 마지막 수단: 문단(p)이 가장 많이 모여 있는 곳
    let best: Element | null = null;
    let bestLen = 0;
    const seen = new Map<Element, number>();
    $("p").each((_, p) => {
      const parent = p.parent as Element | null;
      if (!parent) return;
      const len = (seen.get(parent) ?? 0) + clean($(p).text()).length;
      seen.set(parent, len);
      if (len > bestLen) [best, bestLen] = [parent, len];
    });
    if (best) body = elementText($, $(best as Element));
  }
  if (body.length < MIN_BODY) body = "";

  const title =
    clean($("#title_area, h2.media_end_head_headline").first().text()) ||
    meta("og:title") ||
    clean(typeof ld?.headline === "string" ? ld.headline : "") ||
    clean($("h1").first().text()) ||
    clean($("title").text());

  const publisher = ld?.publisher as { name?: unknown } | undefined;
  const logo = $(".media_end_head_top_logo img").first();
  const source =
    [
      logo.attr("title"),
      logo.attr("alt"),
      meta("og:article:author").split("|")[0],
      meta("twitter:creator"),
      naver ? NAVER_PRESS[naver.oid] : undefined,
      typeof publisher?.name === "string" ? publisher.name : undefined,
      meta("og:site_name"),
    ]
      .map(clean)
      .find((s) => s && s.length <= 30 && !/^(네이버|naver)/i.test(s)) ?? null;

  const publishedOn =
    toSeoulDate($("._ARTICLE_DATE_TIME").first().attr("data-date-time")) ||
    toSeoulDate(meta("article:published_time")) ||
    toSeoulDate(typeof ld?.datePublished === "string" ? ld.datePublished : null);

  return { title, source, publishedOn, body };
}
