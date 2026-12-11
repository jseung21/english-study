import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import type { DiaryEntry } from "@/lib/types";
import { DiaryForm } from "../DiaryForm";
import { deleteDiary } from "../actions";

export default async function DiaryEntryPage({ params }: PageProps<"/diary/[id]">) {
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isInteger(entryId)) notFound();
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("diary_entries").select("*").eq("id", entryId).maybeSingle();
  if (!data) notFound();
  const entry = data as DiaryEntry;

  return (
    <div className="space-y-4">
      <Link href="/diary" className="text-sm text-stone-500 hover:underline">← 일기 목록</Link>
      <DiaryForm entry={entry} />
      <form action={deleteDiary.bind(null, entry.id)}>
        <button className="btn-danger">이 일기 삭제</button>
      </form>
    </div>
  );
}
