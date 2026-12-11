"use client";

// 브라우저에서 EPUB → 리더용 JSON 변환 (scripts/epub_to_json.py 와 같은 형식)
import JSZip from "jszip";
import type { EbookContent } from "./types";

export type ParsedEpub = {
  content: Omit<EbookContent, "id">;
  cover: Blob | null;
  meta: { title: string; author: string; language: string };
};

const SKIP_IDS = new Set(["pg-header", "pg-footer", "coverpage-wrapper"]);
const BR = " ";
const WORDS_PER_PAGE = 250;

function norm(t: string): string {
  return t
    .replace(/ /g, " ")
    .replace(new RegExp(BR, "g"), "\u0000")
    .replace(/\s+/g, " ")
    .replace(/ *\u0000 */g, "\n")
    .trim();
}

function countWords(t: string): number {
  return (t.match(/[A-Za-z0-9’']+/g) ?? []).length;
}

function resolvePath(base: string, href: string): string {
  const parts = (base ? base + "/" + href : href).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p && p !== ".") out.push(p);
  }
  return decodeURIComponent(out.join("/"));
}

function textOf(el: Element, brAs: string): string {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll("br").forEach((br) => br.replaceWith(brAs));
  clone.querySelectorAll("script, style, .pagenum").forEach((x) => x.remove());
  return norm(clone.textContent ?? "");
}

export async function makeCover(blob: Blob): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, 480 / bmp.width, 640 / bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob((b) => res(b), "image/jpeg", 0.82));
  } catch {
    return null;
  }
}

export async function parseEpub(file: File): Promise<ParsedEpub> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error("EPUB 파일을 열 수 없어요. 올바른 .epub 파일인지 확인해 주세요.");
  }
  if (zip.file("META-INF/encryption.xml")) {
    const enc = await zip.file("META-INF/encryption.xml")!.async("text");
    if (/EncryptedData/i.test(enc) && !/fonts?\//i.test(enc.replace(/<!--[\s\S]*?-->/g, ""))) {
      throw new Error("DRM(복제 방지)이 걸린 전자책이라 변환할 수 없어요. DRM이 없는 EPUB만 올릴 수 있어요.");
    }
  }
  const containerXml = await zip.file("META-INF/container.xml")?.async("text");
  if (!containerXml) throw new Error("EPUB 구조(container.xml)를 찾을 수 없어요.");
  const parser = new DOMParser();
  const container = parser.parseFromString(containerXml, "application/xml");
  const opfPath = container.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("EPUB 목차 파일(OPF)을 찾을 수 없어요.");
  const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";
  const opf = parser.parseFromString(await zip.file(opfPath)!.async("text"), "application/xml");

  const dc = (tag: string) => opf.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", tag)[0]?.textContent?.trim() ?? "";
  const meta = { title: dc("title") || file.name.replace(/\.epub$/i, ""), author: dc("creator"), language: dc("language") };

  const manifest = new Map<string, { href: string; type: string; props: string }>();
  opf.querySelectorAll("manifest > item").forEach((it) =>
    manifest.set(it.getAttribute("id") ?? "", {
      href: it.getAttribute("href") ?? "",
      type: it.getAttribute("media-type") ?? "",
      props: it.getAttribute("properties") ?? "",
    }),
  );

  // 표지
  let cover: Blob | null = null;
  let coverItem = [...manifest.values()].find((m) => m.props.includes("cover-image"));
  if (!coverItem) {
    const id = opf.querySelector('meta[name="cover"]')?.getAttribute("content");
    if (id) coverItem = manifest.get(id);
  }
  if (coverItem && coverItem.type.startsWith("image/")) {
    const f = zip.file(resolvePath(base, coverItem.href));
    if (f) cover = await makeCover(new Blob([await f.async("arraybuffer")], { type: coverItem.type }));
  }

  // 본문
  type Ch = { title: string; paras: string[] };
  const chapters: Ch[] = [];
  const spine = [...opf.querySelectorAll("spine > itemref")].map((r) => r.getAttribute("idref") ?? "");
  for (const idref of spine) {
    const item = manifest.get(idref);
    if (!item || SKIP_IDS.has(idref) || item.props.includes("nav")) continue;
    if (!/html/.test(item.type)) continue;
    const f = zip.file(resolvePath(base, item.href));
    if (!f) continue;
    const raw = await f.async("text");
    let doc = parser.parseFromString(raw, "application/xhtml+xml");
    if (doc.getElementsByTagName("parsererror").length) doc = parser.parseFromString(raw, "text/html");
    const body = doc.getElementsByTagName("body")[0] ?? doc.documentElement;
    const text = body.textContent ?? "";
    if (/START OF (THE|THIS) PROJECT GUTENBERG|FULL PROJECT GUTENBERG.{0,3}LICENSE/i.test(text) && countWords(text) < 6000 && /gutenberg/i.test(text.slice(0, 3000))) {
      continue; // Gutenberg 머리말/라이선스 페이지
    }
    let cur: Ch | null = null;
    const els = body.querySelectorAll("h1, h2, h3, p, div.poem, div.stanza, div.verse");
    for (const el of els) {
      const name = el.tagName.toLowerCase();
      if (/^h[1-3]$/.test(name)) {
        const t = textOf(el, " · ");
        if (!t) continue;
        if (cur && cur.paras.length === 0) {
          if (!cur.title.toLowerCase().includes(t.toLowerCase())) cur.title = cur.title ? `${cur.title} · ${t}` : t;
          continue;
        }
        cur = { title: t, paras: [] };
        chapters.push(cur);
        continue;
      }
      if (name === "p" && el.parentElement?.closest("div.poem, div.stanza, div.verse")) continue;
      if (name === "div" && el.parentElement?.closest("div.poem, div.stanza, div.verse")) continue;
      if (el.closest("p") && el.closest("p") !== el) continue;
      const t = textOf(el, BR);
      if (!t || countWords(t) === 0) continue;
      if (!cur) {
        cur = { title: "", paras: [] };
        chapters.push(cur);
      }
      cur.paras.push(t);
    }
  }

  const filled = chapters.filter((c) => c.paras.length);
  for (const c of filled) {
    if (c.title.toLowerCase().startsWith(meta.title.toLowerCase()) && c.title.includes(" · ")) c.title = c.title.split(" · ").slice(1).join(" · ");
  }
  if (!filled.length) throw new Error("본문 문단을 찾지 못했어요. 이미지로만 된 전자책은 변환할 수 없어요.");

  const pages: { c: number; p: string[] }[] = [];
  const toc: { title: string; page: number }[] = [];
  let words = 0;
  filled.forEach((c, ci) => {
    toc.push({ title: c.title || `Part ${ci + 1}`, page: pages.length + 1 });
    let buf: string[] = [];
    let cnt = 0;
    for (const p of c.paras) {
      const w = countWords(p);
      if (buf.length && cnt + w > WORDS_PER_PAGE * 1.25) {
        pages.push({ c: ci, p: buf });
        buf = [];
        cnt = 0;
      }
      buf.push(p);
      cnt += w;
      words += w;
    }
    if (buf.length) pages.push({ c: ci, p: buf });
  });

  return {
    content: { title: meta.title, author: meta.author, words, totalPages: pages.length, toc, pages },
    cover,
    meta,
  };
}

export function slugify(title: string): string {
  const s = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${s || "book"}-${Math.random().toString(36).slice(2, 7)}`;
}
