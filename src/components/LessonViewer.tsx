"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import manifest from "@/lib/lessonManifest.json";

const cache = new Map<string, string>(); // "day-n" -> object URL

export function lessonPageCount(day: number): number {
  return (manifest as Record<string, number>)[String(day)] ?? 0;
}

async function loadImage(day: number, n: number): Promise<string> {
  const k = `${day}-${n}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const { data: s } = await supabase().auth.getSession();
  const res = await fetch(`/api/lesson-image?day=${day}&n=${n}`, { headers: { Authorization: `Bearer ${s.session?.access_token}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "불러오기 실패");
  const url = URL.createObjectURL(await res.blob());
  cache.set(k, url);
  return url;
}

/** 교재 원본의 회차 설명 페이지(이미지) */
export default function LessonViewer({ day, title, onClose }: { day: number; title: string; onClose: () => void }) {
  const count = lessonPageCount(day);
  const [urls, setUrls] = useState<(string | null)[]>(Array(count).fill(null));
  const [err, setErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let alive = true;
    setUrls(Array(count).fill(null));
    setErr(null);
    (async () => {
      for (let n = 1; n <= count; n++) {
        try {
          const u = await loadImage(day, n);
          if (!alive) return;
          setUrls((arr) => arr.map((x, i) => (i === n - 1 ? u : x)));
        } catch (e) {
          if (alive) setErr((e as Error).message);
          return;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [day, count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-800 flex flex-col">
      <div className="flex items-center gap-3 px-4 h-12 bg-slate-900 text-white shrink-0">
        <span className="font-semibold shrink-0">📘 {day}일차 설명</span>
        <span className="text-sm text-slate-300 truncate">{title}</span>
        <button className="ml-auto text-sm rounded px-2 py-1 hover:bg-white/10 hidden sm:block" onClick={() => setZoom((z) => !z)}>
          {zoom ? "화면 맞춤" : "크게 보기"}
        </button>
        <button className="text-2xl leading-none px-2" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-auto">
        <div className={`mx-auto py-4 px-2 space-y-4 ${zoom ? "max-w-none w-[1100px]" : "max-w-3xl"}`}>
          {count === 0 && <p className="text-center text-slate-300 py-20">이 일차에는 설명 페이지가 없어요.</p>}
          {urls.map((u, i) =>
            u ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={u} alt={`${day}일차 설명 ${i + 1}쪽`} className="w-full rounded-lg shadow-lg bg-white" />
            ) : (
              <div key={i} className="w-full aspect-[1031/1200] rounded-lg bg-white/90 flex items-center justify-center text-slate-400">
                {err ? err : `${i + 1}/${count}쪽 불러오는 중…`}
              </div>
            ),
          )}
          {count > 0 && <p className="text-center text-xs text-slate-400 pb-4">「5000번 소리내어 말했다」 교재 원본 페이지 · 가족 학습용</p>}
        </div>
      </div>
      <div className="p-3 bg-slate-900 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button className="w-full max-w-md mx-auto block rounded-xl bg-emerald-600 py-3 font-bold text-white" onClick={onClose}>
          설명 다 봤어요 · 문장 연습하기 →
        </button>
      </div>
    </div>
  );
}

/** 화면 안에 펼쳐 보여주는 회차 설명 페이지 (펼칠 때 불러옴) */
export function LessonPages({ day }: { day: number }) {
  const count = lessonPageCount(day);
  const [urls, setUrls] = useState<(string | null)[]>(() => Array(count).fill(null));
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setUrls(Array(count).fill(null));
    setErr(null);
    (async () => {
      for (let n = 1; n <= count; n++) {
        try {
          const u = await loadImage(day, n);
          if (!alive) return;
          setUrls((arr) => arr.map((x, i) => (i === n - 1 ? u : x)));
        } catch (e) {
          if (alive) setErr((e as Error).message);
          return;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [day, count]);

  return (
    <div className="space-y-3">
      {urls.map((u, i) =>
        u ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={u} alt={`${day}일차 설명 ${i + 1}쪽`} className="w-full max-w-3xl mx-auto block rounded-lg border border-slate-200 bg-white" />
        ) : (
          <div key={i} className="w-full max-w-3xl mx-auto aspect-[1031/1200] rounded-lg bg-slate-100 flex items-center justify-center text-sm text-slate-400">
            {err ? err : `${i + 1}/${count}쪽 불러오는 중…`}
          </div>
        ),
      )}
      <p className="text-center text-[11px] text-slate-400">「5000번 소리내어 말했다」 교재 원본 페이지 · 가족 학습용</p>
    </div>
  );
}
