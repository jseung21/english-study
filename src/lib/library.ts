"use client";

import { supabase } from "./supabase";
import type { EbookContent, LibraryBook } from "./types";

/** 전자책 본문 불러오기: 정적 파일(content_url) 또는 Storage(content_path) */
export async function loadEbook(lib: LibraryBook): Promise<EbookContent> {
  if (lib.content_path) {
    const { data, error } = await supabase().storage.from("ebooks").download(lib.content_path);
    if (error || !data) throw new Error("본문을 불러오지 못했어요.");
    return JSON.parse(await data.text()) as EbookContent;
  }
  const res = await fetch(lib.content_url!);
  if (!res.ok) throw new Error("본문을 불러오지 못했어요.");
  return (await res.json()) as EbookContent;
}

/** 표지 URL 목록 (Storage 표지는 1시간짜리 서명 URL) */
export async function coverUrls(list: LibraryBook[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const paths: string[] = [];
  for (const l of list) {
    if (l.cover_path) paths.push(l.cover_path);
    else if (l.cover_url) out[l.id] = l.cover_url;
  }
  if (paths.length) {
    const { data } = await supabase().storage.from("ebooks").createSignedUrls(paths, 3600);
    data?.forEach((d) => {
      const lib = list.find((l) => l.cover_path === d.path);
      if (lib && d.signedUrl) out[lib.id] = d.signedUrl;
    });
  }
  return out;
}
