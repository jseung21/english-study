import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const TIMEOUT_MS = 12_000;
const MAX_BYTES = 4_000_000;
const MAX_REDIRECTS = 5;

/** 사용자에게 그대로 보여 줄 수 있는 오류 */
export class ArticleError extends Error {}

function isPrivateAddress(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  }
  return !/^[23]/.test(ip); // IPv6 는 공인 주소(2000::/3)만 허용
}

/** 외부에 공개된 웹 주소만 허용한다 (서버 내부 주소로 접속하는 것을 막음) */
async function assertPublic(u: URL) {
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new ArticleError("http 또는 https 주소만 등록할 수 있어요.");
  if (u.username || u.password || (u.port && u.port !== "80" && u.port !== "443")) throw new ArticleError("등록할 수 없는 주소예요.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  let addrs: string[];
  try {
    addrs = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new ArticleError("주소를 찾을 수 없어요. URL을 다시 확인해 주세요.");
  }
  if (!addrs.length || addrs.some(isPrivateAddress)) throw new ArticleError("등록할 수 없는 주소예요.");
}

async function readLimited(res: Response): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new ArticleError("페이지가 너무 커서 가져올 수 없어요.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** 글자 깨짐 방지: 응답 헤더나 meta 태그의 문자셋(EUC-KR 등)에 맞춰 읽는다 */
export function decodeHtml(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const label = contentType.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** 기사 페이지 한 장을 가져온다. 사이트가 거부하면 우회하지 않고 오류로 알린다 */
export async function fetchPage(start: URL): Promise<{ html: string; url: URL }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = start;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertPublic(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal,
        cache: "no-store",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FamilyStudyReader/1.0)",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "ko-KR,ko;q=0.9",
        },
      });
    } catch (e) {
      console.warn("fetchPage failed", url.hostname, (e as Error).name, (e as Error).message);
      throw new ArticleError(signal.aborted ? "신문사 페이지의 응답이 너무 늦어요." : "신문사 페이지에 접속하지 못했어요.");
    }
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (next) {
      await res.body?.cancel();
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      console.warn("fetchPage status", url.hostname, res.status);
      throw new ArticleError(res.status === 404 ? "기사를 찾을 수 없어요 (삭제되었거나 주소가 틀렸을 수 있어요)." : `이 사이트가 자동으로 가져오는 것을 허용하지 않아요 (${res.status}).`);
    }
    const type = res.headers.get("content-type") ?? "";
    if (type && !/html/i.test(type)) {
      await res.body?.cancel();
      throw new ArticleError("기사 페이지가 아니에요 (웹 페이지 주소를 넣어 주세요).");
    }
    try {
      return { html: decodeHtml(await readLimited(res), type), url };
    } catch (e) {
      if (e instanceof ArticleError) throw e;
      throw new ArticleError("신문사 페이지를 읽는 중에 연결이 끊겼어요.");
    }
  }
  throw new ArticleError("주소가 계속 다른 곳으로 넘어가서 가져올 수 없어요.");
}
