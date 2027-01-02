"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import EditorialAdd from "@/components/EditorialAdd";
import EditorialDetail from "@/components/EditorialDetail";
import { useMe } from "@/lib/auth";
import { loadMembers, shortDate, type Member } from "@/lib/editorials";
import { supabase } from "@/lib/supabase";
import type { Editorial, EditorialSubmission } from "@/lib/types";

export default function EditorialsPage() {
  return (
    <Suspense fallback={<div className="text-slate-400">불러오는 중…</div>}>
      <Editorials />
    </Suspense>
  );
}

function Editorials() {
  const id = useSearchParams().get("id");
  return id ? <EditorialDetail key={id} id={id} /> : <EditorialList />;
}

type Row = Omit<Editorial, "body">;

function EditorialList() {
  const me = useMe();
  const router = useRouter();
  const canAdmin = me.is_admin || me.role === "admin";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [subs, setSubs] = useState<EditorialSubmission[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = supabase();
    const [eds, sub, mem] = await Promise.all([
      sb.from("editorials").select("id,url,title,source,published_on,created_at").order("created_at", { ascending: false }),
      sb.rpc("editorial_submissions"),
      loadMembers(),
    ]);
    setError(eds.error ? "사설 목록을 불러오지 못했어요. 새로고침해 주세요." : null);
    setRows((eds.data as Row[]) ?? []);
    setSubs((sub.data as EditorialSubmission[]) ?? []);
    setMembers(mem);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold">📰 사설 토론</h1>
          <p className="text-sm text-slate-600 mt-1">사설을 읽고 논제 3가지에 각자 생각을 써 보세요.</p>
        </div>
        {canAdmin && !adding && (
          <button className="btn-primary ml-auto" onClick={() => setAdding(true)}>
            ＋ 사설 등록
          </button>
        )}
      </div>

      {adding && <EditorialAdd onClose={() => setAdding(false)} onDone={(newId) => router.push(`/editorials?id=${newId}`)} onSaved={load} />}

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {rows === null ? (
        <p className="text-slate-400">불러오는 중…</p>
      ) : rows.length === 0 && !error ? (
        <div className="card p-8 text-center text-slate-500">
          아직 등록된 사설이 없어요.
          {canAdmin && !adding && <div className="text-sm mt-1">‘사설 등록’을 눌러 첫 사설의 URL을 넣어 보세요.</div>}
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const counts = new Map<string, number>();
            for (const s of subs) if (s.editorial_id === r.id) counts.set(s.user_id, (counts.get(s.user_id) ?? 0) + 1);
            return (
              <li key={r.id}>
                <Link href={`/editorials?id=${r.id}`} className="card block p-4 sm:p-5 hover:border-emerald-300 transition">
                  <div className="text-xs text-slate-500">{[r.source, r.published_on && shortDate(r.published_on)].filter(Boolean).join(" · ") || "출처 미입력"}</div>
                  <h2 className="font-bold text-slate-800 mt-1">{r.title}</h2>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {members.map((m) => {
                      const n = counts.get(m.id) ?? 0;
                      return (
                        <span key={m.id} className={`chip ${n >= 3 ? "bg-emerald-100 text-emerald-800" : n > 0 ? "bg-amber-100 text-amber-800" : ""} ${m.id === me.userId ? "font-semibold" : ""}`}>
                          {m.avatar} {m.display_name} {n}/3
                        </span>
                      );
                    })}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
