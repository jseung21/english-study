import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { DiaryForm } from "../DiaryForm";

export default async function NewDiaryPage() {
  await requireUser();
  return (
    <div className="space-y-4">
      <Link href="/diary" className="text-sm text-stone-500 hover:underline">← 일기 목록</Link>
      <h1 className="text-2xl font-bold">새 일기</h1>
      <DiaryForm />
    </div>
  );
}
